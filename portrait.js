// Its portrait. Every hair is drawn from four of its numbers, so no two look the same, and it changes while it learns.
const HAIRS = 4600;

function hairs(w) {                              // the numbers the portrait needs, spread evenly over the whole network
  const some = new Float32Array(HAIRS * 4 + 64), stride = w.length / some.length;
  let sum = 0;
  for (let i = 0; i < some.length; i++) { some[i] = w[Math.floor(i * stride)]; sum += some[i] * some[i]; }
  const size = Math.sqrt(sum / some.length) || 1;
  for (let i = 0; i < some.length; i++) some[i] = Math.max(-2.5, Math.min(2.5, some[i] / size));
  return some;
}

const wrap = x => (x % 360 + 360) % 360;
function looks(name) {                           // what stays the same for life comes from its name: color, ears, eyes
  let s = 2166136261;
  for (const c of name || "?") s = Math.imul(s ^ c.codePointAt(0), 16777619) >>> 0;
  const next = () => { s = Math.imul(s ^ s >>> 15, 2246822507) >>> 0; s = Math.imul(s ^ s >>> 13, 3266489909) >>> 0; s = (s ^ s >>> 16) >>> 0; return s / 4294967296; };
  const hue = Math.floor(next() * 360);
  return { hue, second: wrap(hue + 25 + 55 * next()), ears: next() < .75 ? .3 + .5 * next() : 0, spread: .5 + .3 * next(), turn: 6.283 * next(), wide: .94 + .16 * next(), apart: .17 + .08 * next(), eye: .052 + .022 * next(), high: -.02 - .1 * next(), smile: next() };
}

// x, y: middle; R: radius; grown: 0 to 1; mouth: 0 to 1; blink: true while the eyes are shut
function portrait(c, x, y, R, some, look, grown = 1, mouth = 0, blink = false) {
  const { hue, second, ears, spread, turn, wide, apart, eye, high, smile } = look, long = R * (.05 + .3 * Math.sqrt(grown));
  c.save(); c.translate(x, y); c.lineCap = "round";
  const edge = a => {                            // the outline, a = 0 is straight up
    const up = Math.exp(-((Math.abs(a) - spread) ** 2) / .017) * ears * .5 * grown;
    return .73 + up + .05 * Math.cos(2 * a) - .03 * Math.cos(a);
  };
  c.fillStyle = `hsl(${hue} 34% 34%)`; c.beginPath();
  for (let i = 0; i <= 120; i++) { const a = i / 60 * Math.PI, e = edge(a > Math.PI ? a - 2 * Math.PI : a) * R; c.lineTo(Math.sin(a) * e * wide, -Math.cos(a) * e); }
  c.fill();
  const many = Math.round(HAIRS * (.3 + .7 * grown));   // its fur gets thicker
  for (let i = many - 1; i >= 0; i--) {          // from the rim to the middle
    const p = Math.sqrt((i + .5) / many), a0 = i * 2.399963, a = Math.atan2(Math.sin(a0), Math.cos(a0));
    const n0 = some[i * 4], n1 = some[i * 4 + 1], n2 = some[i * 4 + 2], n3 = some[i * 4 + 3];
    const e = edge(a) * R * p, px = Math.sin(a) * e * wide, py = -Math.cos(a) * e;
    const way = a + (n0 * .34 + .16 * Math.sin(a)) * (.5 + .5 * p), len = long * (.62 + .2 * n1) * (.55 + .45 * p);
    const light = 60 - 17 * (py / R + .15) + 5.5 * n2 + 6 * (p - .5), h = wrap(hue + (second - hue) * (.5 + .5 * Math.sin(a + turn)) * p + 9 * n3);
    c.strokeStyle = `hsl(${h.toFixed(0)} ${(43 + 7 * n3).toFixed(0)}% ${Math.max(24, Math.min(82, light)).toFixed(0)}%)`;
    c.lineWidth = R * (.0095 + .0025 * n1);
    c.beginPath(); c.moveTo(px, py);
    c.quadraticCurveTo(px + Math.sin(way) * len * .6, py - Math.cos(way) * len * .6, px + Math.sin(way + .25 * n0) * len, py - Math.cos(way + .25 * n0) * len + len * .16);
    c.stroke();
  }
  const ey = high * R, er = eye * R * (1.25 - .25 * grown);
  for (const side of [-1, 1]) {
    const ex = side * apart * R;
    if (blink) { c.strokeStyle = "#1c1822"; c.lineWidth = er * .5; c.beginPath(); c.arc(ex, ey - er * .3, er * .95, .25 * Math.PI, .75 * Math.PI); c.stroke(); continue; }
    c.fillStyle = "#1c1822"; c.beginPath(); c.ellipse(ex, ey, er, er * 1.14, 0, 0, 7); c.fill();
    c.fillStyle = "#f2efe8"; c.beginPath(); c.arc(ex - er * .3, ey - er * .42, er * .32, 0, 7); c.fill();
  }
  const my = ey + R * .13, mw = R * (.035 + .02 * smile);
  c.strokeStyle = c.fillStyle = "#1c1822"; c.lineWidth = R * .013;
  if (mouth > .05) { c.beginPath(); c.ellipse(0, my + mw * .3, mw * .75, mw * (.25 + .85 * mouth), 0, 0, 7); c.fill(); }
  else { c.beginPath(); c.arc(0, my - mw * .6, mw, .2 * Math.PI, .8 * Math.PI); c.stroke(); }
  c.restore();
}
