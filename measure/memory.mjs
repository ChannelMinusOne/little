// How far back may it look while it talks? One little one per text, raised with the page's own worker.
// Then the same numbers talk with a memory of 1 to 64 word pieces, and we count what is copied from the book.   node memory.mjs TEXT
import { readFileSync } from "node:fs";
import vm from "node:vm";
const file = process.argv[2], text = readFileSync(file, "utf8").replace(/\r/g, ""), wasm = readFileSync(new URL("../little.wasm", import.meta.url));
let got = []; const box = vm.createContext({ WebAssembly, Response, Blob, CompressionStream, DecompressionStream, postMessage: m => got.push(m), importScripts: (...all) => all.forEach(run) });
function run(f) { vm.runInContext(readFileSync(new URL("../" + f, import.meta.url), "utf8").replace("const BACK = 8;", "let BACK = 8;"), box, { filename: f }); }
run("learn.js");
const send = async data => { got = []; await box.onmessage({ data }); return got; };
const [{ pieces, told, words }] = await send({ kind: "pieces", text, most: 512 }), size = { V: pieces.length, D: 80, L: 2, H: 4, T: 64 };
await send({ kind: "start", wasm, size, pieces, told, words, share: 24, batch: 24, seed: 1, me: 0 });
const steps = Math.round(Math.min(400 + text.length / 110, 3000));
let [part] = await send({ kind: "go" }), mean = part.surprise;
for (let step = 1; step <= steps; step++) {
  const slope = Math.min(1, step / 40) * (.05 + .95 * .5 * (1 + Math.cos(Math.PI * step / steps)));
  for (const m of await send({ kind: "sum", g: part.g, step, rate: .007 * slope, turn: .07 * slope, more: step < steps, batch: 24, share: 24 }))
    if (m.kind === "part") { part = m; mean = .97 * mean + .03 * m.surprise; }
}
console.log(`##### ${file}: ${steps} steps, surprise ${mean.toFixed(2)}, ${told.length} pieces, ${(text.length / told.length).toFixed(1)} letters each`);
const [{ w }] = await send({ kind: "keep" }); await send({ kind: "load", wasm, size, pieces, words, w });

const RUN = 6, cutWords = t => t.toLowerCase().match(/[\p{L}\p{M}]+(?:['’][\p{L}]+)*/gu) || [], book = cutWords(text), runs = new Set();
for (let i = 0; i + RUN <= book.length; i++) runs.add(book.slice(i, i + RUN).join(" "));
function copied(said) {                          // which words sit in a run of six or more that is in the book?
  const w = cutWords(said), yes = w.map(() => false);
  for (let i = 0; i + RUN <= w.length; i++) if (runs.has(w.slice(i, i + RUN).join(" "))) yes.fill(true, i, i + RUN);
  return yes;
}
for (const back of [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 24, 32, 48, 64]) {
  let all = 0, taken = 0; const first = [];
  for (let k = 0; k < 60; k++) {
    const said = vm.runInContext(`BACK = ${back}; speak(cut("\\n"), 120, .7, ${1000 + k}, null, false)`, box), yes = copied(said);
    all += yes.length; taken += yes.filter(Boolean).length;
    if (k < 5) { let i = 0; first.push(said.replace(/[\p{L}\p{M}]+(?:['’][\p{L}]+)*/gu, x => yes[i++] ? `[${x}]` : x).replace(/\](\P{L}*?)\[/gu, "$1").trim().split("\n").join(" / ")); }
  }
  console.log(`@@ ${back} ${(100 * taken / all).toFixed(1)} % of ${all} words`);
  for (const f of first) console.log("   * " + f);
}
