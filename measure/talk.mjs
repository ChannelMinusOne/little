// Wakes up one from its picture and asks it the same questions many times.   node talk.mjs PICTURE-ON-X HOW-OFTEN "question" ...
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
const [, , id, often, ...questions] = process.argv;
const type = { html: "text/html", js: "text/javascript", css: "text/css", wasm: "application/wasm", json: "application/json", txt: "text/plain", svg: "image/svg+xml", woff: "font/woff", jpg: "image/jpeg" };
createServer(async (q, a) => { const f = decodeURIComponent(q.url.split("?")[0]).replace(/^\/little\//, "") || "index.html"; try { const b = await readFile("../" + f); a.writeHead(200, { "content-type": type[f.split(".").pop()] || "application/octet-stream" }); a.end(b); } catch { a.writeHead(404); a.end(); } }).listen(8080);
const browser = await chromium.launch(), page = await browser.newPage();
await page.goto("http://localhost:8080/little/#" + id); await page.waitForFunction(() => little.state === "grown" && little.card, null, { timeout: 60000 });
console.log("awake:", await page.textContent("#about"));
for (const q of questions) { const all = new Map(); for (let i = 0; i < +often; i++) { const a = await page.evaluate(t => ask(t), q); all.set(a, (all.get(a) || 0) + 1); } console.log("\n> " + q); for (const [a, k] of [...all].sort((x, y) => y[1] - x[1])) console.log(`${k} x ${a.replace(/\n/g, " / ")}`); }
await browser.close(); process.exit(0);
