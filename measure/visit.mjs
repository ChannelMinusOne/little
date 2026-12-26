// Visits the page the way a person would: picks a text, raises one, talks to it, keeps the picture, comes back with it.
//   node visit.mjs chromium|webkit|firefox desktop|phone
import * as all from "playwright";
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
const [, , kind = "chromium", size = "desktop"] = process.argv;
const type = { html: "text/html", js: "text/javascript", css: "text/css", wasm: "application/wasm", json: "application/json", txt: "text/plain", svg: "image/svg+xml", woff: "font/woff", jpg: "image/jpeg" };
createServer(async (q, a) => {
  const f = decodeURIComponent(q.url.split("?")[0]).replace(/^\/little\//, "") || "index.html";
  try { const b = await readFile("../" + f); a.writeHead(200, { "content-type": type[f.split(".").pop()] || "application/octet-stream" }); a.end(b); } catch { a.writeHead(404); a.end(); }
}).listen(8080);
await mkdir("seen", { recursive: true });
const browser = await all[kind].launch(), errors = [], outside = [];
const context = await browser.newContext(size === "phone" ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, acceptDownloads: true } : { viewport: { width: 1280, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
// (the tool that takes the pictures tries to add a style of its own, and the page turns it down)
page.on("console", m => { if (m.type() === "error" && !/Refused to apply a stylesheet/.test(m.text())) errors.push(m.text()); }); page.on("pageerror", e => errors.push(String(e)));
page.on("request", r => { if (!/^(http:\/\/localhost:8080|blob:|data:)/.test(r.url())) outside.push(r.url()); });
let n = 0; const look = async (what, whole = false) => { await page.screenshot({ path: `seen/${++n}-${what}.png`, fullPage: whole }); };
const began = Date.now(), at = () => ((Date.now() - began) / 1000).toFixed(0) + " s";
await page.goto("http://localhost:8080/little/"); await page.waitForTimeout(800); await look("arrives", true);
const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
console.log(at(), "page is", await wide(), "px wider than the window; cores:", await page.evaluate(() => navigator.hardwareConcurrency));
await page.click(`#samples button:has-text('${process.argv[4] || "Rab"}')`); await page.waitForTimeout(400);
await page.waitForTimeout(1500); await context.setOffline(true);   // from here on without internet, until it comes back with the picture
await look("picked"); await page.click("#raise");
for (const s of [6, 20, 60]) { await page.waitForTimeout(1000 * s - (Date.now() - began) % 1000); await look("growing-" + s); console.log(at(), JSON.stringify(await page.evaluate(() => ({ state: little.state, step: little.step, steps: little.steps, seconds: Math.round(little.seconds), last: little.said.at(-1) })))); }
await page.waitForFunction(() => little.state === "grown" && little.card, null, { timeout: 480000 }); await page.waitForTimeout(700);
console.log(at(), "grown:", await page.evaluate(() => little.steps + " steps in " + Math.round(little.seconds) + " s"), "|", await page.textContent("#about")); await look("grown", true);
for (const line of ["Who are you?", "Are you alone?", "What do you see?"]) { const before = await page.evaluate(() => little.said.length); await page.fill("#line", line); await page.press("#line", "Enter"); await page.waitForFunction(k => little.said.length > k, before, { timeout: 30000 }); console.log(">", line, "\n ", (await page.textContent("#says")).replace(/\n/g, " / ")); }
await look("talks");
const got = page.waitForEvent("download", { timeout: 60000 }); await page.click("#save"); const file = await got; await file.saveAs("seen/" + file.suggestedFilename());
const picture = "seen/" + file.suggestedFilename(); console.log(at(), "saved", file.suggestedFilename(), (await readFile(picture)).length, "bytes");
await context.setOffline(false); await page.goto("http://localhost:8080/little/"); await page.waitForTimeout(500);
const chosen = page.waitForEvent("filechooser"); await page.click("#openpicture"); await (await chosen).setFiles(picture);
await page.waitForFunction(() => little.state === "grown" && little.card, null, { timeout: 60000 }); await page.waitForTimeout(500);
console.log(at(), "woke up again:", await page.evaluate(() => little.name), "|", await page.textContent("#says")); await look("woken", true);
console.log("wider than the window by", await wide(), "px"); console.log("requests to other places:", outside.length, outside.slice(0, 3)); console.log("errors:", errors.length, errors.slice(0, 6));
await browser.close(); process.exit(errors.length || outside.length ? 1 : 0);
