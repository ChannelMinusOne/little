// Turns one of them into bytes that fit into a picture, and back.
const BITS = 5, HALF = 2 ** (BITS - 1) - .5;

function* rows({ V, D, L, T }) {                 // where every row of every matrix starts, and how long it is
  let at = 0;
  for (let i = 0; i < V + T; i++, at += D) yield [at, D];
  for (let l = 0; l < L; l++) for (const [many, long] of [[D, 3 * D], [D, D], [D, 4 * D], [4 * D, D]]) for (let i = 0; i < many; i++, at += long) yield [at, long];
}
const stepOf = code => 2 ** (code / 12 - 16);

function squeeze(w, size) {                      // 5 bits for a number, one step size for a row
  const steps = [], codes = new Uint8Array(Math.ceil(w.length * BITS / 8));
  let bit = 0;
  for (const [at, long] of rows(size)) {
    let top = 1e-9;
    for (let i = at; i < at + long; i++) top = Math.max(top, Math.abs(w[i]));
    let best = Infinity, code = 0;
    for (const part of [1, .92, .84, .76, .68, .6, .52]) {
      const c = Math.max(0, Math.min(255, Math.round((Math.log2(top * part / HALF) + 16) * 12))), s = stepOf(c);
      let off = 0;
      for (let i = at; i < at + long; i++) { const d = w[i] - s * (Math.max(-HALF, Math.min(HALF, Math.round(w[i] / s - .5) + .5))); off += d * d; }
      if (off < best) { best = off; code = c; }
    }
    steps.push(code);
    const s = stepOf(code);
    for (let i = at; i < at + long; i++, bit += BITS) {
      const v = Math.max(-HALF, Math.min(HALF, Math.round(w[i] / s - .5) + .5)) + HALF << 16 - BITS - (bit & 7);
      codes[bit >> 3] |= v >> 8; codes[(bit >> 3) + 1] |= v & 255;
    }
  }
  return [Uint8Array.from(steps), codes];
}

function spread(steps, codes, size, N) {
  const w = new Float32Array(N);
  let bit = 0, r = 0;
  for (const [at, long] of rows(size)) {
    const s = stepOf(steps[r++]);
    for (let i = at; i < at + long; i++, bit += BITS) {
      const v = codes[bit >> 3] << 8 | codes[(bit >> 3) + 1];
      w[i] = ((v >> 16 - BITS - (bit & 7) & 2 ** BITS - 1) - HALF) * s;
    }
  }
  return w;
}

async function through(bytes, stream, most = Infinity) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader(), parts = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    if ((n += value.length) > most) { reader.cancel().catch(() => {}); throw Error("too much"); }
    parts.push(value);
  }
  const all = new Uint8Array(n); let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}

async function pack(one) {                       // {weights, size, ...anything that fits in JSON}
  const { weights, words, ...rest } = one, head = await through(new TextEncoder().encode(JSON.stringify(rest)), new CompressionStream("deflate-raw"));
  const parts = [head, await packWords(words), ...squeeze(weights, one.size)], out = new Uint8Array(12 + parts.reduce((n, p) => n + p.length, 0)), view = new DataView(out.buffer);
  out.set([76, 84, 76, 49]); view.setUint32(4, parts[0].length); view.setUint32(8, parts[1].length);
  let at = 12; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// Pictures come from strangers, so nothing in one is believed before it has been looked at.
function honest(one, left) {                     // left: how many bytes there are for its weights
  const whole = (x, low, high) => Number.isInteger(x) && x >= low && x <= high, line = (x, most) => typeof x === "string" && x.length <= most, s = one?.size;
  if (!s || !whole(s.V, 2, 4096) || !whole(s.D, 8, 256) || !whole(s.L, 1, 6) || !whole(s.H, 1, 16) || s.D % s.H || !whole(s.T, 8, 256)) return false;
  let many = 0, N = 0;
  for (const [at, l] of rows(s)) { many++; N = at + l; }
  return left >= many + Math.ceil(N * BITS / 8)
    && Array.isArray(one.pieces) && one.pieces.length === s.V && one.pieces.every(p => p && line(p, 20000)) && one.pieces.includes("\n")
    && line(one.name, 40) && one.name !== "" && line(one.from ?? "", 200) && whole(one.letters, 0, 1e10) && Number.isFinite(one.seconds) && one.seconds >= 0 && one.seconds < 1e7
    && Array.isArray(one.marks) && one.marks.length > 0 && one.marks.length <= 12 && one.marks.every(m => m && Number.isFinite(m.seconds) && m.seconds >= 0 && m.seconds < 1e7 && line(m.text, 200) && m.height >= 0 && m.height <= 1);
}

async function unpack(bytes) {
  if (bytes.length < 12 || String.fromCharCode(...bytes.subarray(0, 4)) !== "LTL1") return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset), a = 12 + view.getUint32(4), b = a + view.getUint32(8);
  if (b > bytes.length) return null;
  const one = JSON.parse(new TextDecoder().decode(await through(bytes.subarray(12, a), new DecompressionStream("deflate-raw"), 4e6)));
  if (!honest(one, bytes.length - b)) return null;
  await through(bytes.subarray(a, b), new DecompressionStream("deflate-raw"), 4e6);   // throws if there is too much in there
  one.words = await unpackWords(bytes.subarray(a, b));
  if (one.words.length > 20000 || one.words.some(w => w.length > 40)) return null;
  let many = 0, N = 0;
  for (const [at, l] of rows(one.size)) { many++; N = at + l; }
  one.weights = spread(bytes.subarray(b, b + many), bytes.subarray(b + many), one.size, N);
  return one;
}
