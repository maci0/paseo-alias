import assert from "node:assert/strict";

const count = Number(process.argv[2] ?? 10_000);
const baseline = process.argv.includes("--before");
const names = Array.from({ length: count }, (_, index) => `alias-${index}`);
const aliases = Object.fromEntries(names.map((name) => [name, "Review the changes in {args}"]));
const selected = names[0]!;
let visited = 0;
for (let sample = 0; sample < 5; sample++) {
  const start = performance.now();
  for (let key = 0; key < 20; key++) {
    const draft = `Review the changes ${key}`;
    if (baseline) {
      // The old list-level editing state triggered this work for every keystroke.
      for (const name of Object.keys(aliases).sort()) {
        if (name === selected) continue;
        assert(aliases[name]?.replace(/\s+/g, " "));
        visited++;
      }
    }
    assert.notEqual(draft.trim(), aliases[selected]);
  }
  console.log(JSON.stringify({ count, baseline, visited, elapsedMs: performance.now() - start }));
}
