import { expect, mock, test } from "bun:test";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import contribute from "../index.server";
import {
  expandAlias,
  expandDraftAlias,
  expandExample,
  filterAliases,
  parseAliasInput,
  previewAlias,
} from "../shared/alias";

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

test("expandAlias tells an alias that runs itself from one that only nests too deep", () => {
  const aliases = { a: "/b", b: "/a", into: "/a", c1: "/c2", c2: "/c3", c3: "/c4", c4: "/c5", c5: "done" };
  expect(expandAlias(aliases, "a", "").text).toBe("/a runs itself, so it never reaches the agent.");
  expect(expandAlias(aliases, "into", "").text).toContain("more than 4 aliases deep");
  expect(expandAlias(aliases, "c1", "").text).toContain("more than 4 aliases deep");
  // The second `/echo` comes from the arguments, so this one ends.
  expect(expandAlias({ echo: "/say {args}", say: "{args}" }, "echo", "/echo hi")).toEqual({
    kind: "prompt",
    text: "hi",
  });
});

test("expandExample splits what is sent at every place the arguments end up", () => {
  const aliases = { gm: "good morning", rev: "/review {args} now", strict: "/rev {args} --strict", ask: "{args}" };
  expect(expandExample(aliases, "gm")).toEqual({ kind: "example", parts: ["good morning ", ""] });
  expect(expandExample(aliases, "strict")).toEqual({ kind: "example", parts: ["/review ", " --strict now"] });
  expect(expandExample(aliases, "ask")).toEqual({ kind: "example", parts: ["", ""] });
  expect(expandExample({ two: "{args} and\n\n{args}" }, "two")).toEqual({ kind: "example", parts: ["", " and ", ""] });
});

test("expandExample reports only aliases that no arguments can run", () => {
  expect(expandExample({ loop: "/loop {args}" }, "loop").kind).toBe("error");
  expect(expandExample({ empty: "" }, "empty").kind).toBe("example");
});

test("expandExample cuts long texts in the middle, between words or else between characters", () => {
  const words = expandExample({ long: `/fix ${"word ".repeat(40)}{args}` }, "long");
  if (words.kind === "error") throw new Error(words.text);
  expect(words.parts[0]).toMatch(/^\/fix (word )+… (word )+$/);
  const example = expandExample({ long: `${"a".repeat(79)}${"🟣".repeat(100)}b {args}` }, "long");
  if (example.kind === "error") throw new Error(example.text);
  expect(example.parts[0]).toBe(`${"a".repeat(79)} … ${"🟣".repeat(19)}b `);
  expect(expandExample({ fits: `${"a".repeat(119)} {args}` }, "fits")).toEqual({
    kind: "example",
    parts: [`${"a".repeat(119)} `, ""],
  });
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
