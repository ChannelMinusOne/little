"use strict";
// Reads a ChatGPT export and keeps what the AI wrote. Everything happens in this tab, nothing is sent anywhere.
//   const { text, messages, chosen } = await readExport(file, share => ...)     share runs from 0 to 1
// `file` is the .zip from OpenAI, the conversations.json or chat.html out of it, a Word document, or any plain text (that comes back as it is).
// messages is how many there were.
// chosen is "gpt-4o" if it wrote anything in there, "all" if it didn't and everything any model wrote is in the text, "text" for plain text.
// An export can be hundreds of megabytes, so it's never held in one piece: one conversation at a time.
const readExport = (() => {
const MOST = 1500000; // characters; from a longer export, messages at even distances

async function readExport(file, onProgress = () => {}) {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer()), zip = head[0] === 0x50 && head[1] === 0x4b, found = { old: [], all: [], chats: 0 };
  const use = chat => { if (chat.mapping) found.chats++; collect(chat, found); };
  if (zip) {
    const all = await entries(file), letter = all.find(e => e.name === "word/document.xml");
    if (letter) return { text: word(await new Response(await unpack(file, letter, () => {})).text()), messages: 0, chosen: "text" };
    const parts = all.filter(e => /(^|\/)conversations[^/]*\.json$/i.test(e.name)).sort((a, b) => a.name < b.name ? -1 : 1), total = parts.reduce((n, e) => n + e.packed, 0);
    if (!parts.length) throw Error("There is no conversations.json in this zip. Is it the export from ChatGPT?");
    let read = 0; for (const e of parts) await each(await unpack(file, e, n => onProgress(Math.min(1, (read += n) / total))), use);
  } else {
    const start = (await file.slice(0, 300000).text()).replace(/^\uFEFF/, ""), page = start.indexOf("jsonData = ["); // chat.html has them inside, too
    if (page < 0 && !/^\s*\[\s*(\{|\])/.test(start)) { const text = await letters(file); onProgress(1); return { text, messages: 0, chosen: "text" }; }
    let read = 0; await each(counted(file.slice(Math.max(0, page)).stream(), n => onProgress(Math.min(1, (read += n) / file.size))), use);
  }
  if (!found.chats) throw Error("This file has no conversations in it, or it is damaged.");
  const chosen = found.old.length ? "gpt-4o" : "all"; let messages = found.old.length ? found.old : found.all;
  if (!messages.length) throw Error("We found your conversations, but nothing in them that an AI wrote.");
  messages.sort((a, b) => a.time - b.time);
  const size = messages.reduce((n, m) => n + m.text.length + 2, 0);
  if (size > MOST) { const share = MOST / size; messages = messages.filter((_, i) => Math.floor((i + 1) * share) > Math.floor(i * share)); }
  return { text: messages.map(m => m.text).join("\n\n").slice(0, MOST), messages: messages.length, chosen };
}

// A text file, whatever it was written with.
async function letters(file) {
  const b = new Uint8Array(await file.arrayBuffer()), wide = b[0] === 255 && b[1] === 254 ? "utf-16le" : b[0] === 254 && b[1] === 255 ? "utf-16be" : "";
  let text; try { text = new TextDecoder(wide || "utf-8", { fatal: !wide }).decode(b); } catch { text = new TextDecoder("windows-1252").decode(b); }
  if (/^\s*(%PDF-|\{\\rtf|<!doctype|<html)|[\0-\x08\x0e-\x1a]/i.test(text.slice(0, 20000))) throw Error("We can't read this kind of file. Open it, copy the text and paste it here.");
  return text;
}
// A letter written in Word: its paragraphs, nothing else.
const SIGNS = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const word = xml => xml.replace(/<w:(instrText|delText)\b[^>]*>[^<]*<\/w:\1>/g, "").replace(/<w:(?:br|cr)\b[^>]*>|<\/w:p>/g, "\n").replace(/<w:tab\b[^>]*>/g, " ").replace(/<[^>]+>/g, "")
  .replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos));/gi, (_, d, h, n) => n ? SIGNS[n.toLowerCase()] : String.fromCodePoint(Math.min(0x10ffff, d ? +d : parseInt(h, 16)))).replace(/^ +| +$/gm, "").replace(/\n{3,}/g, "\n\n").trim();

// What was said in one conversation. Only the branch that was on the screen in the end, not every answer that was regenerated.
function collect(chat, found) {
  const map = chat && chat.mapping; if (!map) return;
  const line = []; let at = chat.current_node;
  if (at && map[at]) for (const seen = new Set(); at && map[at] && !seen.has(at); at = map[at].parent) { seen.add(at); line.push(map[at]); }
  else line.push(...Object.values(map));
  for (const { message: m } of line.reverse()) {
    if (!m || !m.author || m.author.role !== "assistant" || m.recipient && m.recipient !== "all") continue;
    const c = m.content; if (!c || c.content_type !== "text" && c.content_type !== "multimodal_text") continue;
    const slug = String((m.metadata && m.metadata.model_slug) || chat.default_model_slug || "unknown"), text = plain((c.parts || []).filter(p => typeof p === "string").join("\n"));
    if (!text) continue;
    const said = { time: +m.create_time || +chat.create_time || 0, title: String(chat.title || ""), slug, text };
    if (/^(chatgpt-)?gpt-?4o(?!-mini)/i.test(slug)) { found.old.push(said); found.all = null; } else if (found.all) found.all.push(said);
  }
}

// Words only: no code, tables, links, footnotes, bullets or markdown signs. Line breaks stay.
function plain(t) {
  return t.replace(/\r\n?/g, "\n").replace(/```[\s\S]*?(```|$)/g, "\n").replace(/^[ \t]*\|.*$/gm, "").replace(/\uE200[\s\S]*?\uE201/g, "").replace(/【[^】]*】/g, "").replace(/\[\^?\d+\]/g, "")
    .replace(/!?\[([^\]\n]*)\]\((?:[^()\n]|\([^()\n]*\))*\)/g, "$1").replace(/https?:\/\/\S+/g, "").replace(/^[ \t]*(?:[-*_][ \t]*){3,}$/gm, "").replace(/^[ \t]*(?:>[ \t]*)+/gm, "").replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/^[ \t]*(?:[-*+•▪◦‣]|\d{1,3}[.)])[ \t]+/gm, "").replace(/(\*\*\*|\*\*|\*|__|~~|`)(?=\S)([^\n]*?\S)\1/g, "$2").replace(/(^|[^\p{L}\p{N}])_(?=\S)([^\n_]*?\S)_(?![\p{L}\p{N}])/gu, "$1$2").replace(/\*\*/g, "")
    .replace(/[ \t]{2,}/g, " ").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
}

// ---- One conversation at a time out of a long list of them: [ {...}, {...} ]
async function each(stream, use) {
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  let deep = 0, quoted = false, skip = false, kept = [];
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    let from = deep ? 0 : -1;
    for (let i = 0; i < value.length; i++) {
      const c = value.charCodeAt(i);
      if (skip) { skip = false; continue; }
      if (quoted) { if (c === 92) skip = true; else if (c === 34) quoted = false; continue; }
      if (c === 34) quoted = true;
      else if (c === 123) { if (deep++ === 0) from = i; }
      else if (c === 125 && --deep === 0) { kept.push(value.slice(from, i + 1)); let chat = null; try { chat = JSON.parse(kept.join("")); } catch {} kept = []; from = -1; if (chat) use(chat); }
    }
    if (deep) kept.push(value.slice(from));
  }
}

// ---- Just enough of the zip format
async function entries(file) {
  const tail = 66000, base = Math.max(0, file.size - tail), end = new DataView(await file.slice(base).arrayBuffer());
  let p = end.byteLength - 22; while (p >= 0 && end.getUint32(p, true) !== 0x06054b50) p--;
  if (p < 0) throw Error("This zip is incomplete. Try downloading the export again.");
  let count = end.getUint16(p + 10, true), size = end.getUint32(p + 12, true), at = end.getUint32(p + 16, true);
  if (at === 0xffffffff || count === 0xffff || size === 0xffffffff) { // the large kind, more than 4 GB or 65,535 files
    const where = Number(end.getBigUint64(p - 20 + 8, true)), big = new DataView(await file.slice(where, where + 56).arrayBuffer());
    count = Number(big.getBigUint64(32, true)); size = Number(big.getBigUint64(40, true)); at = Number(big.getBigUint64(48, true));
  }
  const dir = await file.slice(at, at + size).arrayBuffer(), v = new DataView(dir), list = [];
  for (let q = 0; list.length < count && q + 46 <= v.byteLength && v.getUint32(q, true) === 0x02014b50;) {
    const name = v.getUint16(q + 28, true), extra = v.getUint16(q + 30, true), note = v.getUint16(q + 32, true);
    const e = { name: new TextDecoder().decode(new Uint8Array(dir, q + 46, name)), how: v.getUint16(q + 10, true), packed: v.getUint32(q + 20, true), size: v.getUint32(q + 24, true), at: v.getUint32(q + 42, true) };
    for (let x = q + 46 + name, stop = x + extra; x + 4 <= stop; x += 4 + v.getUint16(x + 2, true)) if (v.getUint16(x, true) === 1) {
      let y = x + 4; for (const k of ["size", "packed", "at"]) if (e[k] === 0xffffffff) { e[k] = Number(v.getBigUint64(y, true)); y += 8; }
    }
    list.push(e); q += 46 + name + extra + note;
  }
  return list;
}
async function unpack(file, e, onRead) {
  const v = new DataView(await file.slice(e.at, e.at + 30).arrayBuffer()), from = e.at + 30 + v.getUint16(26, true) + v.getUint16(28, true), raw = counted(file.slice(from, from + e.packed).stream(), onRead);
  if (e.how === 0) return raw;
  if (e.how !== 8) throw Error("This zip was packed in a way we can't read. Unpack it and give us conversations.json.");
  return raw.pipeThrough(new DecompressionStream("deflate-raw"));
}
const counted = (stream, onRead) => stream.pipeThrough(new TransformStream({ transform(bytes, to) { onRead(bytes.length); to.enqueue(bytes); } }));

return readExport;
})();
if (typeof module === "object") module.exports = { readExport };
