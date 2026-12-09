import assert from "node:assert/strict";
import { expandAlias } from "../../shared/alias";

const size = Number(process.argv[2] ?? 1_000_000);
const baseline = process.argv[3];
const expand: typeof expandAlias = baseline ? (await import(baseline)).expandAlias : expandAlias;
const payload = "x".repeat(size);
const aliases = { prompt: payload };
for (let sample = 0; sample < 5; sample++) {
  const start = performance.now();
  for (let index = 0; index < 1_000; index++) {
    const result = expand(aliases, "prompt", "");
    assert(result.kind === "prompt" && result.text === payload);
  }
  console.log(JSON.stringify({ size, baseline: Boolean(baseline), elapsedMs: performance.now() - start }));
}
