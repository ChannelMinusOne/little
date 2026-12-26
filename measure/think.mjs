// How much does it help if it thinks of several things and says the likeliest one? Needs w.bin and w.json from try.py.
//   node think.mjs TEXT
import { readFileSync } from "node:fs";
import vm from "node:vm";
const got = [], text = readFileSync(process.argv[2], "utf8"), made = JSON.parse(readFileSync("w.json", "utf8"));
const w = new Float32Array(new Uint8Array(readFileSync("w.bin")).buffer), wasm = readFileSync("../little.wasm");
const box = vm.createContext({ WebAssembly, Response, Blob, CompressionStream, DecompressionStream, postMessage: m => got.push(m), importScripts: (...all) => all.forEach(run) });
function run(f) { vm.runInContext(readFileSync("../" + f, "utf8"), box, { filename: f }); }
run("learn.js");
const send = async data => { got.length = 0; await box.onmessage({ data }); return got[0]; }, words = vm.runInContext("learnWords", box)(text);
await send({ kind: "load", wasm, size: made.size, pieces: made.pieces, words, w });
const cut = t => t.toLowerCase().match(/[a-z']+/g) || [], book = " " + cut(text).join(" ") + " ";
const copied = line => { const c = cut(line); let most = 0; for (let i = 0; i < c.length; i++) for (let j = i + most + 1; j <= c.length && book.includes(" " + c.slice(i, j).join(" ") + " "); j++) most = j - i; return most / (c.length || 1); };
for (const [tries, heat] of [[1, .6], [8, .5], [8, .6], [8, .75], [24, .75]]) {
  const said = [], began = Date.now(); for (let i = 0; i < 16; i++) said.push((await send({ kind: "say", id: i, heat, tries, seed: 1000 + 100 * i })).text);
  console.log(`\n=== ${tries} thoughts, heat ${heat}: ${((Date.now() - began) / 16).toFixed(0)} ms each, ${said.filter(a => copied(a) > .8).length} of 16 copied almost whole`);
  for (const a of said) console.log(`${(100 * copied(a)).toFixed(0).padStart(4)} %  ${a.split("\n").join(" / ")}`);
}
for (const q of ["Who are you?", "Are you alone?", "What do you see?", "I love you."]) for (let i = 0; i < 3; i++) console.log("> " + q + "  " + (await send({ kind: "say", id: 1, text: q, seed: 77 * i })).text.split("\n").join(" / "));
