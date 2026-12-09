import assert from "node:assert/strict";
import { previewAlias } from "../../shared/alias";

const size = Number(process.argv[2] ?? 1_000_000);
const baseline = process.argv.includes("--before");
const input = "prompt ".repeat(Math.ceil(size / 7)).slice(0, size);
const expected = input.slice(0, 59) + "…";
function oldPreview(text: string) {
  const line = text.replace(/\s+/g, " ");
  return line.length > 60 ? line.slice(0, 59) + "…" : line;
}
const preview = baseline ? oldPreview : previewAlias;
for (let sample = 0; sample < 5; sample++) {
  const start = performance.now();
  for (let index = 0; index < 25; index++) assert.equal(preview(input), expected);
  console.log(JSON.stringify({ baseline, size, elapsedMs: performance.now() - start }));
}
