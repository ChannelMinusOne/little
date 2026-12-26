// Raises one in Node with the page's own worker, one core, and lets it talk.   node raise.mjs TEXT PIECES WIDTH STEPS (PIECES 0: let the worker decide)
import { readFileSync } from "node:fs";
import vm from "node:vm";
const [file, most, D, steps] = [process.argv[2], ...process.argv.slice(3).map(Number)];
const text = readFileSync(file, "utf8"), wasm = readFileSync(new URL("../little.wasm", import.meta.url));
let got = []; const box = vm.createContext({ WebAssembly, Response, Blob, CompressionStream, DecompressionStream, postMessage: m => got.push(m), importScripts: (...all) => all.forEach(run) });
function run(f) { vm.runInContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), box, { filename: f }); }
run("learn.js");
const send = async data => { got = []; await box.onmessage({ data }); return got; };
const [{ pieces, told, words }] = await send({ kind: "pieces", text, most }), size = { V: pieces.length, D, L: 2, H: 4, T: 64 };
const [{ N }] = await send({ kind: "start", wasm, size, pieces, told, words, share: 24, batch: 24, seed: 5, me: 0 });
console.log(`##### ${file} | ${pieces.length} pieces, width ${D}, ${N} numbers, ${told.length} pieces of text, ${words.length} words, ${steps} steps`);
let [part] = await send({ kind: "go" }), mean = part.surprise; const began = Date.now();
for (let step = 1; step <= steps; step++) {
  const slope = Math.min(1, step / 40) * (.05 + .95 * .5 * (1 + Math.cos(Math.PI * step / steps)));
  const all = await send({ kind: "sum", g: part.g, step, rate: .007 * slope, turn: .07 * slope, say: [10, 60, 200, 500].includes(step), free: step < steps / 2, more: step < steps, batch: 24, share: 24 });
  for (const m of all) if (m.kind === "babble") console.log(`  ${step}: ${m.text.trim().split("\n")[0]}`); else if (m.kind === "part") { part = m; mean = .97 * mean + .03 * m.surprise; }
}
console.log(`=== surprise ${mean.toFixed(2)}, ${((Date.now() - began) / 1000).toFixed(0)} s`);
const [{ w }] = await send({ kind: "keep" }); await send({ kind: "load", wasm, size, pieces, words, w });
const said = []; for (let i = 0; i < 14; i++) said.push((await send({ kind: "say", id: i, seed: 100 * i }))[0].text);
for (const a of said) console.log("* " + a.split("\n").join(" / "));
const all = said.join("\n"); let same = 0, n = 0; for (let i = 0; i + 12 < all.length; i++, n++) if (text.includes(all.slice(i, i + 12))) same++;
console.log(`runs of 12 letters copied: ${(100 * same / n).toFixed(0)} %`);
for (const ask of process.argv[6] ? process.argv.slice(6) : []) console.log(`> ${ask}  ->  ${(await send({ kind: "say", id: 0, text: ask, seed: 7 }))[0].text}`);
