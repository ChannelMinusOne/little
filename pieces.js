// Cuts a text into pieces: its letters, and the groups of letters that come up most often.
const WORDS = /\n| ?[^\s]+|[^\S\n]/gu;

function learnPieces(text, most) {
  const seen = new Map();
  for (const c of text) seen.set(c, (seen.get(c) || 0) + 1);
  // a text in Chinese or Japanese can have thousands of letters; it gets the most common ones
  const letters = [...seen].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, Math.ceil(most * .8)).map(a => a[0]);
  if (!letters.includes("\n")) letters[letters.length - (letters.length === Math.ceil(most * .8))] = "\n";
  const pieces = [...letters].sort(), number = new Map(pieces.map((p, i) => [p, i]));

  const words = new Map();
  for (const w of text.match(WORDS) || []) words.set(w, (words.get(w) || 0) + 1);
  const cut = [], many = [], count = new Map(), where = new Map();
  const add = (i, by) => {
    const c = cut[i];
    for (let j = 0; j + 1 < c.length; j++) {
      const pair = c[j] * 65536 + c[j + 1];
      count.set(pair, (count.get(pair) || 0) + by * many[i]);
      if (by > 0) { let s = where.get(pair); if (!s) where.set(pair, s = new Set()); s.add(i); }
    }
  };
  for (const [w, k] of words) {
    const c = [];
    for (const l of w) if (number.has(l)) c.push(number.get(l));
    if (c.length > 1) { cut.push(c); many.push(k); add(cut.length - 1, 1); }
  }
  while (pieces.length < most) {
    let best = 2, pair = -1;
    for (const [p, k] of count) if (k > best || k === best && p < pair) { best = k; pair = p; }
    if (pair < 0) break;
    const a = Math.floor(pair / 65536), b = pair % 65536, joined = pieces[a] + pieces[b];
    if (!number.has(joined)) { number.set(joined, pieces.length); pieces.push(joined); }
    const to = number.get(joined);
    for (const i of where.get(pair)) {
      add(i, -1);
      const c = cut[i], d = [];
      for (let j = 0; j < c.length; j++) if (c[j] === a && c[j + 1] === b) { d.push(to); j++; } else d.push(c[j]);
      cut[i] = d; add(i, 1);
    }
    count.delete(pair); where.delete(pair);
  }
  return pieces;
}

// Always the longest piece that fits. Letters it doesn't know are left out.
function cutter(pieces) {
  const number = new Map(pieces.map((p, i) => [p, i])), longest = Math.max(...pieces.map(p => p.length)), known = new Map();
  const word = w => {
    let out = known.get(w);
    if (!out) {
      out = [];
      for (let i = 0; i < w.length;) {
        let n = Math.min(longest, w.length - i);
        while (n && !number.has(w.slice(i, i + n))) n--;
        if (n) out.push(number.get(w.slice(i, i + n)));
        i += n || (w.codePointAt(i) > 65535 ? 2 : 1);
      }
      if (known.size < 200000) known.set(w, out);
    }
    return out;
  };
  return text => { const all = []; for (const w of text.match(WORDS) || []) for (const p of word(w)) all.push(p); return all; };
}
