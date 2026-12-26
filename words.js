// It can only say words it has read. The network puts words together from pieces, and a small one would make up many
// ("mubight", "sonty"). So while it speaks, every piece that doesn't lead to a word from its text is taken away.
// Words with anything but letters in them, and words that came only once, aren't kept: no addresses, numbers or passwords.
// Scripts that are written without spaces have no words to look up, their letters stay free.
const FREE = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}\\p{Script=Thai}\\p{Script=Lao}\\p{Script=Khmer}\\p{Script=Myanmar}";
const ONE = `(?![${FREE}])\\p{L}`, LETTERS = new RegExp(`(?:${ONE})(?:${ONE}|\\p{M})*(?:['’-](?:${ONE})(?:${ONE}|\\p{M})*)*`, "gu"), LETTER = new RegExp(ONE, "u"), MARK = /\p{M}/u;

function learnWords(text, most = 6000) {
  const seen = new Map(), any = new Map();      // `any`: the same word with small or capital letters
  for (const w of text.match(LETTERS) || []) if (w.length <= 24) { const l = w.toLowerCase(); seen.set(w, (seen.get(w) || 0) + 1); any.set(l, (any.get(l) || 0) + 1); }
  let words = [...seen].filter(a => any.get(a[0].toLowerCase()) > 1);
  if (words.length < 40) words = [...seen];     // a very short text: all it has
  return words.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, most).map(a => a[0]).sort();
}

// const listen = guard(words); then for every line of speech: const mouth = listen();
// mouth.may(piece): could this come next?  mouth.took(piece): it did.  mouth.open(): it is in the middle of a word.
function guard(words) {
  const whole = new Set([...words, "'", "-"]), start = new Set([""]);
  for (const w of words) for (let i = 1; i <= w.length; i++) start.add(w.slice(0, i));
  const after = (w, piece) => {                 // the word it is in after this piece, or null if that can't be
    for (const c of piece) {
      if (start.has(w + c)) { w += c; continue; }
      if (LETTER.test(c) || w && MARK.test(c) || w && !whole.has(w)) return null;
      // the word is over; right behind a closing quotation mark or a hyphen there can't be another one, but "--" is a dash
      w = !w || c === "-" && w === "-" ? "" : c === "'" || c === "’" ? "'" : c === "-" ? "-" : "";
    }
    return w;
  };
  return () => { let now = ""; return { may: piece => after(now, piece) !== null, took(piece) { now = after(now, piece) ?? ""; }, open: () => now !== "" && !whole.has(now) }; };
}

// The words for the picture: sorted, each one as "how many letters it shares with the last one" + the rest.
async function packWords(words) {
  let last = "", out = "";
  for (const w of [...words].sort()) { let k = 0; while (k < 30 && k < last.length && last[k] === w[k]) k++; if (k && (w.charCodeAt(k - 1) & 0xfc00) === 0xd800) k--; out += String.fromCharCode(1 + k) + w.slice(k); last = w; }
  return new Uint8Array(await new Response(new Blob([out]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
}
async function unpackWords(bytes) {
  const all = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text(), words = [];
  let last = "";
  for (const m of all.matchAll(/([\x01-\x1f])([^\x01-\x1f]*)/gs)) words.push(last = last.slice(0, m[1].charCodeAt(0) - 1) + m[2]);
  return words;
}
