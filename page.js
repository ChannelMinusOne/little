const $ = id => document.getElementById(id);
const PIECES = 512, D = 80, L = 2, H = 4, T = 64, BATCH = 24, RATE = .007, TURN = .07;   // measure/ shows how we got to these
const CORES = navigator.hardwareConcurrency || 4;
const CREW = [8, 6, 4, 3, 2, 1].find(n => n <= Math.max(1, CORES - 1));
const PLACES = [.004, .03, .08, .17, .34, .6, 1];              // when a mark goes on the door frame
window.little = { state: "empty", step: 0, steps: 0, seconds: 0, name: "", said: [] };
// Everything it needs is loaded right away. After that the page works without the internet.
const wasm = fetch("little.wasm").then(r => r.arrayBuffer()); wasm.catch(() => {});
const team = () => Array.from({ length: CREW }, () => new Worker("learn.js"));
let one = null, crew = team(), voice = new Worker("learn.js"), asked = 0, look = looks("?"), fur = null, grown = 0, mouth = 0, shut = false, picking = "text";

// ---- what it reads

const HERE = $("much").textContent;
const nice = n => n.toLocaleString("en-US");
function much() {
  const n = $("text").value.trim().length;
  $("much").textContent = !n ? HERE
    : n < 300 ? `${nice(n)} letters. That's too little to learn from.`
    : n < 4000 ? `${nice(n)} letters. That's very little, so it will mostly repeat it.`
    : n < 20000 ? `${nice(n)} letters. Enough to pick up the words.` : `${nice(n)} letters. Plenty.`;
}
$("text").oninput = () => { const x = $("text").value.length < 400 && onX($("text").value); if (x) { $("text").value = ""; fromX(x); } else much(); };
function pick(what) { picking = what; $("file").accept = what === "picture" ? "image/jpeg,image/*" : ".txt,.md,.json,.zip,.docx,.html,text/plain"; $("file").value = ""; $("file").click(); }
$("open").onclick = () => pick("text");
$("openpicture").onclick = () => pick("picture");
$("file").onchange = () => take([...$("file").files]);
document.ondragover = e => e.preventDefault();
document.ondrop = e => {
  e.preventDefault();
  const x = onX(e.dataTransfer.getData("text/uri-list") + " " + e.dataTransfer.getData("text/html")), files = [...e.dataTransfer.files];
  if (x) fromX(x); else if (files.length) take(files); else sorry("Save the picture first, then open the file here.");
};
// X shows small copies with nobody in them. When a picture is dragged over from there, this fetches the big one.
const onX = text => text.match(/https:\/\/pbs\.twimg\.com\/media\/([\w-]+)/)?.[1];
async function fromX(id) {
  if (little.state === "growing") return;
  try { const r = await fetch(`https://pbs.twimg.com/media/${id}?format=jpg&name=orig`); if (!r.ok) throw 0; meet(await r.blob()); }
  catch { sorry("X didn't hand over the picture. Save it first, then open the file here."); }
}

async function take(files) {
  const picture = files.find(f => f.type.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(f.name));
  if (picture) return meet(picture);
  try {
    let text = "", messages = 0, chosen = "";
    for (const f of files) {
      $("much").textContent = `Opening ${f.name} …`;
      const r = await readExport(f, share => { $("much").textContent = `Opening ${f.name} … ${Math.round(share * 100)}%`; });
      text += (text ? "\n\n" : "") + r.text; messages += r.messages; chosen = r.chosen;
    }
    $("text").value = text; much();
    if (chosen === "gpt-4o") $("from").value = "what GPT-4o told me";
    if (chosen === "gpt-4o") $("much").textContent = `${nice(messages)} messages by GPT-4o, ${nice(text.length)} letters.`;
    if (chosen === "all") $("much").textContent = `No GPT-4o in there, so we took all ${nice(messages)} answers: ${nice(text.length)} letters.`;
  } catch (e) { $("much").textContent = e.message; }
}

fetch("texts/texts.json").then(r => r.json()).then(list => {
  for (const s of list) {
    const b = document.createElement("button"); b.type = "button"; b.className = "chip"; b.textContent = s.name; b.title = s.about;
    b.onclick = async () => { $("text").value = await (await fetch("texts/" + s.file)).text(); $("from").value = s.about.replace(/^raised on /, ""); if (!$("name").value) $("name").value = s.name; much(); $("much").textContent = `${s.source}. ${nice($("text").value.length)} letters.`; };
    $("samples").append(b);
  }
}).catch(() => { $("samples").hidden = true; });

// ---- its face

let shown = { name: "", raisedOn: "", marks: [], done: false };
const pen = Frame.ready("");
let slow = 0;                                   // how long one drawing takes here, in milliseconds
function face() {                               // the same drawing while it grows and as the picture you keep
  if (!fur) return;
  const t = performance.now();
  Frame.draw($("card"), { ...shown, hairs: fur, look, grown, mouth, blink: shut });
  slow = slow ? .7 * slow + .3 * (performance.now() - t) : performance.now() - t;
}
setInterval(() => { if (fur && little.state === "grown" && !mouth && !document.hidden) { shut = true; face(); setTimeout(() => { shut = false; face(); }, 150); } }, 5200);
let closing;
function says(text, moves = 5) {
  $("says").textContent = text; clearTimeout(closing);
  if (slow > 90) moves = 0;                     // drawing keeps it from learning
  let k = 0; const move = () => { mouth = ++k > moves ? 0 : k % 2 ? .9 : .25; face(); if (mouth) closing = setTimeout(move, 170); }; move();
}
const firstLine = (text, most) => {
  let l = text.trim().split("\n").find(x => x.trim()) || "…"; l = l.trim();
  return l.length <= most ? l : l.slice(0, most - 1).replace(/\s+\S*$/, "") + " …";
};
const age = s => s < 60 ? `${Math.round(s)} second${Math.round(s) === 1 ? "" : "s"}` : `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")} minutes`;

// ---- growing up

let awake = null;
const OLD = "This browser can't raise one. Try it on another device, or in a newer browser.";
function sorry(why) {                            // nothing half-grown stays on the page
  crew.forEach(w => w.terminate()); voice.terminate(); crew = team(); voice = new Worker("learn.js"); little.state = "empty";
  $("life").hidden = true; $("give").hidden = false; $("much").textContent = why; $("much").scrollIntoView({ block: "center" });
}

async function raise(text, name, from) {
  if (little.state === "growing") return;
  text = text.replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim() + "\n";
  if (text.length < 300) { much(); if (text.length < 2) $("much").textContent = "Give it something to read first."; $("text").focus(); return; }
  look = looks(name); fur = null; grown = 0; little.state = "growing"; little.name = name; little.said = [];
  $("give").hidden = true; $("life").hidden = false; $("growing").hidden = false; $("grown").hidden = true; $("enough").hidden = true;
  shown = { name, raisedOn: from, marks: [], done: false }; $("says").textContent = ""; $("bar").style.width = "0"; $("age").textContent = `${name} opens its eyes …`; scrollTo(0, 0);
  try { awake = await navigator.wakeLock?.request("screen"); } catch {}
  await pen;
  crew.forEach(w => w.onerror = () => sorry(OLD));
  const hear = (w, kind) => new Promise(r => { const f = e => { if (e.data.kind === kind) { w.removeEventListener("message", f); r(e.data); } }; w.addEventListener("message", f); });
  const code = await wasm.catch(() => null);
  if (!code) return sorry("Something didn't load. Reload the page and try again.");
  const cutting = hear(crew[0], "pieces"); crew[0].postMessage({ kind: "pieces", text, most: PIECES });
  const { pieces, told, words } = await cutting;
  const size = { V: pieces.length, D, L, H, T }, seed = Date.now() % 1e9 | 0;
  const ready = crew.map(w => hear(w, "ready"));
  crew.forEach((w, me) => w.postMessage({ kind: "start", wasm: code, size, pieces, told, words, share: Math.floor(BATCH / CREW) + (me < BATCH % CREW ? 1 : 0), batch: BATCH, seed, me }));
  await Promise.all(ready);

  const born = performance.now(), marks = []; let step = 0, steps = 0, first = 0, now = 0, parts = [], spoke = 0, place = 0, over = false, batch = BATCH;
  const share = me => Math.floor(batch / CREW) + (me < batch % CREW ? 1 : 0);
  const seconds = () => (performance.now() - born) / 1000;
  await new Promise(done => {
    crew.forEach((w, me) => w.onmessage = ({ data: m }) => {
      if (m.kind === "babble") return babble(m);
      if (m.kind !== "part") return;
      parts.push([me, m]);
      if (parts.length < CREW) return;
      const all = parts[0][1].g; let surprise = parts[0][1].surprise;
      for (let k = 1; k < CREW; k++) { const g = parts[k][1].g; surprise += parts[k][1].surprise; for (let i = 0; i < all.length; i++) all[i] += g[i]; }
      surprise /= CREW; now = step ? .95 * now + .05 * surprise : surprise; if (!step) first = surprise;
      const back = parts; parts = []; step++;
      if (step === 20) { let pace = seconds() / 20; if (pace > .4) { batch /= 2; pace /= 2; } steps = Math.round(Math.max(400, Math.min(180 / pace, 400 + text.length / 110, 3000))); }   // more to read, more time; a slow device reads half as much at once
      const part = steps ? step / steps : step / 1200, t = seconds();
      const slope = Math.min(1, step / 40) * (.05 + .95 * .5 * (1 + Math.cos(Math.PI * Math.min(1, part))));
      const last = steps > 0 && step >= steps, mark = part >= PLACES[place];
      const say = last || mark || t - spoke > 2.6;
      if (mark) while (part >= PLACES[place]) place++;
      if (say) spoke = t;
      // the first one's buffer holds the sum, so it goes back last
      for (const [k, p] of back.reverse()) { if (p.g !== all) p.g.set(all); crew[k].postMessage({ kind: "sum", g: p.g, step, rate: RATE * slope, turn: TURN * slope, say: say && k === 0, mark, free: part < .5, more: !last, batch, share: share(k) }, [p.g.buffer]); }
      Object.assign(little, { step, steps, seconds: t }); if (step === 150) $("enough").hidden = false;
      if (step % 5 === 0 || last) { grown = Math.min(1, part * 1.4); $("bar").style.width = part * 100 + "%"; const left = steps ? t / step * (steps - step) : 0; $("age").textContent = `${age(t)} old` + (left > 45 ? `, about ${Math.round(left / 60) || 1} minute${left > 90 ? "s" : ""} to go` : left > 0 ? ", nearly there" : ""); }
      if (last && !over) { over = true; done(); }
    });
    function babble(m) {
      fur = hairs(m.w); little.said.push(m.text);
      const tall = a => Math.max(.02, Math.min(.96, (first - a.surprise) / (first - Math.min(now, .5))));   // nobody knows yet how tall it gets
      const here = { seconds: Math.max(1, Math.round(seconds())), text: firstLine(m.text, m.mark ? 18 : 40), surprise: now };
      if (m.mark) marks.push(here);
      shown.marks = [...marks, ...m.mark ? [] : [here]].map(a => ({ seconds: a.seconds, text: a.text, height: tall(a) }));
      says(firstLine(m.text, 80), 1);
    }
    $("enough").onclick = () => { steps = step + 1; $("enough").hidden = true; };
    crew.forEach(w => w.postMessage({ kind: "go" }));
  });
  const w = await new Promise(r => { const c = crew[0], old = c.onmessage; c.onmessage = e => { old(e); if (e.data.kind === "weights") r(e.data.w); }; c.postMessage({ kind: "keep" }); });
  crew.forEach(c => c.onmessage = null);
  for (const m of marks) { m.height = Math.max(0, Math.min(1, (first - m.surprise) / (first - now || 1))); delete m.surprise; }
  one = { name, from, size, pieces, words, letters: text.length, seconds: Math.round(seconds()), steps, born: new Date().toISOString().slice(0, 10), marks, weights: w };
  one = await unpack(await pack(one));           // from here on it's exactly the one in the picture
  await settle(true);
}

$("raise").onclick = () => {
  const own = $("from").value.trim().replace(/^raised on /i, ""), letters = nice($("text").value.trim().length);
  raise($("text").value, $("name").value.trim() || ["Pip", "Moth", "Juno", "Biscuit", "Olive", "Tuesday"][Date.now() % 6], "raised on " + (own || letters + " letters"));
};
$("name").onkeydown = e => { if (e.key === "Enter") $("raise").click(); };

// ---- talking

async function settle(own) {
  $("give").hidden = true; $("life").hidden = false; $("growing").hidden = true; $("grown").hidden = false; $("kept").hidden = true;
  look = looks(one.name); fur = hairs(one.weights); grown = 1; little.state = "grown"; little.name = one.name;
  shown = { name: one.name, raisedOn: one.from, marks: one.marks, done: true }; await pen; face();
  const code = await wasm;
  voice.onerror = () => sorry(OLD);
  await new Promise(r => { voice.onmessage = r; voice.postMessage({ kind: "load", wasm: code, size: one.size, pieces: one.pieces, words: one.words, w: one.weights }); });
  try { await awake?.release(); } catch {}
  $("about").textContent = `${one.name} read ${nice(one.letters)} letters in ${age(one.seconds)}. It's made of ${nice(one.weights.length)} numbers.`;
  $("line").placeholder = `Say something to ${one.name}`; $("more").textContent = `Let ${one.name} talk`;
  const first = await reply("");
  if (own) write(first);
  little.card = true;
}
function ask(text) { return new Promise(r => { const id = ++asked; voice.onmessage = ({ data: m }) => { if (m.id === id) r(m.text); }; voice.postMessage({ kind: "say", id, text, seed: Math.random() * 1e9 | 0 }); }); }
async function reply(text) { const a = await ask(text); little.said.push(a); says(a); return a; }
$("talk").onsubmit = async e => { e.preventDefault(); const t = $("line").value.trim(); $("line").value = ""; await reply(t); };
$("more").onclick = () => reply("");

// ---- keeping it

function write(text) { one.marks.at(-1).text = firstLine(text, 60); face(); }   // what stands next to its last mark
$("use").onclick = () => write($("says").textContent);
async function picture() {                       // the one on the screen, as a file
  clearTimeout(closing); mouth = 0; shut = false; face();
  return new File([await Picture.write($("card"), await pack(one))], (one.name.normalize("NFKD").replace(/[^\w-]+/g, "") || "little") + ".jpg", { type: "image/jpeg" });
}
const TOUCH = matchMedia("(pointer: coarse)").matches;
let kept = "";
$("save").onclick = async () => {
  $("save").disabled = true;
  try {
    const file = await picture(), a = document.createElement("a");
    URL.revokeObjectURL(kept); kept = URL.createObjectURL(file); a.href = kept; a.download = file.name; a.click();
    if (TOUCH) { $("kept").querySelector("img").src = kept; $("kept").hidden = false; }   // the browser inside an app often can't save files
  } finally { $("save").disabled = false; }
};
try { $("send").hidden = !(TOUCH && navigator.canShare?.({ files: [new File(["a"], "a.jpg", { type: "image/jpeg" })] })); } catch {}
$("send").onclick = async () => {
  $("send").disabled = true;
  try { await navigator.share({ files: [await picture()] }); } catch {} finally { $("send").disabled = false; }
};
$("again").onclick = () => { $("life").hidden = true; $("give").hidden = false; little.state = "empty"; scrollTo(0, 0); };

async function meet(file) {                      // somebody's picture
  $("much").textContent = "Opening the picture …";
  if (little.state === "growing") return;
  let found = null, hurt = false;
  try { const r = await Picture.read(file); hurt = r && !r.intact; found = r && r.intact && await unpack(r.bytes); } catch {}
  if (!found) {
    let wide = 0; try { wide = (await createImageBitmap(file)).width; } catch {}
    return sorry(hurt ? "That picture got damaged on the way. Ask for the original file."
      : wide && wide < 1200 ? "That's the small copy, there's nobody in it. Click on the picture first, then save the big one."
      : "There's nobody in that picture. A screenshot won't do, it has to be the picture itself.");
  }
  one = found; much(); await settle(false);
}

// /little/#<the picture's name on X> opens it right away.
const wake = () => { const x = /^#([\w-]{10,30})$/.exec(location.hash)?.[1]; if (x) fromX(x); };
onhashchange = wake; wake();
