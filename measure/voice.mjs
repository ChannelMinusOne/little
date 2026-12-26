// Wakes up one that try.py has raised (w.bin, w.json) with the page's own worker, and lets it speak with and without words.js.
//   node voice.mjs TEXT
import { readFileSync } from "node:fs";
import vm from "node:vm";
const got = [], text = readFileSync(process.argv[2], "utf8"), made = JSON.parse(readFileSync("w.json", "utf8"));
const w = new Float32Array(new Uint8Array(readFileSync("w.bin")).buffer), wasm = readFileSync("../little.wasm");
const box = vm.createContext({ WebAssembly, Response, Blob, CompressionStream, DecompressionStream, postMessage: m => got.push(m), importScripts: (...all) => all.forEach(run) });
function run(f) { vm.runInContext(readFileSync("../" + f, "utf8"), box, { filename: f }); }
run("learn.js");
const send = async data => { got.length = 0; await box.onmessage({ data }); return got[0]; };
const { learnWords, guard, packWords, unpackWords } = vm.runInContext("({ learnWords, guard, packWords, unpackWords })", box);

const words = learnWords(text), packed = await packWords(words), back = await unpackWords(packed);
console.log(`${words.length} words, ${packed.length} bytes in the picture, unpacked the same: ${JSON.stringify(back) === JSON.stringify([...words])}`);
const known = new Set(text.toLowerCase().match(/[\p{L}\p{M}]+/gu));
for (const [label, list] of [["any letters", null], ["words it has read", words]]) for (const heat of list ? [.75, .6, .5] : [.75]) {
  const loaded = await send({ kind: "load", wasm, size: made.size, pieces: made.pieces, words: list, w });
  const said = [], began = Date.now();
  for (let i = 0; i < 14; i++) said.push((await send({ kind: "say", id: i, longest: 60, heat, seed: 100 + 10 * i, lines: 3 })).text);
  const all = said.join("\n"), each = all.toLowerCase().match(/[\p{L}\p{M}]+/gu) || [];
  let same = 0, n = 0; for (let i = 0; i + 30 < all.length; i++, n++) if (text.includes(all.slice(i, i + 30))) same++;
  console.log(`\n=== ${label}, heat ${heat}: ${(100 * each.filter(a => known.has(a)).length / each.length).toFixed(0)} % real words, ${(100 * same / n).toFixed(0)} % of the runs of 30 letters copied, ${((Date.now() - began) / 14).toFixed(0)} ms each, ${loaded.N} numbers`);
  for (const a of said) console.log("* " + a.trim().split("\n").join(" / "));
}
if (process.argv[3]) for (const ask of process.argv.slice(3)) console.log(`\n> ${ask}\n` + (await send({ kind: "say", id: 1, text: ask, longest: 60, heat: .6, seed: 5, lines: 3 })).text.trim());

// odd texts
const tries = { "emoji with a selector": ["I love you \u2764\uFE0F so much \u2764\uFE0F I love you so", " \u2764\uFE0F"], "turned quotes": ["it’s ‘here’ it’s here", " ‘here’"], "Chinese": ["我爱你。我爱你。", "我你"], "nothing": ["", "a"], "one letter": ["aaaa a a", "a"], "fancy letters": ["𝓛𝓾𝓶𝓮𝓷 𝓛𝓾𝓶𝓲𝓷 𝓛𝓾𝓶𝓮𝓷 𝓛𝓾𝓶𝓲𝓷", " 𝓛𝓾"], "Greek": ["Καλή νύχτα, φως. Καλή νύχτα, φως.", " νύ"] };
for (const [name, [t, piece]] of Object.entries(tries)) { const l = learnWords(t), m = guard(l)(); console.log(`${name}: ${JSON.stringify([...l])}, may say ${JSON.stringify(piece)}: ${m.may(piece)}, packs: ${JSON.stringify(await unpackWords(await packWords(l))) === JSON.stringify([...l])}`); }
