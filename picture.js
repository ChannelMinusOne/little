// Hides bytes in the grain of a JPEG so that they are still there after X has compressed it again.
// X stores pictures with the standard quality-85 tables, 4:2:0. We write with the same tables and put
// the bytes into middle frequencies, as the value of a coefficient modulo 2, 4 or 8.
// Picture.write(canvas, bytes) -> Promise<Blob>      Picture.read(blob) -> Promise<{bytes, intact} | null>
const Picture = (() => {
  const ZIGZAG = [0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,7,14,21,28,35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63];
  const quality85 = t => t.map(v => Math.max(1, Math.floor((v * 30 + 50) / 100)));
  const LUMA = quality85([16,11,10,16,24,40,51,61,12,12,14,19,26,58,60,55,14,13,16,24,40,57,69,56,14,17,22,29,51,87,80,62,18,22,37,56,68,109,103,77,24,35,55,64,81,104,113,92,49,64,78,87,103,121,120,101,72,92,95,98,112,100,103,99]);
  const CHROMA = quality85([17,18,24,47,99,99,99,99,18,21,26,66,99,99,99,99,24,26,56,99,99,99,99,99,47,66,99,99,99,99,99,99].concat(Array(32).fill(99)));
  // vertical frequency * 8 + horizontal frequency
  const PLACES = [[0,3],[2,2],[3,1],[4,0],[1,3],[0,4],[2,3],[3,2],[4,1],[5,0],[1,4],[3,3],[4,2],[5,1],[0,5],[2,4],[0,6],[3,4],[6,0],[1,5],[1,7],[2,5],[2,7],[4,3],[5,2],[0,7],[1,6],[3,7],[5,3],[6,1]].map(([r, c]) => r * 8 + c);
  // bits per place, from the quietest grain to the loudest: 30, 49 or 54 bits in every 8 x 8 block
  const MODES = [PLACES.map(() => 1), PLACES.map((_, i) => i < 19 ? 2 : 1), PLACES.map((_, i) => i < 5 ? 3 : i < 19 ? 2 : 1)];
  const sum = a => a.reduce((x, y) => x + y, 0), MAGIC = 0x43482d31, HEAD = 12;

  const noise = seed => () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed & 255; };
  const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 8; k--;) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
  const crc32 = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; };

  const D = Array.from({ length: 64 }, (_, i) => { const u = i >> 3, x = i & 7; return Math.sqrt((u ? 2 : 1) / 8) * Math.cos((2 * x + 1) * u * Math.PI / 16); });
  const temp = new Float64Array(64);
  function dct(plane, stride, ox, oy, table, out, o) { // out: coefficients divided by the table, not yet rounded
    for (let y = 0; y < 8; y++) for (let u = 0; u < 8; u++) { let s = 0; for (let x = 0; x < 8; x++) s += D[u * 8 + x] * plane[(oy + y) * stride + ox + x]; temp[y * 8 + u] = s; }
    for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) { let s = 0; for (let y = 0; y < 8; y++) s += D[v * 8 + y] * temp[y * 8 + u]; out[o + v * 8 + u] = s / table[v * 8 + u]; }
  }

  function range(coefs, o, up, down, out) { // darkest and brightest colour of a finished block
    let lo = Infinity, hi = -Infinity;
    for (let v = 0; v < 8; v++) for (let x = 0; x < 8; x++) { let s = 0; for (let u = 0; u < 8; u++) s += D[u * 8 + x] * coefs[o + v * 8 + u] * LUMA[v * 8 + u]; temp[v * 8 + x] = s; }
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { let s = 0; for (let v = 0; v < 8; v++) s += D[v * 8 + y] * temp[v * 8 + x]; const q = (y >> 1) * 4 + (x >> 1); if (s + down[q] < lo) lo = s + down[q]; if (s + up[q] > hi) hi = s + up[q]; }
    out[0] = lo; out[1] = hi;
  }

  function huffman(freq) { // optimal code lengths, at most 16 bits, as in the JPEG standard, annex K.2
    const f = new Float64Array(257), size = new Int32Array(257), other = new Int32Array(257).fill(-1), n = new Int32Array(300);
    f.set(freq); f[256] = 1;
    for (;;) {
      let a = -1, b = -1, v = Infinity;
      for (let i = 0; i < 257; i++) if (f[i] && f[i] <= v) { v = f[i]; a = i; }
      v = Infinity;
      for (let i = 0; i < 257; i++) if (f[i] && f[i] <= v && i !== a) { v = f[i]; b = i; }
      if (b < 0) break;
      f[a] += f[b]; f[b] = 0;
      for (size[a]++; other[a] >= 0;) { a = other[a]; size[a]++; }
      other[a] = b;
      for (size[b]++; other[b] >= 0;) { b = other[b]; size[b]++; }
    }
    for (const s of size) if (s) n[s]++;
    for (let i = 299; i > 16; i--) while (n[i] > 0) { let j = i - 2; while (!n[j]) j--; n[i] -= 2; n[i - 1]++; n[j + 1] += 2; n[j]--; }
    let i = 16; while (!n[i]) i--; n[i]--;
    const counts = Array.from(n.subarray(1, 17)), symbols = [], code = new Uint32Array(256), length = new Uint8Array(256);
    for (let s = 1; s < 300; s++) for (let j = 0; j < 256; j++) if (size[j] === s) symbols.push(j);
    let k = 0, p = 0;
    for (let l = 1; l <= 16; l++, k *= 2) for (let j = counts[l - 1]; j--; p++) { code[symbols[p]] = k++; length[symbols[p]] = l; }
    return { counts, symbols, code, length };
  }

  function encode(Y, B, R, width, height) { // quantized coefficients in natural order -> JPEG file
    const bx = width / 8, by = height / 8, freq = Array.from({ length: 4 }, () => new Float64Array(256));
    let tables, out = [], acc = 0, bits = 0;
    const put = (v, n) => { while (n) { const m = Math.min(n, 8 - bits); acc = acc << m | v >>> n - m & (1 << m) - 1; bits += m; n -= m; if (bits === 8) { out.push(acc); if (acc === 255) out.push(0); acc = bits = 0; } } };
    const symbol = (t, s) => { if (tables) put(tables[t].code[s], tables[t].length[s]); else freq[t][s]++; };
    const len = v => 32 - Math.clz32(Math.abs(v)), value = (v, n) => { if (tables && n) put((v < 0 ? v + (1 << n) - 1 : v) & (1 << n) - 1, n); };
    function block(c, o, t, last) {
      const d = c[o] - last, n = len(d); symbol(t, n); value(d, n);
      let run = 0;
      for (let k = 1; k < 64; k++) {
        const v = c[o + ZIGZAG[k]]; if (!v) { run++; continue; }
        for (; run > 15; run -= 16) symbol(t + 2, 0xf0);
        const m = len(v); symbol(t + 2, run << 4 | m); value(v, m); run = 0;
      }
      if (run) symbol(t + 2, 0);
      return c[o];
    }
    const scan = () => {
      let y = 0, b = 0, r = 0;
      for (let my = 0; my < by / 2; my++) for (let mx = 0; mx < bx / 2; mx++) {
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) y = block(Y, 64 * ((2 * my + i) * bx + 2 * mx + j), 0, y);
        const o = 64 * (my * bx / 2 + mx); b = block(B, o, 1, b); r = block(R, o, 1, r);
      }
    };
    scan(); tables = freq.map(huffman);
    const word = n => [n >> 8, n & 255], head = [255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
    [LUMA, CHROMA].forEach((t, i) => head.push(255, 219, 0, 67, i, ...ZIGZAG.map(z => t[z])));
    head.push(255, 192, 0, 17, 8, ...word(height), ...word(width), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1);
    tables.forEach((t, i) => head.push(255, 196, ...word(19 + t.symbols.length), (i >> 1) << 4 | i & 1, ...t.counts, ...t.symbols));
    head.push(255, 218, 0, 12, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0);
    out = head; scan(); if (bits) put((1 << 8 - bits) - 1, 8 - bits); out.push(255, 217);
    return Uint8Array.from(out);
  }

  const room = (width, height, mode = 2) => Math.floor(width * height / 64 * sum(MODES[mode]) / 8) - HEAD;

  function writePixels(rgba, width, height, bytes) {
    if (width % 16 || height % 16) throw Error("width and height must be multiples of 16");
    const mode = MODES.findIndex((_, m) => bytes.length <= room(width, height, m));
    if (mode < 0) throw Error("the picture has room for " + room(width, height) + " bytes, not " + bytes.length);
    const margin = 24, N = width * height, Y = new Float32Array(N), B = new Float32Array(N / 4), R = new Float32Array(N / 4);
    for (let i = 0, y = 0; y < height; y++) for (let x = 0; x < width; x++, i++) { // squeezed a little, to leave some room for the grain
      const r = rgba[4 * i], g = rgba[4 * i + 1], b = rgba[4 * i + 2], l = .299 * r + .587 * g + .114 * b, o = (y >> 1) * width / 2 + (x >> 1);
      Y[i] = margin + l * (255 - 2 * margin) / 255 - 128; B[o] += (b - l) / 1.772 * .78 / 4; R[o] += (r - l) / 1.402 * .78 / 4;
    }
    const blocks = N / 64, k = new Int16Array(N), kb = new Int16Array(N / 4), kr = new Int16Array(N / 4), raw = new Float64Array(64), up = new Float64Array(16), down = new Float64Array(16), ends = [0, 0], bits = MODES[mode];
    // header, payload, then filler; everything whitened so that the grain looks the same everywhere
    const stream = new Uint8Array(Math.ceil(blocks * sum(bits) / 8)), view = new DataView(stream.buffer), white = noise(0x1f123bb5);
    view.setUint32(0, MAGIC); view.setUint32(4, bytes.length); view.setUint32(8, crc32(bytes)); stream.set(bytes, HEAD);
    for (let i = 0; i < stream.length; i++) stream[i] ^= white();
    let p = 0;
    const take = n => { let v = 0; for (; n--; p++) v = v << 1 | stream[p >> 3] >> 7 - (p & 7) & 1; return v; };
    for (let j = 0, o = 0; j < height; j += 8) for (let i = 0; i < width; i += 8, o += 64) {
      dct(Y, width, i, j, LUMA, raw, 0);
      for (let c = 0; c < 64; c++) k[o + c] = Math.round(raw[c]);
      for (let c = 0; c < PLACES.length; c++) { const v = take(bits[c]), m = 1 << bits[c]; k[o + PLACES[c]] = v + m * Math.round((raw[PLACES[c]] - v) / m); }
      // a pixel pushed past black or white would lose what it carries, so such a block is made a little lighter or darker as a whole
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const q = ((j >> 1) + y) * width / 2 + (i >> 1) + x, r = 1.402 * R[q], b = 1.772 * B[q], g = -.344 * B[q] - .714 * R[q]; up[y * 4 + x] = Math.max(r, g, b) + 4; down[y * 4 + x] = Math.min(r, g, b) - 4; }
      range(k, o, up, down, ends);
      const high = 126 - ends[1], low = -127 - ends[0]; // how far the block may go up, and must go up
      const shift = low > high ? (low + high) / 2 : high < 0 ? high : low > 0 ? low : 0;
      if (shift) k[o] += Math[shift > 0 ? "ceil" : "floor"](shift * 8 / LUMA[0]);
    }
    for (let j = 0, o = 0; j < height / 2; j += 8) for (let i = 0; i < width / 2; i += 8, o += 64) {
      dct(B, width / 2, i, j, CHROMA, raw, 0); for (let c = 0; c < 64; c++) kb[o + c] = Math.round(raw[c]);
      dct(R, width / 2, i, j, CHROMA, raw, 0); for (let c = 0; c < 64; c++) kr[o + c] = Math.round(raw[c]);
    }
    return encode(k, kb, kr, width, height);
  }

  function readFile(file) { // JPEG file -> {bytes, intact} | null
    let jpeg; try { jpeg = readJpeg(file); } catch { return null; }
    for (const bits of MODES) {
      const total = sum(bits), stream = new Uint8Array(Math.ceil(jpeg.cols * jpeg.rows * total / 8)), white = noise(0x1f123bb5);
      let p = 0;
      for (let j = 0; j < jpeg.rows; j++) for (let i = 0; i < jpeg.cols; i++) { const o = 64 * (j * jpeg.stride + i); for (let c = 0; c < PLACES.length; c++) for (let b = bits[c]; b--; p++) stream[p >> 3] |= (jpeg.data[o + PLACES[c]] >> b & 1) << 7 - (p & 7); }
      for (let i = 0; i < stream.length; i++) stream[i] ^= white();
      const view = new DataView(stream.buffer), length = stream.length > HEAD && view.getUint32(0) === MAGIC ? view.getUint32(4) : -1;
      if (length < 0 || length > stream.length - HEAD) continue;
      const bytes = stream.slice(HEAD, HEAD + length); return { bytes, intact: crc32(bytes) === view.getUint32(8) };
    }
    return null;
  }

  const write = async (canvas, bytes) => new Blob([writePixels(canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, bytes)], { type: "image/jpeg" });
  const read = async blob => readFile(new Uint8Array(await blob.arrayBuffer()));
  // A picture dragged out of X arrives as an address. Ask for the full size, the small copies have lost their grain.
  const readLink = async url => { const m = /pbs\.twimg\.com\/media\/([\w-]+)/.exec(url); if (!m) return null; const r = await fetch(`https://pbs.twimg.com/media/${m[1]}?format=jpg&name=orig`); return r.ok ? read(await r.blob()) : null; };
  return { write, read, readLink, room, writePixels, readFile };
})();
