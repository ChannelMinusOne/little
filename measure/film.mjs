// Films one growing up: the real page raises it, every drawing of it is kept, and afterwards they are played back faster.
//   node film.mjs raise TEXT NAME          seen/life.json, seen/little.jpg, and a list of things it says, with how much of each is copied
//   node film.mjs draw "LINE"              seen/film.mp4 and seen/NAME.jpg with that line on the frame
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { spawn } from "node:child_process";
const [, , what, a, b] = process.argv;
const type = { html: "text/html", js: "text/javascript", css: "text/css", wasm: "application/wasm", json: "application/json", txt: "text/plain", svg: "image/svg+xml", woff: "font/woff", jpg: "image/jpeg" };
createServer(async (q, r) => {
  const f = decodeURIComponent(q.url.split("?")[0]).replace(/^\/little\//, "") || "index.html";
  try { let d = await readFile("../" + f); if (f === "page.js") d = String(d).replace("seconds: t }", "seconds: t, surprise: now }");   // the film needs that number, the page doesn't
    r.writeHead(200, { "content-type": type[f.split(".").pop()] || "application/octet-stream" }); r.end(d); } catch { r.writeHead(404); r.end(); }
}).listen(8080);
await mkdir("seen", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" }), page = await (await browser.newContext({ viewport: { width: 1280, height: 1500 }, acceptDownloads: true })).newPage();
page.on("pageerror", e => console.log("error", String(e)));
await page.goto("http://localhost:8080/little/"); await page.waitForTimeout(800);
const save = async to => { const got = page.waitForEvent("download", { timeout: 120000 }); await page.click("#save"); await (await got).saveAs(to); };

if (what === "raise") {
  await page.evaluate(() => {
    window.film = []; const draw = Frame.draw; let last;
    Frame.draw = (canvas, one) => {
      if (one.hairs && one.hairs !== last) { last = one.hairs; film.push({ seconds: little.seconds, step: little.step, surprise: little.surprise, said: little.said.at(-1), marks: structuredClone(one.marks), hairs: Array.from(one.hairs, v => Math.round(v * 40)) }); }
      return draw(canvas, one);
    };
  });
  await page.click(`#samples button:has-text("${b}")`); await page.waitForTimeout(500); await page.fill("#name", b); await page.click("#raise");
  await page.waitForFunction(() => little.state === "grown" && little.card, null, { timeout: 600000 });
  console.log(await page.evaluate(() => `${little.steps} steps in ${Math.round(little.seconds)} s, ${film.length} drawings, ${navigator.hardwareConcurrency} cores`));
  await writeFile("seen/life.json", JSON.stringify(await page.evaluate(() => ({ film, end: { name: one.name, from: one.from, marks: one.marks } }))));
  const text = (await readFile("../" + a, "utf8")).toLowerCase().match(/[a-z']+/g), book = " " + text.join(" ") + " ";
  const copied = line => { const w = line.toLowerCase().match(/[a-z']+/g) || []; let most = 0; for (let i = 0; i < w.length; i++) for (let j = i + most + 1; j <= w.length && book.includes(" " + w.slice(i, j).join(" ") + " "); j++) most = j - i; return most; };
  for (const [said] of Object.entries(await page.evaluate(async () => { const all = {}; for (let i = 0; i < 90; i++) all[await ask("")] = 1; return all; }))) for (const l of said.split("\n")) if (l.trim().length > 14 && l.trim().length < 90) console.log(String(copied(l)).padStart(3), "|", l.trim());
  for (const q of ["Who are you?", "How old are you?", "What do you see?", "Can you speak?", "I love you.", "Good night!", "What is an AI?", "This is Orion."]) for (let i = 0; i < 6; i++) console.log(">", q, "|", (await page.evaluate(x => ask(x), q)).trim().replace(/\n/g, " / "));
  await save("seen/little.jpg");
} else {
  const life = JSON.parse(await readFile("seen/life.json", "utf8")), chosen = page.waitForEvent("filechooser"); await page.click("#openpicture"); await (await chosen).setFiles("seen/little.jpg");
  await page.waitForFunction(() => little.state === "grown" && little.card, null, { timeout: 60000 }); await page.waitForTimeout(1500);
  await page.evaluate(line => { one.marks.at(-1).text = line; face(); }, a);
  await save(`seen/${life.end.name.replace(/\W+/g, "")}.jpg`);
  life.end.marks.at(-1).text = a;
  await page.evaluate(life => {
    const { film, end } = life, FPS = 30, GROWS = 12.5, TOTAL = 18.5, EVERY = .6, soft = x => x * x * (3 - 2 * x), all = end.marks.at(-1).seconds;
    const first = Math.max(...film.map(f => f.surprise)), least = film.at(-1).surprise, tall = f => Math.max(0, Math.min(1, (first - f.surprise) / (first - least)));
    const when = s => 9 * (Math.exp(s / GROWS * Math.log(1 + all / 9)) - 1);       // the first seconds of its life go by slower than the last
    const at = s => film.reduce((m, f) => f.seconds <= s ? f : m, film[0]), line = (t, most) => { let l = (t.trim().split("\n").find(x => x.trim()) || "…").trim(); return l.length <= most ? l : l.slice(0, most).replace(/\s+\S*$/, ""); };
    const keys = Array.from({ length: Math.floor(GROWS / EVERY) }, (_, k) => at(when(k * EVERY))); keys.push(film.at(-1));
    const canvas = document.createElement("canvas"), look = looks(end.name); canvas.width = canvas.height = Frame.SIZE;
    window.frames_ = Math.round(TOTAL * FPS);
    window.shoot = n => {
      const s = n / FPS, k = Math.min(keys.length - 1, Math.floor(s / EVERY)), p = keys[k], q = keys[Math.min(keys.length - 1, k + 1)], e = soft(Math.min(1, s / EVERY - k)), growing = s < GROWS, since = growing ? s - k * EVERY : s - GROWS;
      const hair = Float32Array.from(p.hairs, (v, i) => (v + (q.hairs[i] - v) * (growing ? e : 1)) / 40), age = when(Math.min(s, GROWS)), marks = end.marks.filter(m => m !== end.marks.at(-1) && m.seconds < age - .5);
      const height = growing ? tall(p) + (tall(q) - tall(p)) * e : 1;
      if (growing) marks.push({ seconds: age, text: line(p.said, 34), height }); else marks.push(end.marks.at(-1));
      const mouth = since < .34 || !growing && since < 1.5 ? [.9, .3, .75, .2][Math.floor(since * 9) % 4] : 0, blink = [5.1, 9.6, 15.2, 17.4].some(b => s > b && s < b + .16);
      Frame.draw(canvas, { name: end.name, raisedOn: end.from, marks, hairs: hair, look, grown: Math.min(1, .15 + .85 * height), mouth, blink, done: s > GROWS + 1.6 });
      return canvas.toDataURL("image/jpeg", .96).slice(23);
    };
  }, life);
  const many = await page.evaluate(() => frames_), film = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", "30", "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "seen/film.mp4"], { stdio: ["pipe", "inherit", "inherit"] });
  for (let n = 0; n < many; n++) { const f = Buffer.from(await page.evaluate(k => shoot(k), n), "base64"); if (!film.stdin.write(f)) await new Promise(r => film.stdin.once("drain", r)); if (n % 90 === 0) await writeFile(`seen/frame-${String(n).padStart(3, "0")}.jpg`, f); }
  film.stdin.end(); await new Promise(r => film.on("close", r)); console.log(many, "frames");
}
await browser.close(); process.exit(0);
