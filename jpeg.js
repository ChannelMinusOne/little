// Reads the quantized brightness coefficients of a JPEG file (baseline or progressive).
// We need the exact integers stored in the file, so nothing is ever turned into pixels.
const ZIGZAG = [0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,7,14,21,28,35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63];

function huffman(counts, symbols) { // 16-bit lookup: length << 8 | symbol
  const table = new Uint16Array(65536);
  let code = 0, k = 0;
  for (let len = 1; len <= 16; len++, code <<= 1)
    for (let i = 0; i < counts[len - 1]; i++, code++)
      table.fill(len << 8 | symbols[k++], code << 16 - len, code + 1 << 16 - len);
  return table;
}

function readJpeg(d) {
  if (d[0] !== 0xff || d[1] !== 0xd8) throw Error("not a JPEG file");
  const quant = [], dc = [], ac = [];
  let frame, restart = 0, scans = 0, p = 2;
  for (;;) {
    while (d[p] === 0xff && d[p + 1] === 0xff) p++;
    if (d[p] !== 0xff) throw Error("broken JPEG file");
    const marker = d[p + 1], size = d[p + 2] << 8 | d[p + 3], end = p + 2 + size;
    if (marker === 0xd9) break;
    let q = p + 4;
    if (marker === 0xdb) {
      while (q < end) {
        const id = d[q++], table = new Uint16Array(64);
        for (let i = 0; i < 64; i++) table[ZIGZAG[i]] = id >> 4 ? d[q++] << 8 | d[q++] : d[q++];
        quant[id & 15] = table;
      }
    } else if (marker === 0xc4) {
      while (q < end) {
        const id = d[q++], counts = d.subarray(q, q + 16), n = counts.reduce((a, b) => a + b);
        (id >> 4 ? ac : dc)[id & 15] = huffman(counts, d.subarray(q + 16, q += 16 + n));
      }
    } else if (marker === 0xdd) {
      restart = d[q] << 8 | d[q + 1];
    } else if (marker >= 0xc0 && marker <= 0xc2) {
      const height = d[q + 1] << 8 | d[q + 2], width = d[q + 3] << 8 | d[q + 4], parts = [];
      if (width * height > 4e7) throw Error("too large");
      q += 6;
      for (let i = d[q - 1]; i--; q += 3) parts.push({ id: d[q], h: d[q + 1] >> 4, v: d[q + 1] & 15, tq: d[q + 2] });
      const H = Math.max(...parts.map(c => c.h)), V = Math.max(...parts.map(c => c.v));
      frame = { width, height, parts, progressive: marker === 0xc2, mcux: Math.ceil(width / 8 / H), mcuy: Math.ceil(height / 8 / V) };
      for (const c of parts) {
        c.cols = Math.ceil(Math.ceil(width * c.h / H) / 8); c.rows = Math.ceil(Math.ceil(height * c.v / V) / 8);
        c.stride = frame.mcux * c.h; c.data = new Int16Array(64 * c.stride * frame.mcuy * c.v);
      }
    } else if (marker === 0xda) {
      if (++scans > 100) throw Error("broken JPEG file");
      const parts = [];
      for (let i = d[q++]; i--; q += 2) { const c = frame.parts.find(c => c.id === d[q]); c.dc = dc[d[q + 1] >> 4]; c.ac = ac[d[q + 1] & 15]; parts.push(c); }
      p = readScan(d, end, frame, parts, d[q], d[q + 1], d[q + 2] >> 4, d[q + 2] & 15, restart);
      continue;
    } else if (marker > 0xc2 && marker < 0xd0 && marker !== 0xc8 && marker !== 0xcc) throw Error("unusual JPEG type");
    p = end;
  }
  const y = frame.parts[0];
  return { width: frame.width, height: frame.height, progressive: frame.progressive, cols: y.cols, rows: y.rows, stride: y.stride, data: y.data, quant: quant[y.tq] };
}

function readScan(d, p, frame, parts, from, to, high, low, restart) {
  let acc = 0, bits = 0, run = 0;
  const fill = () => { while (bits <= 16) { let b = d[p]; if (b === 0xff) { if (d[p + 1] === 0) p += 2; else b = 0; } else p++; acc = (acc << 8 | b) & 0xffffffff; bits += 8; } };
  const take = n => { if (!n) return 0; if (bits < n) fill(); bits -= n; return acc >>> bits & (1 << n) - 1; };
  const symbol = t => { if (bits < 16) fill(); const e = t[acc >>> bits - 16 & 0xffff]; bits -= e >> 8; return e & 255; };
  const signed = n => { const v = take(n); return n && v < 1 << n - 1 ? v - (1 << n) + 1 : v; };

  const baseline = (c, o) => {
    const x = c.data; x[o] = c.last += signed(symbol(c.dc));
    for (let k = 1; k < 64; k++) { const s = symbol(c.ac), n = s & 15; if (!n) { if (s < 0xf0) break; k += 15; continue; } k += s >> 4; x[o + ZIGZAG[k]] = signed(n); }
  };
  const dcFirst = (c, o) => { c.data[o] = (c.last += signed(symbol(c.dc))) << low; };
  const dcMore = (c, o) => { c.data[o] |= take(1) << low; };
  const acFirst = (c, o) => {
    if (run) { run--; return; }
    for (let k = from; k <= to; k++) {
      const s = symbol(c.ac), r = s >> 4, n = s & 15;
      if (!n) { if (r < 15) { run = (1 << r) - 1 + take(r); return; } k += 15; continue; }
      k += r; c.data[o + ZIGZAG[k]] = signed(n) * (1 << low);
    }
  };
  const acMore = (c, o) => {
    const x = c.data, one = 1 << low, refine = i => { if (take(1) && !(x[i] & one)) x[i] += x[i] > 0 ? one : -one; };
    let k = from;
    if (!run) for (; k <= to; k++) {
      const s = symbol(c.ac); let r = s >> 4, v = 0;
      if (s & 15) v = take(1) ? one : -one;
      else if (r < 15) { run = (1 << r) + take(r); break; }
      for (; k <= to; k++) { const i = o + ZIGZAG[k]; if (x[i]) refine(i); else if (r-- === 0) { if (v) x[i] = v; break; } }
    }
    if (run) { for (; k <= to; k++) { const i = o + ZIGZAG[k]; if (x[i]) refine(i); } run--; }
  };
  const block = !frame.progressive ? baseline : from ? (high ? acMore : acFirst) : high ? dcMore : dcFirst;

  const one = parts.length === 1, c0 = parts[0], total = one ? c0.cols * c0.rows : frame.mcux * frame.mcuy;
  const reset = () => { acc = bits = run = 0; for (const c of parts) c.last = 0; };
  reset();
  for (let m = 0; m < total; m++) {
    if (restart && m && m % restart === 0) { while (p < d.length && !(d[p] === 0xff && d[p + 1] >= 0xd0 && d[p + 1] <= 0xd7)) p++; p += 2; reset(); }
    if (one) block(c0, 64 * ((m / c0.cols | 0) * c0.stride + m % c0.cols));
    else for (const c of parts) for (let v = 0; v < c.v; v++) for (let h = 0; h < c.h; h++)
      block(c, 64 * (((m / frame.mcux | 0) * c.v + v) * c.stride + m % frame.mcux * c.h + h));
  }
  while (p < d.length && !(d[p] === 0xff && d[p + 1] && !(d[p + 1] >= 0xd0 && d[p + 1] <= 0xd7))) p++; // next marker, or a file that was cut off
  return p;
}
