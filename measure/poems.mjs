// The model in our flower (github.com/ChannelMinusOne/flower) writes poems, so that a little one can read them.
//   node poems.mjs FLOWER HOW-MANY > poems.txt
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { availableParallelism } from "node:os";
if (isMainThread) {
  const [, , folder, many = "600"] = process.argv, crew = availableParallelism(), all = [];
  await Promise.all(Array.from({ length: crew }, (_, me) => new Promise((yes, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { folder, many: +many, crew, me } }); w.on("message", ([seed, text]) => { all[seed] = text; }); w.on("error", no); w.on("exit", yes); })));
  // "~" starts a new poem. The last one of every run is cut off in the middle, so it stays out.
  const poems = all.filter(Boolean).flatMap(t => t.split("~").slice(0, -1)).map(t => t.replace(/＊/g, "").trim()).filter(t => t.length > 3);
  console.log(poems.map(p => p.replace(/([。？！])(?=.)/g, "$1\n")).join("\n\n"));
  console.error(poems.length + " poems, " + poems.join("").length + " characters");
} else {
  const { folder, many, crew, me } = workerData; let heard;
  const box = vm.createContext({ Response, Blob, DecompressionStream, TextDecoder, crypto, URL, postMessage: m => { heard = m; }, importScripts: (...f) => f.forEach(run) });
  function run(f) { vm.runInContext(readFileSync(folder + "/" + f.split("?")[0], "utf8"), box, { filename: f }); }
  run("worker.js");
  const file = readFileSync(folder + "/flower.jpg"); await box.onmessage({ data: { file: new Uint8Array(file).buffer } });
  if (heard.say !== "awake") throw Error(JSON.stringify(heard));
  for (let seed = 1 + me; seed <= many; seed += crew) { await box.onmessage({ data: { write: "~", length: 96, heat: .85, seed } }); parentPort.postMessage([seed, heard.text]); }
}
