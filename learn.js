// One worker. Several of them read different pages at the same time, add up what they learned, and stay the same network.
importScripts("pieces.js", "words.js");
let net, V, D, L, H, T, N, W, G, told, pieces, cut, dice, share, batch, listen = null, lately = [];
const view = (from, n) => new Float32Array(net.memory.buffer, from, n);

function random(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

async function wake(m, training) {
  ({ V, D, L, H, T } = m.size); pieces = m.pieces; cut = cutter(pieces);
  listen = m.words && m.words.length ? guard(m.words) : null;   // it only says words it has read
  net = (await WebAssembly.instantiate(m.wasm)).instance.exports;
  N = net.setup(V, D, L, H, T, training ? 1 : 0);
  W = net.weights(); G = training ? net.gradients() : 0;
}

function read() {                               // this worker's share of one batch, returns the average surprise
  const page = new Int32Array(net.memory.buffer, net.sheet(), T + 1);
  let all = 0;
  for (let b = 0; b < share; b++) {
    const n = Math.min(T, told.length - 1), from = Math.floor(dice() * (told.length - n));
    for (let i = 0; i <= n; i++) page[i] = told[from + i];
    all += net.read(n, 1 / (batch * n)) / n;
  }
  return all / share;
}

const BACK = 8;                                 // while it speaks it only remembers the last eight pieces. With more it would recite what it read
function speak(start, longest, heat, seed, until, free) {   // goes on after `start`; free: may babble
  const roll = random(seed), page = new Int32Array(net.memory.buffer, net.sheet(), T + 1), said = [...start];
  const order = Array.from({ length: V }, (_, i) => i), p = new Float64Array(V), mouth = !free && listen ? listen() : null;
  const times = new Map();                      // three pieces in the same order again: ten times less likely, every time
  let out = "", sure = 0, many = 0;
  for (let k = 0; k < longest || mouth && mouth.open() && k < longest + 12; k++) {
    const last = said.slice(-(free ? T : BACK)); page.set(last);
    const s = view(net.next(last.length), V);
    const two = said.length > 1 ? (said[said.length - 2] * V + said[said.length - 1]) * V : 0;
    let top = -Infinity, sum = 0;
    for (let i = 0; i < V; i++) if (s[i] > top) top = s[i];
    for (let i = 0; i < V; i++) sum += p[i] = mouth && !mouth.may(pieces[i]) ? 0 : Math.exp((s[i] - top) / heat) * (free ? 1 : .1 ** (times.get(two + i) || 0));
    if (!sum) break;
    order.sort((a, b) => p[b] - p[a]);
    let keep = 0, end = 0;
    while (end < V && keep < .95 * sum) keep += p[order[end++]];   // the unlikely rest is never said
    let r = roll() * keep, i = 0;
    while (i < end - 1 && (r -= p[order[i]]) > 0) i++;
    let all = 0; for (let j = 0; j < V; j++) all += Math.exp(s[j] - top);
    sure += s[order[i]] - top - Math.log(all); many++;            // how likely it finds what it just said
    times.set(two + order[i], (times.get(two + order[i]) || 0) + 1);
    said.push(order[i]); out += pieces[order[i]]; if (mouth) mouth.took(pieces[order[i]]);
    if (until && until(out)) break;
  }
  speak.sure = many ? sure / many : -99;
  return out;
}

// One sentence, or two lines if it writes in lines. Quotation marks that nobody closed are dropped.
const whole = out => { const t = out.trim(); return t.length > 16 && /[.!?…。！？]["”’')]*$/.test(t) || /\S\s*\n\s*\S.*\n/.test(t + (/\n\s*$/.test(out) ? "\n" : "")); };
function tidy(text) {
  text = text.trim(); const end = Math.max(...[...".!?…。！？\n"].map(c => text.lastIndexOf(c)));
  if (!/[.!?…。！？,;:—–"”’')-]$/.test(text) && end > text.length / 2) text = text.slice(0, end + 1).trim();
  for (const [a, b] of [['"', '"'], ["“", "”"], ["(", ")"], ["'", "'"]]) {
    const at = a === "'" ? [...text.matchAll(/(?<!\p{L})'|'(?!\p{L})/gu)].map(m => m.index) : [...text].flatMap((c, i) => c === a || c === b ? [i] : []);
    if (at.length % 2) text = [...text].filter((c, i) => !at.includes(i)).join("");
  }
  return text.trim();
}

const answers = {
  async pieces(m) {                             // the first worker cuts the text for all of them
    const letters = new Set(m.text).size;       // Japanese or Chinese needs many more of them
    const found = learnPieces(m.text, m.most || (letters > 300 ? Math.min(1500, Math.ceil(letters * 1.35)) : 512));
    const all = cutter(found)(m.text);
    postMessage({ kind: "pieces", pieces: found, told: Uint16Array.from(all), words: learnWords(m.text) });
  },
  async start(m) {
    await wake(m, true);
    told = m.told; share = m.share; batch = m.batch; dice = random(m.seed * 1000 + m.me);
    net.born(m.seed);
    postMessage({ kind: "ready", N });
  },
  go(m) {                                       // one step: read, hand in the gradients, wait for everybody's sum
    const surprise = read(), g = view(G, N).slice();
    postMessage({ kind: "part", surprise, g }, [g.buffer]);
  },
  sum(m) {
    view(G, N).set(m.g); batch = m.batch; share = m.share;
    net.step(m.rate, .05, 1 - .9 ** m.step, 1 - .99 ** m.step, m.turn);
    if (m.say) postMessage({ kind: "babble", step: m.step, mark: m.mark, text: speak(cut("\n"), 32, m.free ? .7 : .6, m.step, out => out.trim() && out.trimStart().includes("\n"), m.free), w: view(W, N).slice() });
    if (m.more) answers.go();
  },
  keep() { const w = view(W, N).slice(); postMessage({ kind: "weights", w }, [w.buffer]); },
  async load(m) { await wake(m, false); lately = []; view(W, N).set(m.w); postMessage({ kind: "loaded", N }); },
  say(m) {                                      // it thinks of eight things and says the one it finds likeliest
    const start = cut("\n" + (m.text ? m.text.trim() + "\n" : "")); let best = "", most = -Infinity;
    for (let k = 0; k < (m.tries || 8); k++) {
      const text = tidy(speak(start, 64, m.heat || .7, m.seed + k, whole));
      const heart = speak.sure > -.65;           // a line this easy is one it knows by heart, and it would rather say something of its own
      const sure = speak.sure - (heart ? .6 : 0) - (lately.includes(text.slice(0, 12)) ? 1 : 0);   // it doesn't like to begin the same way twice, either
      if (text.length > 1 && sure > most) { most = sure; best = text; }
    }
    lately = [best.slice(0, 12), ...lately].slice(0, 12);
    postMessage({ kind: "said", id: m.id, text: best });
  },
};
onmessage = e => answers[e.data.kind](e.data);
