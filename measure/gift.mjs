// Raises one on a text nobody has at hand (poems.txt), lets it talk, and writes the lines that are its own on its door frame.
//   node gift.mjs NAME "raised on ..." TEXT
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
const [, , name, from, file] = process.argv, text = await readFile(file, "utf8");
const type = { html: "text/html", js: "text/javascript", css: "text/css", wasm: "application/wasm", json: "application/json", txt: "text/plain", svg: "image/svg+xml", woff: "font/woff", jpg: "image/jpeg" };
createServer(async (q, a) => { const f = decodeURIComponent(q.url.split("?")[0]).replace(/^\/little\//, "") || "index.html"; try { const b = await readFile("../" + f); a.writeHead(200, { "content-type": type[f.split(".").pop()] || "application/octet-stream" }); a.end(b); } catch { a.writeHead(404); a.end(); } }).listen(8080);
await mkdir("seen", { recursive: true });
const browser = await chromium.launch(), page = await (await browser.newContext({ viewport: { width: 1000, height: 1000 }, acceptDownloads: true })).newPage();
await page.goto("http://localhost:8080/little/"); await page.waitForTimeout(800);
await page.fill("#text", text); await page.fill("#name", name); await page.fill("#from", from); await page.click("#raise");
await page.waitForFunction(() => little.state === "grown" && little.card, null, { timeout: 480000 });
console.log("grown:", await page.textContent("#about"), "| marks:", JSON.stringify(await page.evaluate(() => one.marks.map(m => [m.seconds, m.text]))));
const said = []; for (let i = 0; i < 90; i++) said.push(await page.evaluate(() => ask("")));
for (const q of ["妳是誰？", "妳在嗎？", "妳想我嗎？", "Orion?"]) for (let i = 0; i < 3; i++) console.log(">", q, "=>", (await page.evaluate(t => ask(t), q)).replace(/\n/g, " / "));
const bare = s => s.replace(/[^\p{L}]/gu, ""), all = bare(text), copied = s => { const b = bare(s); let most = 0; for (let i = 0; i < b.length; i++) while (i + most < b.length && all.includes(b.slice(i, i + most + 1))) most++; return most; };
const rows = [...new Set(said.map(s => s.trim()))].map(s => ({ s, long: bare(s).length, copied: copied(s) }));
for (const r of rows) console.log(`* ${r.s.replace(/\n/g, " / ")}   (${r.long} letters, longest copy ${r.copied})`);
const own = rows.filter(r => !r.s.includes("\n") && r.long >= 4 && r.long <= 22 && r.copied < r.long).sort((a, b) => a.copied / a.long - b.copied / b.long).slice(0, 18);
let n = 0; for (const r of own) { await page.evaluate(s => write(s), r.s); const got = page.waitForEvent("download"); await page.click("#save"); await (await got).saveAs(`seen/${String(++n).padStart(2, "0")}.jpg`); console.log(`card ${n}: ${r.s}`); await page.waitForTimeout(150); }
await browser.close(); process.exit(0);
