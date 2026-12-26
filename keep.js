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

const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

async function pack(one) {                       // {weights, size, ...anything that fits in JSON}
  const { weights, words, ...rest } = one, head = await through(new TextEncoder().encode(JSON.stringify(rest)), new CompressionStream("deflate-raw"));
  const parts = [head, await packWords(words), ...squeeze(weights, one.size)], out = new Uint8Array(12 + parts.reduce((n, p) => n + p.length, 0)), view = new DataView(out.buffer);
  out.set([76, 84, 76, 49]); view.setUint32(4, parts[0].length); view.setUint32(8, parts[1].length);
  let at = 12; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

async function unpack(bytes) {
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== "LTL1") return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset), a = 12 + view.getUint32(4), b = a + view.getUint32(8);
  const one = JSON.parse(new TextDecoder().decode(await through(bytes.subarray(12, a), new DecompressionStream("deflate-raw"))));
  one.words = await unpackWords(bytes.subarray(a, b));
  let many = 0, N = 0;
  for (const [at, l] of rows(one.size)) { many++; N = at + l; }
  one.weights = spread(bytes.subarray(b, b + many), bytes.subarray(b + many), one.size, N);
  return one;
}
