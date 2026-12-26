// The door frame: a pencil mark for every time the little one was measured, with its age and what it said then.
// It stands in front of it, and its head touches the last mark.
// Frame.draw(canvas, { name, raisedOn, marks: [{ seconds, text, height }], hairs, look, mouth, blink, done })
//   height: 0 = everything in the text surprises it as much as at birth, 1 = as little as on its last day. Oldest mark first.
//   hairs, look: from portrait.js
const Frame = (() => {
  const HAND = '"Reenie Beanie", "Nanum Pen Script", "Noteworthy", "Segoe Print", "Bradley Hand", "Comic Sans MS", cursive';
  const PRINT = '"Courier Prime", "American Typewriter", "Courier New", monospace';
  const SIZE = 1200, LEFT = 104, RIGHT = 1104, FLOOR = 1046, TOP = 424, LOW = 930, MIDDLE = 826;   // TOP and LOW: the highest and the lowest mark
  const ready = (path = "") => { const f = new FontFace("Reenie Beanie", `url(${path}hand.woff)`); document.fonts.add(f); return f.load().catch(() => {}); };
  const dice = text => { let s = 2166136261; for (const c of text) s = Math.imul(s ^ c.codePointAt(0), 16777619); return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const age = s => { s = Math.max(1, Math.round(s)); const m = Math.floor(s / 60); return m ? m + " min" + (s % 60 ? " " + s % 60 : "") : s + " sec"; };

  function wood(c) {
    const strip = (x0, x1, stops) => { const g = c.createLinearGradient(x0, 0, x1, 0); stops.forEach(([at, colour]) => g.addColorStop(at, colour)); c.fillStyle = g; c.fillRect(x0, 0, x1 - x0, SIZE); };
    strip(0, 56, [[0, "#66796c"], [.7, "#5c6f63"], [1, "#43524a"]]);            // wall, darker where it meets the wood
    strip(56, LEFT, [[0, "#8f8673"], [.12, "#efe7d6"], [.45, "#e3dac7"], [.62, "#a89f8b"], [.78, "#c9c0ac"], [1, "#e2d9c6"]]);
    strip(LEFT, RIGHT, [[0, "#e4dcca"], [.06, "#e9e1d0"], [.7, "#dfd6c4"], [1, "#d3cab7"]]);
    strip(RIGHT, 1150, [[0, "#c8bfab"], [.2, "#efe7d6"], [.5, "#d8cfbb"], [.8, "#a0967f"], [1, "#6f6654"]]);
    strip(1150, 1164, [[0, "#2f2c26"], [1, "#3b372f"]]);                          // the gap
    strip(1164, SIZE, [[0, "#857c69"], [.35, "#b9af9a"], [1, "#c3b9a4"]]);        // the door
    const r = dice("the same door frame for everybody");
    c.lineCap = "round";
    for (let i = 0; i < 70; i++) {                                                // brush strokes in the paint
      const x = LEFT + 6 + r() * (RIGHT - LEFT - 12), y = r() * SIZE, l = 200 + r() * 700;
      c.strokeStyle = r() < .5 ? `rgba(255,252,240,${.05 + r() * .09})` : `rgba(96,84,60,${.03 + r() * .06})`; c.lineWidth = 1 + r() * 3;
      c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + r() * 4 - 2, y + l / 3, x + r() * 4 - 2, y + l / 1.5, x + r() * 6 - 3, y + l); c.stroke();
    }
    const boards = c.createLinearGradient(0, FLOOR, 0, SIZE); boards.addColorStop(0, "#5f4630"); boards.addColorStop(.1, "#86664a"); boards.addColorStop(1, "#6d5139");
    c.fillStyle = boards; c.fillRect(0, FLOOR, SIZE, SIZE - FLOOR);
    for (let i = 0; i < 60; i++) { const y = FLOOR + 4 + r() * 150, x = r() * SIZE; c.strokeStyle = r() < .5 ? "rgba(48,30,16,.22)" : "rgba(226,190,146,.14)"; c.lineWidth = 1 + r() * 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 80 + r() * 400, y + r() * 2); c.stroke(); }
    const light = c.createLinearGradient(0, 0, 300, SIZE); light.addColorStop(0, "rgba(255,250,236,.20)"); light.addColorStop(.45, "rgba(255,250,236,0)"); light.addColorStop(1, "rgba(60,48,30,.22)");
    c.fillStyle = light; c.fillRect(0, 0, SIZE, SIZE);
  }

  function pencil(c, text, x, y, size, r, strength = 1) {                         // several light passes, like graphite on paint
    c.font = `${size}px ${HAND}`; c.textBaseline = "alphabetic";
    for (let i = 0; i < 4; i++) { c.fillStyle = `rgba(44,42,50,${.46 * strength})`; c.fillText(text, x + (r() - .5) * 1.8, y + (r() - .5) * 1.8); }
  }
  function line(c, x0, x1, y, r, strength = 1) {
    const lean = (r() - .5) * 8, bend = (r() - .5) * 7;
    for (let i = 0; i < 3; i++) { c.strokeStyle = `rgba(44,42,50,${.45 * strength})`; c.lineWidth = 2.4 + r() * 1.8; c.beginPath(); c.moveTo(x0 + r() * 5, y + r() * 2); c.quadraticCurveTo((x0 + x1) / 2, y + bend, x1 - r() * 12, y + lean + r() * 2); c.stroke(); }
  }
  const width = (c, text, size) => { c.font = `${size}px ${HAND}`; return c.measureText(text).width; };
  const fit = (c, text, size, room, least = 24) => { while (size > least && width(c, text, size) > room) size -= 2; return size; };
  function halves(c, text) {                                                      // two lines, broken where they come out even
    const words = text.split(/(?<=\s)/u); let best = [text], worst = Infinity;
    for (let i = 1; i < words.length; i++) { const two = [words.slice(0, i).join("").trim(), words.slice(i).join("").trim()], w = Math.max(...two.map(t => width(c, t, 50))); if (w < worst) { worst = w; best = two; } }
    return best;
  }

  function scene(little) {                                                        // everything but the little one itself
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = SIZE;
    const c = canvas.getContext("2d"), marks = little.marks, last = marks.length - 1, x = LEFT + 28, room = RIGHT - 34 - x;
    wood(c);
    const y = heights(marks), R = radius(y[last]);
    const free = at => { const far = (at - y[last] - R * .93) / (R * 1.04); return Math.min(500, MIDDLE - R * 1.04 * Math.sqrt(Math.max(0, 1 - far * far)) - x - 8); };   // from the edge to the fur
    marks.forEach((m, i) => {
      const r = dice(i + m.text), text = m.text.trim().replace(/\s+/gu, " ");
      if (i < last) {
        const old = age(m.seconds), s = fit(c, old + "  " + text, 56, free(y[i] - 24), 30);
        line(c, LEFT + 4, MIDDLE - 60, y[i], r, .75); pencil(c, old, x, y[i] - 12, s, r, .7); pencil(c, text, x + width(c, old + "  ", s), y[i] - 12, s, r, .95);
        return;
      }
      line(c, LEFT + 4, RIGHT - 16 - r() * 30, y[i], r, 1);
      const old = age(m.seconds), at = x + width(c, old, 58) + 34, one = fit(c, text, 96, RIGHT - 34 - at);
      let rows = [text], s = one;
      if (one < 84) { const two = halves(c, text), t = fit(c, two[0].length > two[1]?.length ? two[0] : two[1] || two[0], 96, RIGHT - 34 - at); if (two.length > 1 && t > one) { rows = two; s = Math.min(t, ...two.map(l => fit(c, l, 96, RIGHT - 34 - at))); } }
      pencil(c, old, x, y[i] - 18, 58, r, .8);
      rows.forEach((t, k) => pencil(c, t, at, y[i] - 20 - (rows.length - 1 - k) * s * .8, s, r, 1.1));
    });
    const r = dice(little.name), big = fit(c, little.name, 108, room - 20);
    pencil(c, little.name, x, 102, big, r, 1.05); line(c, x, x + width(c, little.name, big) + 22, 118, r);
    if (little.raisedOn) { const s = fit(c, little.raisedOn, 48, room); pencil(c, little.raisedOn, x + 2, 166, s, r, .75); }
    if (little.done) tape(c, little.where || "channelminusone.github.io/little");
    return canvas;
  }
  function heights(marks) {                                                       // where the lines go: by height, but never closer than the writing needs
    const n = marks.length, y = marks.map(m => LOW - (LOW - TOP) * Math.max(0, Math.min(1, m.height)));
    for (let i = n - 2; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] + 66);
    if (n && y[0] > FLOOR - 26) { y[0] = FLOOR - 26; for (let i = 1; i < n; i++) y[i] = Math.min(y[i], y[i - 1] - 66); }
    return y;
  }
  const radius = top => (FLOOR + 20 - top) / 2.02;
  function tape(c, where) {
    c.save(); c.translate(604, 1128); c.rotate(-.008);
    c.shadowColor = "rgba(30,20,8,.55)"; c.shadowBlur = 9; c.shadowOffsetY = 3; c.fillStyle = "#e2cb97"; c.beginPath();
    const t = dice("tape"); for (let k = 0; k <= 13; k++) c.lineTo(516 + (k % 2 ? 7 : 0) * t(), -52 + k * 8); for (let k = 13; k >= 0; k--) c.lineTo(-516 - (k % 2 ? 7 : 0) * t(), -52 + k * 8); c.fill();
    c.shadowColor = "transparent"; c.fillStyle = "#2c261b"; c.textAlign = "center"; c.textBaseline = "alphabetic";
    c.font = `bold 37px ${PRINT}`; c.fillText("THIS PICTURE IS THE AI ITSELF.", 0, -5);
    c.font = `bold 28px ${PRINT}`; c.fillText("wake it up: " + where, 0, 33);
    c.restore();
  }

  let kept = null, key = "";
  function draw(canvas, little) {
    const now = JSON.stringify([little.name, little.raisedOn, little.marks, little.done, document.fonts.status]);
    if (now !== key) { kept = scene(little); key = now; }
    if (canvas.width !== SIZE || canvas.height !== SIZE) canvas.width = canvas.height = SIZE;
    const c = canvas.getContext("2d"), n = little.marks.length, top = n ? heights(little.marks)[n - 1] : LOW, R = radius(top);
    c.drawImage(kept, 0, 0);
    const x = MIDDLE, g = c.createRadialGradient(x, 0, 0, x, 0, R * 1.05);     // its shadow on the floor
    c.save(); c.translate(0, FLOOR + 14); c.scale(1, .13); g.addColorStop(0, "rgba(24,14,6,.75)"); g.addColorStop(.6, "rgba(24,14,6,.5)"); g.addColorStop(1, "rgba(24,14,6,0)"); c.fillStyle = g; c.fillRect(0, -SIZE, SIZE, 2 * SIZE); c.restore();
    if (little.hairs) portrait(c, x, top + R * .93, R, little.hairs, little.look, little.grown ?? 1, little.mouth || 0, little.blink);
  }
  return { ready, draw, age, SIZE };
})();
