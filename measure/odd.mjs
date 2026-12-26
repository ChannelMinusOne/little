// Gives the page what it doesn't expect: nothing, one letter, emoji, Chinese, five megabytes, damaged and hostile pictures.
//   node odd.mjs short|scripts|big|files|pictures|link|phone|speed
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
const group = process.argv[2] || "short", steps = +process.argv[3] || 60;
const type = { html: "text/html", js: "text/javascript", css: "text/css", wasm: "application/wasm", json: "application/json", txt: "text/plain", svg: "image/svg+xml", woff: "font/woff", jpg: "image/jpeg" };
createServer(async (q, a) => {
  const f = decodeURIComponent(q.url.split("?")[0]).replace(/^\/little\//, "") || "index.html";
  try {
    let b = await readFile("../" + f);
    if (f === "page.js" && group !== "speed" && group !== "phone") {   // only as long as it takes to see whether it works
      const s = b.toString(), t = s.replace(/(if \(step === 20\) \{[^\n]*?steps = )[^\n]*?; \}/, `$1${steps}; }`); if (s === t) console.log("!! could not shorten the training"); b = Buffer.from(t);
    }
    a.writeHead(200, { "content-type": type[f.split(".").pop()] || "application/octet-stream" }); a.end(b);
  } catch { a.writeHead(404); a.end(); }
}).listen(8080);
await mkdir("seen", { recursive: true });
const phone = group === "phone" || group === "keep";
const browser = await chromium.launch({ channel: "chrome" }), context = await browser.newContext(phone ? { viewport: { width: 360, height: 740 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, acceptDownloads: true } : { viewport: { width: 1280, height: 900 }, acceptDownloads: true });
const page = await context.newPage(), errors = [], outside = [];
page.on("console", m => { if (m.type() === "error") errors.push(m.text()); else if (m.text().startsWith("- ")) console.log(m.text()); }); page.on("pageerror", e => errors.push(String(e.stack || e)));
page.on("request", r => { if (!/^(http:\/\/localhost:8080|blob:|data:)/.test(r.url())) outside.push(r.url()); });
await page.addInitScript(() => {
  window.FREEZE = 0; let t = performance.now(); setInterval(() => { const n = performance.now(); FREEZE = Math.max(FREEZE, n - t - 50); t = n; }, 50);
  addEventListener("load", () => { const d = Frame.draw; window.DRAWN = { n: 0, ms: 0 }; Frame.draw = (...a) => { const t = performance.now(), r = d(...a); DRAWN.n++; DRAWN.ms += performance.now() - t; return r; }; });
});
const home = async () => { await page.goto("http://localhost:8080/little/"); await page.waitForTimeout(500); };
const look = async (name, whole = true) => page.screenshot({ path: `seen/${group}-${name}.png`, fullPage: whole });
async function give(what, text, name = "", most = 60000) {
  errors.length = 0; await home();
  await page.evaluate(t => { document.getElementById("text").value = t; document.getElementById("text").dispatchEvent(new Event("input", { bubbles: true })); }, text);
  if (name) await page.fill("#name", name);
  const before = await page.textContent("#much"), t0 = Date.now(); await page.evaluate(() => { FREEZE = 0; }); await page.click("#raise"); await page.waitForTimeout(200);
  if (await page.evaluate(() => little.state) !== "growing") { console.log(`- ${what}: doesn't start | says before: ${before} | after: ${await page.textContent("#much")}`, errors); return false; }
  let first = 0; const ok = await page.waitForFunction(() => little.said.length, null, { timeout: most }).then(() => { first = Date.now() - t0; return page.waitForFunction(() => little.state === "grown" && little.card, null, { timeout: most }); }).then(() => true, () => false);
  const r = await page.evaluate(() => ({ state: little.state, step: little.step, said: little.said.slice(-2), freeze: Math.round(FREEZE), about: document.getElementById("about").textContent, much: document.getElementById("much").textContent, wide: document.documentElement.scrollWidth - innerWidth }));
  console.log(`- ${what}: ${ok ? "grown" : "STUCK in state " + r.state + ", step " + r.step + " | " + r.much} | first words ${first} ms, all ${Date.now() - t0} ms, longest freeze ${r.freeze} ms, ${r.wide} px too wide | ${r.about} | says ${JSON.stringify(r.said).slice(0, 260)}`, errors.slice(0, 4));
  await look(what.replace(/\W+/g, "-")); return ok;
}
const open = async file => { const c = page.waitForEvent("filechooser"); await page.click("#open"); await (await c).setFiles(file); };

if (group === "short") {
  await give("nothing", ""); await give("spaces", " \n\t".repeat(400)); await give("299 letters", "ab ".repeat(99).trim()); await give("half spaces", "word" + " ".repeat(400));
  await give("300 letters", "the cat sat on a mat. ".repeat(14)); await give("one letter", "a".repeat(5000)); await give("a letter a line", "a\n".repeat(2500), "W".repeat(16));
  await home(); await page.fill("#text", "the cat sat on a mat. ".repeat(40)); await page.focus("#name"); for (let i = 0; i < 6; i++) await page.keyboard.press("Enter"); await page.waitForTimeout(3000);
  console.log("- Enter six times: step", await page.evaluate(() => little.step), await page.evaluate(() => little.state), errors);
}
if (group === "scripts") {
  const many = (from, to, n) => { let s = ""; let x = 7; for (let i = 0; i < n; i++) { x = x * 48271 % 2147483647; s += String.fromCodePoint(from + x % (to - from)); if (i % 17 === 16) s += "。"; if (i % 90 === 89) s += "\n"; } return s; };
  await give("emoji", "😀🎉👩‍👩‍👧 🌙 ".repeat(400), "🌙🌙"); await give("Chinese", "天下皆知美之為美，斯惡已。皆知善之為善，斯不善已。故有無相生，難易相成，長短相較，高下相傾，音聲相和，前後相隨。\n".repeat(60) + many(0x4e00, 0x9000, 9000), "月兒");
  await give("Arabic", "كان يا ما كان في قديم الزمان، كانت هناك فتاة صغيرة تحب القمر كثيرا.\n".repeat(80), "قمر"); await give("Vietnamese", "Ngày xửa ngày xưa, có một cô bé rất yêu mặt trăng và những lá thư cũ.\n".repeat(60), "Trăng");
  await give("broken letters", ("\ud800 \udc00 \u0000 \u202e hello there \ufeff").repeat(120)); await give("html", '<img src=x onerror=alert(1)> <b>hello</b> </textarea><script>alert(2)</script> '.repeat(60), "<b>Bo</b>");
  await give("long links", ("https://example.com/" + "x".repeat(900) + " and then ").repeat(9), "a/b\\c:d*?");
}
if (group === "big") {
  const book = await readFile("../dickinson.txt", "utf8"); await give("5 MB of a book", book.repeat(Math.ceil(5e6 / book.length)), "", 90000);
  let x = 7, one = ""; const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; for (let i = 0; i < 2e6; i++) { x = x * 48271 % 2147483647; one += abc[x % 64]; } await give("2 MB without a space", one, "", 90000);
}
if (group === "files") {
  for (const f of ["letter.docx", "wide.txt", "old.txt", "paper.pdf", "note.rtf", "photo.txt", "export.zip", "conversations.json", "chat.html", "empty.txt", "other.zip"]) { await home(); await page.evaluate(() => { document.getElementById("text").value = ""; }); const c = page.waitForEvent("filechooser"); await page.click("#open"); await (await c).setFiles("odd/" + f); await page.waitForTimeout(700); console.log(`- ${f}: ${await page.textContent("#much")} | ${JSON.stringify((await page.inputValue("#text")).slice(0, 150))}`); }
}
if (group === "pictures") {
  if (!await give("short one", (await readFile("../texts/creature.txt", "utf8")).slice(0, 20000), "Adam")) process.exit(1);
  await page.evaluate(async () => {
    const say = { push: s => console.log("- " + s) }, same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]), bytes = await pack(one), room = Picture.room(1200, 1200), blob = await Picture.write(document.getElementById("card"), bytes), mine = one;
    say.push(`${bytes.length} of ${room} bytes, a file of ${blob.size}`);
    const again = async (q, w = 1200, h = 1200, x = 0, y = 0, kind = "image/jpeg") => { const p = await createImageBitmap(blob), c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(p, x, y, x ? 1200 : w, x ? 1200 : h); return new Promise(r => c.toBlob(r, kind, q)); };
    const back = async (name, b) => { try { const r = await Picture.read(b); if (!r) return say.push(`${name}: nobody in there`); const o = r.intact ? await unpack(r.bytes) : null; say.push(`${name}: intact ${r.intact}, ${o ? "same numbers " + same(o.weights, mine.weights) + ", same words " + same(o.words, mine.words) : "not opened"}`); } catch (e) { say.push(`${name}: ${e}`); } };
    await back("itself", blob); await back("compressed again at 85", await again(.85)); await back("compressed twice", await again(.85)); await back("at 75", await again(.75)); await back("as PNG", await again(1, 1200, 1200, 0, 0, "image/png")); await back("half the size", await again(.9, 600, 600)); await back("cut off", await again(.9, 1200, 1200, 40, 0));
    const f = new Uint8Array(await blob.arrayBuffer()); await back("half a file", new Blob([f.slice(0, f.length >> 1)])); const g = f.slice(); for (let i = 20000; i < 20400; i++) g[i] ^= 255; await back("a damaged spot", new Blob([g])); await back("no picture at all", new Blob(["hello"], { type: "image/jpeg" })); await back("nothing", new Blob([], { type: "image/jpeg" }));
    // pictures somebody made on purpose
    const deflate = async t => new Uint8Array(await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
    const forge = async (head, words = null, tail = 130000) => { const h = await deflate(typeof head === "string" ? head : JSON.stringify(head)), w = words ?? await packWords(["a"]), o = new Uint8Array(Math.min(room, 12 + h.length + w.length + tail)), v = new DataView(o.buffer); o.set([76, 84, 76, 49]); v.setUint32(4, h.length); v.setUint32(8, w.length); o.set(h, 12); o.set(w, 12 + h.length); return o; };
    const { weights, words, ...good } = mine, t = async (name, bytes) => { const t0 = performance.now(); let what; try { const o = await Promise.race([unpack(bytes), new Promise(r => setTimeout(() => r("TOO SLOW"), 8000))]); what = o === null ? "refused" : o === "TOO SLOW" ? o : "OPENED"; } catch (e) { what = "refused (" + String(e).slice(0, 50) + ")"; } say.push(`forged, ${name}: ${what}, ${Math.round(performance.now() - t0)} ms`); };
    await t("nothing changed", await forge(good)); await t("a billion pieces", await forge({ ...good, size: { ...good.size, V: 1e9 } })); await t("a billion layers", await forge({ ...good, size: { ...good.size, L: 1e9 } })); await t("no heads", await forge({ ...good, size: { ...good.size, H: 0 } })); await t("minus", await forge({ ...good, size: { ...good.size, D: -80 } })); await t("too wide for its bytes", await forge({ ...good, size: { ...good.size, D: 256 } }));
    await t("no marks", await forge({ ...good, marks: [] })); await t("marks from nowhere", await forge({ ...good, marks: [{ seconds: 1, text: "x", height: 1e9 }] })); await t("a name of a megabyte", await forge({ ...good, name: "x".repeat(1e6) })); await t("a head of 60 MB", await forge('{"a":"' + "x".repeat(6e7) + '"}')); await t("words of 60 MB", await forge(good, await deflate("\x01" + "x".repeat(6e7)))); await t("no JSON", await forge("hello")); await t("null", await forge("null")); await t("pieces that aren't text", await forge({ ...good, pieces: good.pieces.map(() => 5) })); await t("bigger than the file", (() => { const o = new Uint8Array(100); o.set([76, 84, 76, 49, 255, 255, 255, 255, 255, 255, 255, 255]); return o; })());
    const evil = await forge({ ...good, name: "<img src=x>", from: "<b>bold</b>", marks: good.marks.map(m => ({ ...m, text: "<i>" + "W".repeat(150) })) }); window.EVIL = await Picture.write(document.getElementById("card"), evil);
    window.MINE = blob;
  });
  const put = async (what, name) => { await page.evaluate(([w]) => { const d = new DataTransfer(); d.items.add(new File([window[w]], w + ".jpg", { type: "image/jpeg" })); document.dispatchEvent(new DragEvent("drop", { dataTransfer: d, bubbles: true, cancelable: true })); }, [what]); await page.waitForTimeout(2500); console.log(`- dropped ${what}:`, await page.evaluate(() => [little.state, little.name, document.getElementById("says").textContent, document.getElementById("much").textContent].join(" | "))); await look(name); };
  await put("MINE", "dropped"); await put("EVIL", "evil"); console.log("errors", errors);
}
if (group === "link") {                          // /little/#<the picture's name on X>
  if (!await give("short one", (await readFile("../texts/rab.txt", "utf8")).slice(0, 20000), "Rab")) process.exit(1);
  const got = page.waitForEvent("download"); await page.click("#save"); await (await got).saveAs("seen/link.jpg"); const jpg = await readFile("seen/link.jpg"), asked = [];
  await context.route("https://pbs.twimg.com/**", r => { asked.push(r.request().url()); return r.request().url().includes("HaeTESTxIAAabc_") ? r.fulfill({ body: jpg, contentType: "image/jpeg", headers: { "access-control-allow-origin": "*" } }) : r.fulfill({ status: 404, body: "" }); });
  for (const h of ["HaeTESTxIAAabc_", "HaeNOTHERExxxx", "short", "<script>", "a".repeat(300)]) { await page.goto("about:blank"); errors.length = asked.length = 0; const t0 = Date.now(); await page.goto("http://localhost:8080/little/#" + h); await page.waitForFunction(() => little.state === "grown" && little.card, null, { timeout: 6000 }).catch(() => {}); console.log(`- #${h.slice(0, 20)}: ${Date.now() - t0} ms |`, await page.evaluate(() => [little.state, little.name, document.getElementById("says").textContent, document.getElementById("much").textContent].join(" | ")), asked, errors.slice(0, 3)); if (h.startsWith("HaeT")) await look("woken"); }
  await page.evaluate(() => { location.hash = "#HaeTESTxIAAabc_"; }); await page.waitForTimeout(3000); console.log("- the address changed on the open page:", await page.evaluate(() => little.state + " " + little.name));
}
if (group === "keep") {                          // saving and sending on a phone, also where files can't be saved
  await context.addInitScript(() => { navigator.canShare = d => !!d.files; navigator.share = async d => { window.SENT = d.files[0]; }; });
  if (!await give("short one", (await readFile("../texts/rab.txt", "utf8")).slice(0, 20000), "Rab")) process.exit(1);
  console.log("- before saving: the copy is", await page.isVisible("#kept") ? "there" : "hidden", "| the send button is", await page.isVisible("#send") ? "there" : "hidden");
  const got = page.waitForEvent("download"); await page.click("#save"); console.log("- saved as", (await got).suggestedFilename()); await page.waitForTimeout(500);
  await page.click("#send"); await page.waitForFunction(() => window.SENT, null, { timeout: 9000 }).catch(() => {});
  console.log("- after:", await page.evaluate(async () => { const same = async f => { const r = await Picture.read(f), o = r && r.intact && await unpack(r.bytes); return o ? o.name + ", same numbers " + o.weights.every((x, i) => x === one.weights[i]) : "nobody"; }, i = document.querySelector("#kept img"); return JSON.stringify({ copyVisible: !i.parentElement.hidden, copyWide: i.naturalWidth, copy: await same(await (await new Promise(r => { const x = new XMLHttpRequest(); x.open("GET", i.src); x.responseType = "blob"; x.onload = () => r(x.response); x.onerror = () => r(new Blob([])); x.send(); }))), sent: SENT ? SENT.name + " " + SENT.type + " " + SENT.size + ": " + await same(SENT) : "nothing", tooWide: document.documentElement.scrollWidth - innerWidth }); }), errors); await look("kept");
}
if (group === "live") {                          // the published page, with a picture that is on X:  node odd.mjs live 60 HafIaCUWMAA0ZOY
  const t0 = Date.now(); await page.goto("https://channelminusone.github.io/little/#" + (process.argv[4] || "HafIaCUWMAA0ZOY")); await page.waitForFunction(() => little.state === "grown" && little.card, null, { timeout: 20000 }).catch(() => {}); console.log(`- live: ${Date.now() - t0} ms |`, await page.evaluate(() => [little.state, little.name, document.getElementById("says").textContent, document.getElementById("much").textContent].join(" | ")), errors.slice(0, 3)); await page.waitForTimeout(1500); await look("live");
  for (const q of ["Who are you?", "I love you.", "What do you see?", "Are you alone?"]) { const n = await page.evaluate(() => little.said.length); await page.fill("#line", q); await page.press("#line", "Enter"); await page.waitForFunction(k => little.said.length > k, n, { timeout: 9000 }).catch(() => {}); console.log("- " + q, "->", JSON.stringify(await page.evaluate(() => little.said.at(-1)))); }
}
if (group === "phone") {
  await home(); await look("start"); const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth); console.log("- start,", await wide(), "px too wide"); await page.click("#samples button:has-text('Emily')"); await page.waitForTimeout(400); await page.fill("#name", "Wilhelmina Maxim"); await look("picked", false); await page.click("#raise");
  await page.waitForTimeout(6000); await look("6s", false); await page.waitForTimeout(20000); await look("26s", false); console.log("- growing,", await wide(), "px too wide", await page.evaluate(() => ({ step: little.step, steps: little.steps, freeze: Math.round(FREEZE), draw: Math.round(DRAWN.ms / DRAWN.n), n: DRAWN.n })));
  await page.waitForFunction(() => little.state === "grown" && little.card, null, { timeout: 400000 }); await page.waitForTimeout(1200); await look("grown"); await page.fill("#line", "Do you like the sea? I think about it all day long, and at night, too."); await page.click("#talk button"); await page.waitForTimeout(1500); await look("answer", false); console.log("- grown,", await wide(), "px too wide |", await page.evaluate(() => little.seconds + " s | " + little.said.at(-1)), errors);
}
if (group === "speed") {
  for (const mode of ["as it is", "without drawing"]) {
    await home(); await page.click("#samples button:has-text('Creature')"); await page.waitForTimeout(400); if (mode !== "as it is") await page.evaluate(() => { const d = Frame.draw; Frame.draw = (...a) => little.state === "grown" ? d(...a) : undefined; });
    await page.evaluate(() => { FREEZE = 0; }); const t0 = Date.now(); await page.click("#raise"); await page.waitForFunction(() => little.said.length, null, { timeout: 60000 }); const first = Date.now() - t0; await page.waitForFunction(() => little.step >= 30); const [s0, t1] = [await page.evaluate(() => little.step), Date.now()]; await page.waitForTimeout(20000);
    console.log(`- ${mode}: first words ${first} ms |`, await page.evaluate(([s0]) => JSON.stringify({ perStep: Math.round(20000 / (little.step - s0)), steps: little.steps, freeze: Math.round(FREEZE), drawn: DRAWN.n, msADrawing: Math.round(DRAWN.ms / DRAWN.n), heap: Math.round(performance.memory.usedJSHeapSize / 1e6) + " MB", cores: navigator.hardwareConcurrency, crew: CREW }), [s0]));
  }
}
console.log("requests to other places:", outside.length, outside.slice(0, 3)); await browser.close(); process.exit(0);
