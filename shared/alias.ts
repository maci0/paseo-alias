import { defineSettings, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

export const ALIAS_COMMAND = "alias";
export const ARGS_PLACEHOLDER = "{args}";
/** An alias chain longer than this is reported as a cycle. */
export const MAX_ALIAS_DEPTH = 4;
const NAME_PATTERN = /^[a-z][a-z0-9_-]*$/;
const ADD_VERBS = ["add", "set"];
const REMOVE_VERBS = ["remove", "rm", "delete"];

const DESCRIPTION_PREVIEW_LENGTH = 60;

export function previewAlias(text: string): string {
  const head = text.slice(0, DESCRIPTION_PREVIEW_LENGTH + 1).replace(/\s+/g, " ");
  if (head.length > DESCRIPTION_PREVIEW_LENGTH) return `${head.slice(0, DESCRIPTION_PREVIEW_LENGTH - 1)}…`;
  if (text.length <= DESCRIPTION_PREVIEW_LENGTH + 1) return head;

  const whitespace = /\s+/y;
  let preview = "";
  let index = 0;
  while (index < text.length && preview.length <= DESCRIPTION_PREVIEW_LENGTH) {
    whitespace.lastIndex = index;
    if (whitespace.test(text)) {
      preview += " ";
      index = whitespace.lastIndex;
    } else {
      preview += text[index];
      index++;
    }
  }
  return preview.length > DESCRIPTION_PREVIEW_LENGTH
    ? `${preview.slice(0, DESCRIPTION_PREVIEW_LENGTH - 1)}…`
    : preview;
}

export type Aliases = Record<string, string>;

const aliasesSchema = z.record(z.string(), z.string());

export const aliasSettings = defineSettings({
  id: "aliases",
  scope: "host",
  version: 1,
  schema: z.object({ aliases: aliasesSchema.default({}) }),
});

/** The stored aliases, pushed once on subscribe and again after every write. */
export const aliasWatch = defineSubscription({
  name: "alias.watch",
  input: z.object({}),
  event: z.object({ revision: z.string(), aliases: aliasesSchema }),
});

/** Returns why `name` cannot be an alias, or null when it can. */
export function nameError(name: string): string | null {
  if (!NAME_PATTERN.test(name)) {
    return `"${name}" is not a valid alias name: use lowercase letters, digits, _ or -, starting with a letter.`;
  }
  if (name === ALIAS_COMMAND) return `/${ALIAS_COMMAND} cannot be aliased.`;
  return null;
}

export type AliasInput =
  | { kind: "list" }
  | { kind: "add"; name: string; text: string }
  | { kind: "remove"; name: string }
  | { kind: "error"; text: string };

/** Parses the text after `/alias`. A leading `/` on the name is accepted. */
export function parseAliasInput(args: string): AliasInput {
  const [verb = "", rawName = "", text = ""] = splitWords(args, 2);
  if (verb === "" || verb === "list") return { kind: "list" };
  const name = rawName.replace(/^\//, "");
  if (ADD_VERBS.includes(verb)) {
    if (name === "" || text === "") {
      return { kind: "error", text: `Usage: /${ALIAS_COMMAND} add <name> <text>` };
    }
    const invalid = nameError(name);
    return invalid ? { kind: "error", text: invalid } : { kind: "add", name, text };
  }
  if (REMOVE_VERBS.includes(verb)) {
    if (name === "") return { kind: "error", text: `Usage: /${ALIAS_COMMAND} remove <name>` };
    return { kind: "remove", name };
  }
  return {
    kind: "error",
    text: `Unknown /${ALIAS_COMMAND} verb "${verb}". Use add <name> <text>, remove <name> or list.`,
  };
}

/** Splits off `count` leading words; the last element is the untouched remainder. */
function splitWords(input: string, count: number): string[] {
  const words: string[] = [];
  let rest = input.trim();
  for (let taken = 0; taken < count && rest !== ""; taken += 1) {
    const end = rest.search(/\s/);
    if (end === -1) return [...words, rest];
    words.push(rest.slice(0, end));
    rest = rest.slice(end).trimStart();
  }
  return [...words, rest];
}

export type Expansion = { kind: "prompt"; text: string } | { kind: "error"; text: string };

// Cache one large template per settings snapshot; short templates are cheaper to search directly.
const largeTemplates = new WeakMap<Aliases, { template: string; hasArgs: boolean }>();

function hasArgsPlaceholder(aliases: Aliases, template: string): boolean {
  if (template.length <= 4096) return template.includes(ARGS_PLACEHOLDER);
  const cached = largeTemplates.get(aliases);
  if (cached?.template === template) return cached.hasArgs;
  const hasArgs = template.includes(ARGS_PLACEHOLDER);
  largeTemplates.set(aliases, { template, hasArgs });
  return hasArgs;
}

/**
 * Resolves `/name args` to the text sent to the agent. `{args}` in the alias text is replaced
 * with `args`; without a placeholder, `args` is appended. A result starting with `/` that names
 * another alias is expanded again.
 */
export function expandAlias(aliases: Aliases, name: string, args: string): Expansion {
  let currentName = name;
  let currentArgs = args;
  for (let depth = 0; depth < MAX_ALIAS_DEPTH; depth += 1) {
    const template = aliases[currentName];
    if (template === undefined || !Object.hasOwn(aliases, currentName)) {
      return { kind: "error", text: `Unknown alias "/${currentName}".` };
    }
    const text = hasArgsPlaceholder(aliases, template)
      ? template.replaceAll(ARGS_PLACEHOLDER, () => currentArgs).trim()
      : template && currentArgs ? `${template} ${currentArgs}` : template || currentArgs;
    if (!text.trimStart().startsWith("/")) return { kind: "prompt", text };
    const [head = "", rest = ""] = splitWords(text, 1);
    const target = head.startsWith("/") ? head.slice(1) : "";
    if (target === "" || !Object.hasOwn(aliases, target)) return { kind: "prompt", text };
    currentName = target;
    currentArgs = rest;
  }
  return {
    kind: "error",
    text: `/${name} nests more than ${MAX_ALIAS_DEPTH} aliases deep; check for a cycle.`,
  };
}

/** Expands a known slash alias in a draft, leaving other input alone. */
export function expandDraftAlias(aliases: Aliases, prompt: string): Expansion | null {
  if (!prompt.startsWith("/")) return null;
  const [command = "", args = ""] = splitWords(prompt, 1);
  const name = command.slice(1);
  return Object.hasOwn(aliases, name) ? expandAlias(aliases, name, args) : null;
}
