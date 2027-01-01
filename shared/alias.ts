import { defineSettings, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";

export const ALIAS_COMMAND = "alias";
export const ARGS_PLACEHOLDER = "{args}";
/** An alias chain longer than this is reported as a cycle. */
export const MAX_ALIAS_DEPTH = 4;
// Paseo throws on a slash command name outside this pattern.
const NAME_PATTERN = /^[a-z][a-z0-9-]*$/;
const ADD_VERBS = ["add", "set"];
const REMOVE_VERBS = ["remove", "rm", "delete"];

const DESCRIPTION_PREVIEW_LENGTH = 60;
const PREVIEW_HEAD = new RegExp(`^(?:\\s+|\\S){0,${DESCRIPTION_PREVIEW_LENGTH + 1}}`, "u");

/** Collapses whitespace and truncates, reading only as much of `text` as the preview needs. */
export function previewAlias(text: string): string {
  const [head = ""] = PREVIEW_HEAD.exec(text) ?? [];
  const characters = [...head.replace(/\s+/g, " ")];
  if (characters.length <= DESCRIPTION_PREVIEW_LENGTH) return characters.join("");
  return `${characters.slice(0, DESCRIPTION_PREVIEW_LENGTH - 1).join("")}…`;
}

export type Aliases = Record<string, string>;

export function filterAliases(names: string[], aliases: Aliases, query: string): string[] {
  const term = query.trim().toLowerCase();
  if (!term) return names;
  return names.filter((name) => `/${name}`.toLowerCase().includes(term) || aliases[name]?.toLowerCase().includes(term));
}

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
    return `"${name}" is not a valid name: use lowercase letters, digits or -, starting with a letter.`;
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

/**
 * Resolves `/name args` to the text sent to the agent. `{args}` in the alias text is replaced
 * with `args`; without a placeholder, `args` is appended. A result starting with `/` that names
 * another alias is expanded again.
 */
export function expandAlias(aliases: Aliases, name: string, args: string): Expansion {
  let currentName = name;
  let currentArgs = args;
  let runsItself = false;
  for (let depth = 0; depth < MAX_ALIAS_DEPTH; depth += 1) {
    const template = aliases[currentName];
    if (template === undefined || !Object.hasOwn(aliases, currentName)) {
      return { kind: "error", text: `Unknown alias "/${currentName}".` };
    }
    const text = template.includes(ARGS_PLACEHOLDER)
      ? template.replaceAll(ARGS_PLACEHOLDER, () => currentArgs).trim()
      : template && currentArgs
        ? `${template} ${currentArgs}`
        : template || currentArgs;
    if (text.trim() === "") return { kind: "error", text: `/${name} needs arguments: its text is empty without them.` };
    if (!text.trimStart().startsWith("/")) return { kind: "prompt", text };
    const [head = "", rest = ""] = splitWords(text, 1);
    const target = head.startsWith("/") ? head.slice(1) : "";
    if (target === "" || !Object.hasOwn(aliases, target)) return { kind: "prompt", text };
    currentName = target;
    currentArgs = rest;
    runsItself ||= target === name;
  }
  return {
    kind: "error",
    text: runsItself
      ? `/${name} runs itself, so it never reaches the agent.`
      : `/${name} nests more than ${MAX_ALIAS_DEPTH} aliases deep; check for a cycle.`,
  };
}

/** Stands in for the arguments while an example is expanded. Private use, so no alias is likely to contain it. */
const ARGS_MARK = "\uE000";
const EXCERPT_HEAD = 80;
const EXCERPT_TAIL = 40;

/** Collapses whitespace and cuts the middle out of a long text, between words or else between characters. */
function excerpt(text: string): string {
  const line = text.replace(/\s+/g, " ");
  if (line.length <= EXCERPT_HEAD + EXCERPT_TAIL) return line;
  const head = line.slice(0, EXCERPT_HEAD).replace(/[\uD800-\uDBFF]$/, "");
  const tail = line.slice(-EXCERPT_TAIL).replace(/^[\uDC00-\uDFFF]/, "");
  return `${head.replace(/(\S)\s\S*$/, "$1")} … ${tail.replace(/^\S*\s(?=\S)/, "")}`;
}

export type Example = { kind: "example"; parts: string[] } | { kind: "error"; text: string };

/**
 * What `/name` sends when it is given arguments, as the texts before, between and after them. Each is one line, cut in
 * the middle when long. An error means that the alias cannot run with any arguments.
 */
export function expandExample(aliases: Aliases, name: string): Example {
  const expansion = expandAlias(aliases, name, ARGS_MARK);
  if (expansion.kind === "error") return expansion;
  return { kind: "example", parts: expansion.text.split(ARGS_MARK).map(excerpt) };
}

/** Expands a known slash alias in a draft, leaving other input alone. */
export function expandDraftAlias(aliases: Aliases, prompt: string): Expansion | null {
  if (!prompt.trimStart().startsWith("/")) return null;
  const [command = "", args = ""] = splitWords(prompt, 1);
  const name = command.slice(1);
  return Object.hasOwn(aliases, name) ? expandAlias(aliases, name, args) : null;
}
