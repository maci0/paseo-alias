import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const LIMIT = 512 * 1024;
const bytes = readFileSync("alias.wasm");
assert.ok(bytes.length < LIMIT);
const module = new WebAssembly.Module(bytes);
assert.deepEqual(WebAssembly.Module.imports(module), []);
const { memory, hexu_input_v1, hexu_eval_v1 } = new WebAssembly.Instance(module).exports;
const replay = [];
function run(raw) {
  const input = Buffer.from(raw);
  assert.ok(input.length <= LIMIT);
  new Uint8Array(memory.buffer, hexu_input_v1(), input.length).set(input);
  const packed = hexu_eval_v1(input.length);
  const result = Buffer.from(
    memory.buffer,
    Number(packed >> 32n),
    Number(packed & 0xffffffffn),
  ).toString();
  replay.push([raw, result]);
  return JSON.parse(result);
}
function rpc(name, input) {
  const reply = run(JSON.stringify({ method: "alias." + name, input }));
  return reply.error ? { kind: "error", text: reply.error } : reply.output;
}
const parse = (args) => rpc("parse", { args });
for (const arg of ["", "list"]) assert.deepEqual(parse(arg), { kind: "list" });
assert.deepEqual(parse("add rev /perf-review  {args}"), {
  kind: "add",
  name: "rev",
  text: "/perf-review  {args}",
});
assert.deepEqual(parse("set /gm good morning"), { kind: "add", name: "gm", text: "good morning" });
for (const verb of ["remove", "rm", "delete"])
  assert.deepEqual(parse(verb + " gm"), { kind: "remove", name: "gm" });
for (const cmd of [
  "add Gm hi",
  "add 1x hi",
  "add my_alias hi",
  "add alias hi",
  "add gm",
  "add",
  "remove",
  "frob gm",
  "add é hi",
  "add ⛔ hi",
  "add //gm hey",
]) {
  assert.equal(parse(cmd).kind, "error", cmd);
}
const expand = (aliases, name, args = "") => rpc("expand", { aliases, name, args });
const good = (aliases, name, args, text) =>
  assert.deepEqual(expand(aliases, name, args), { kind: "prompt", text });
const aliases = {
  gm: "good morning",
  rev: "/perf-review {args} --strict",
  both: "{args} and {args}",
};
good(aliases, "gm", "", "good morning");
good(aliases, "gm", "now what", "good morning now what");
good(aliases, "rev", "src/app.ts", "/perf-review src/app.ts --strict");
good(aliases, "both", "$&", "$& and $&");
good({ a: "/b one", b: "/c {args} two", c: "do" }, "a", "zero", "do one zero two");
good({ toString: "x", p: "/toString" }, "p", "", "x");
good({ plain: "  text  " }, "plain", "", "  text  ");
good({ nested: " \t /plain", plain: "text" }, "nested", "arg  ", "text arg");
good({ ask: "{args}" }, "ask", "why", "why");
good({ a: "/b", b: "/c", c: "/d", d: "end" }, "a", "", "end");
good({ a: "$1 '$@' {args}" }, "a", '🍊 "\\\n\x00', "$1 '$@' 🍊 \"\\\n\x00");
for (const [map, name] of [
  [aliases, "nope"],
  [{}, "constructor"],
  [{ loop: "/loop" }, "loop"],
  [{ a: "/b", b: "/a" }, "a"],
  [{ ask: "{args}" }, "ask"],
  [{ a: "/b", b: "/c", c: "/d", d: "/e", e: "end" }, "a"],
]) {
  assert.equal(expand(map, name).kind, "error");
}
assert.match(expand({ a: "{args}".repeat(1050) }, "a", "q".repeat(512)).text, /exceeds/);
for (const text of [
  "",
  "a".repeat(60),
  "a".repeat(61),
  "a".repeat(59) + " ".repeat(200),
  "a".repeat(59) + "\r\nb",
  "\t".repeat(500) + "abc",
  " \t word   ".repeat(100),
  "a".repeat(58) + "🟣z",
  "a".repeat(58) + "🟣zz",
]) {
  const line = [...text.replace(/\s+/g, " ")];
  assert.equal(
    rpc("preview", { text }),
    line.length > 60 ? line.slice(0, 59).join("") + "…" : line.join(""),
  );
}
const draft = (text) =>
  rpc("draft", { aliases: { review: "Review {args}", check: "/review", loop: "/loop" }, text });
for (const input of ["/check src", " /check src", "\ufeff/check\u00a0src"])
  assert.deepEqual(draft(input), { kind: "prompt", text: "Review src" });
assert.equal(draft("/loop").kind, "error");
for (const input of ["/clear", "please /check src"]) assert.equal(draft(input), null);
for (const [query, names] of [
  [" /REV ", ["rev"]],
  ["review", ["gm", "rev"]],
  ["news", ["gm"]],
  ["missing", []],
  ["  ", ["gm", "rev"]],
]) {
  assert.deepEqual(
    rpc("filter", { aliases: { rev: "/review {args}", gm: "Review the morning news" }, query }),
    names,
  );
}
assert.deepEqual(rpc("filter", { aliases: { a: "CAFÉ 🟣" }, query: "é 🟣" }), ["a"]);
for (const text of ["ΟΣ", "ΟΣΑ", "Σ", "Ο\u0301Σ\u0301", "ΟΣ\u0301Α", "ΟΣΣ", "İSTANBUL"])
  assert.deepEqual(rpc("filter", { aliases: { a: text }, query: text.toLowerCase() }), ["a"]);
for (const raw of [
  "{",
  "[]",
  "{}x",
  '{"x":0,"x":1}',
  '{"a":"\\ud800"}',
  '{"a":"\\udc00"}',
  '{"a":1.}',
  '{"a":1e}',
  '{"a":' + "[".repeat(16) + "0" + "]".repeat(16) + "}",
  '{"a":[' + "0,".repeat(4095) + "0]}",
])
  assert.match(run(raw).error, /Invalid/);
assert.equal(run('{"method":"alias.preview","input":{"text":"\\ud83d\\udfe3"}}').output, "🟣");
assert.ok(run(" ".repeat(LIMIT - 2) + "{}").screens);
function invalid(bytes, length = bytes.length) {
  new Uint8Array(memory.buffer, hexu_input_v1(), bytes.length).set(bytes);
  const packed = hexu_eval_v1(length);
  const response = Buffer.from(memory.buffer, Number(packed >> 32n), Number(packed & 0xffffffffn));
  assert.match(JSON.parse(response.toString()).error, /Invalid JSON/);
}
invalid([], LIMIT + 1);
for (const bad of [
  [0xc0, 0x80],
  [0xed, 0xa0, 0x80],
  [0xf4, 0x90, 0x80, 0x80],
  [0xf0, 0x90],
]) {
  invalid([...Buffer.from('{"x":"'), ...bad, 34, 125]);
}

let state = { interactive: true, agentId: "a1", aliases: {}, revision: "" };
const render = (event, answers = []) => run(JSON.stringify({ ...state, event, answers }));
const command = (id, value) => render({ kind: "command", id, value }).effects[0];
const press = (id) => render({ kind: "press", id });
const input = (id, value) => render({ kind: "input", id, value });
const answer = (status, error) => render(undefined, [{ call: 1, output: { status, error } }]);
for (const arg of ["remove gm", "add gm hi"])
  assert.match(command("/alias", arg).message, /not loaded/);
state.revision = "r1";
state.aliases = { my_alias: "one", alias: "two", gm: "good morning" };
assert.deepEqual(
  render().commands.map((c) => c.id),
  ["/alias", "/gm"],
);
state.aliases = { rev: "/review", gm: "good  morning", ask: " " };
render();
state.aliases.gm = "good evening";
assert.deepEqual(
  render()
    .commands.slice(1)
    .map((c) => [c.id, c.title]),
  [
    ["/ask", "Empty alias"],
    ["/gm", "good evening"],
    ["/rev", "/review"],
  ],
);
state.aliases = { gm: "good evening" };
assert.deepEqual(
  render().commands.map((c) => c.id),
  ["/alias", "/gm"],
);
assert.deepEqual(command("/gm", "all"), {
  kind: "sendMessage",
  call: 2,
  agentId: "a1",
  text: "good evening all",
});
state.aliases = { gm: "good morning" };
assert.deepEqual(command("/alias", "list"), { kind: "openScreen", screenId: "aliases" });
assert.deepEqual(command("/alias", "add rev /review {args}").input, {
  revision: "r1",
  values: { aliases: { gm: "good morning", rev: "/review {args}" } },
});
answer("saved");
assert.deepEqual(command("/alias", "remove gm").input, { revision: "r1", values: { aliases: {} } });
assert.match(answer("conflict", "changed").effects[0].message, /Alias not saved: changed/);
assert.match(command("/alias", "remove nope").message, /Unknown alias/);
assert.equal(command("/alias", "set gm new").input.values.aliases.gm, "new");
answer("saved");
assert.equal(render({ kind: "describe", call: 8 }).effects[0].output.actions[0].id, "/alias");
assert.equal(
  render({ kind: "act", id: "/alias", input: { args: "rm gm" }, call: 9 }).effects[0].kind,
  "rpc",
);
assert.deepEqual(answer("saved").effects, [{ kind: "answer", call: 9 }]);
const visible = (frame, str) => JSON.stringify(frame.screens).includes(str);
assert.ok(visible(input("search", "night"), "No matching aliases"));
press("clear");
press("new");
assert.ok(visible(input("name", "//KELVIN"), "kelvin"));
input("name", "//GM");
input("body", "test");
assert.ok(visible(press("save"), "already exists"));
input("name", "rev");
input("body", "check\n{args}");
assert.ok(visible(input("args", "source"), "Preview: check source"));
assert.equal(press("save").effects[0].input.values.aliases.rev, "check\n{args}");
answer("saved");
assert.ok(visible(press("t:gm"), "Remove"));
assert.equal(press("c:gm").effects[0].text, "good morning");
press("e:gm");
input("body", "evening");
state.aliases.gm = "day";
assert.ok(visible(render(), "Changed on another client"));
assert.equal(press("save").effects[0].input.values.aliases.gm, "evening");
assert.ok(visible(answer("conflict", "changed"), "evening"));
press("cancel");
assert.ok(visible(press("r:gm"), "Confirm removal"));
press("cancel");
press("r:gm");
assert.deepEqual(press("confirm").effects[0].input.values.aliases, {});
answer("saved");
state.aliases = {};
assert.deepEqual(
  render().commands.map((c) => c.id),
  ["/alias"],
);
state.aliases = Object.fromEntries(Array.from({ length: 256 }, (_, i) => ["n" + i, "Prompt " + i]));
assert.equal(render().commands.length, 257);
assert.ok(visible(press("next"), "Previous"));
press("previous");
press("t:n0");
press("t:n1");
press("t:n10");
press("t:n1");
assert.ok(visible(render(), "e:n10"));
assert.ok(!visible(render(), 'e:n1"'));
assert.match(command("/alias", "add extra Hello").message, /maximum 256/);
for (const size of [9000, 85000]) {
  state.aliases = Object.fromEntries(
    Array.from({ length: 6 }, (_, i) => ["large" + i, "Prompt " + i + ": " + "x".repeat(size)]),
  );
  assert.ok(Buffer.byteLength(JSON.stringify(state.aliases)) > 50 * 1024);
  good(state.aliases, "large5", "tail", state.aliases.large5 + " tail");
  assert.equal(render().commands.length, 7);
  for (const [name, prompt] of Object.entries(state.aliases)) {
    const screen = press("t:" + name);
    assert.ok(visible(screen, prompt));
    assert.equal(press("c:" + name).effects[0].text, prompt);
    press("t:" + name);
  }
}
const native = execFileSync(".scratch/native", {
  input: Buffer.concat(replay.map(([line]) => Buffer.from(line + "\n"))),
  encoding: "utf8",
  maxBuffer: 8 * LIMIT,
});
assert.deepEqual(
  native.trimEnd().split("\n"),
  replay.map(([, line]) => line),
);
console.log(replay.length, "native and Wasm replies matched");
