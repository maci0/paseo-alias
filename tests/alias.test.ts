import { expect, mock, test } from "bun:test";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import contribute from "../index.server";
import { expandAlias, expandDraftAlias, filterAliases, parseAliasInput, previewAlias } from "../shared/alias";

test("parseAliasInput reads verbs, synonyms and the untouched text", () => {
  expect(parseAliasInput("")).toEqual({ kind: "list" });
  expect(parseAliasInput("list")).toEqual({ kind: "list" });
  expect(parseAliasInput("add rev /perf-review  {args}")).toEqual({
    kind: "add",
    name: "rev",
    text: "/perf-review  {args}",
  });
  expect(parseAliasInput("set /gm good morning")).toEqual({ kind: "add", name: "gm", text: "good morning" });
  for (const verb of ["remove", "rm", "delete"]) {
    expect(parseAliasInput(`${verb} gm`)).toEqual({ kind: "remove", name: "gm" });
  }
});

test("parseAliasInput rejects bad names, missing parts and unknown verbs", () => {
  for (const input of [
    "add Gm hi",
    "add 1x hi",
    "add my_alias hi",
    "add alias hi",
    "add gm",
    "add",
    "remove",
    "frob gm",
  ]) {
    expect(parseAliasInput(input).kind).toBe("error");
  }
});

test("expandAlias substitutes or appends arguments", () => {
  const aliases = { gm: "good morning", rev: "/perf-review {args} --strict", both: "{args} and {args}" };
  expect(expandAlias(aliases, "gm", "")).toEqual({ kind: "prompt", text: "good morning" });
  expect(expandAlias(aliases, "gm", "now what")).toEqual({ kind: "prompt", text: "good morning now what" });
  expect(expandAlias(aliases, "rev", "src/app.ts")).toEqual({
    kind: "prompt",
    text: "/perf-review src/app.ts --strict",
  });
  expect(expandAlias(aliases, "both", "$&")).toEqual({ kind: "prompt", text: "$& and $&" });
  expect(expandAlias(aliases, "nope", "").kind).toBe("error");
});

test("expandAlias follows nested aliases and reports a cycle", () => {
  const aliases = { a: "/b one", b: "/c {args} two", c: "do", loop: "/loop" };
  expect(expandAlias(aliases, "a", "zero")).toEqual({ kind: "prompt", text: "do one zero two" });
  expect(expandAlias(aliases, "loop", "").kind).toBe("error");
  expect(expandAlias({ toString: "x", p: "/toString" }, "p", "")).toEqual({ kind: "prompt", text: "x" });
});

test("expandAlias preserves prompt whitespace and recognizes an indented nested command", () => {
  expect(expandAlias({ plain: "  text  " }, "plain", "")).toEqual({ kind: "prompt", text: "  text  " });
  expect(expandAlias({ nested: " \t /plain", plain: "text" }, "nested", "arg  ")).toEqual({
    kind: "prompt",
    text: "text arg",
  });
  expect(expandAlias({}, "constructor", "").kind).toBe("error");
});

test("expandAlias refuses to send empty text", () => {
  expect(expandAlias({ ask: "{args}" }, "ask", "").kind).toBe("error");
  expect(expandAlias({ ask: "{args}" }, "ask", "why")).toEqual({ kind: "prompt", text: "why" });
});

test("previewAlias matches whitespace normalization and truncation", () => {
  const normalize = (text: string) => {
    const line = [...text.replace(/\s+/g, " ")];
    return line.length > 60 ? `${line.slice(0, 59).join("")}…` : line.join("");
  };
  for (const text of [
    "",
    "a".repeat(60),
    "a".repeat(61),
    "a".repeat(59) + " ".repeat(200),
    "a".repeat(59) + "\r\n" + "b",
    "\t".repeat(500) + "abc",
    " \t word   ".repeat(100),
    "a".repeat(58) + "🟣" + "z",
    "a".repeat(58) + "🟣zz",
  ]) {
    expect(previewAlias(text)).toBe(normalize(text));
    expect(previewAlias(text)).not.toMatch(/\p{Surrogate}/u);
  }
});

test("releasing the alias subscription during its initial read settles setup", async () => {
  const controller = new AbortController();
  const unsubscribe = mock(() => {});
  const push = mock(async () => {});
  let handle!: (_input: object, context: { push: typeof push; signal: AbortSignal }) => Promise<void>;
  contribute({
    registerSettings: () => ({
      subscribe: () => unsubscribe,
      read: async () => {
        controller.abort();
        return { status: "ready", revision: 1, values: { aliases: {} } };
      },
    }),
    handle: (_contract: unknown, handler: typeof handle) => {
      handle = handler;
    },
  } as unknown as PluginServerContext);

  await handle({}, { push, signal: controller.signal });
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});

test("expands known draft aliases with arguments and leaves other input alone", () => {
  const aliases = { review: "Review {args}", check: "/review", loop: "/loop" };
  expect(expandDraftAlias(aliases, "/check src")).toEqual({ kind: "prompt", text: "Review src" });
  expect(expandDraftAlias(aliases, " /check src")).toEqual({ kind: "prompt", text: "Review src" });
  expect(expandDraftAlias(aliases, "/loop")?.kind).toBe("error");
  expect(expandDraftAlias(aliases, "/clear")).toBeNull();
  expect(expandDraftAlias(aliases, "please /check src")).toBeNull();
});

test("alias search matches slash names and prompt text without changing list order", () => {
  const aliases = { rev: "/review {args}", gm: "Review the morning news" };
  const names = ["gm", "rev"];
  expect(filterAliases(names, aliases, " /REV ")).toEqual(["rev"]);
  expect(filterAliases(names, aliases, "review")).toEqual(names);
  expect(filterAliases(names, aliases, "news")).toEqual(["gm"]);
  expect(filterAliases(names, aliases, "missing")).toEqual([]);
  expect(filterAliases(names, aliases, "  ")).toEqual(names);
});
