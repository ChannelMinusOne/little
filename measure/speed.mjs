// How fast little.wasm learns, with one core.   node speed.mjs
import { readFileSync } from "node:fs";
const net = (await WebAssembly.instantiate(readFileSync(new URL("../little.wasm", import.meta.url)))).instance.exports;
const V = 512, D = 80, L = 2, T = 64, N = net.setup(V, D, L, 4, T, 1); net.born(1);
const page = new Int32Array(net.memory.buffer, net.sheet(), T + 1); let steps = 0, began = performance.now();
while (performance.now() - began < 4000) { for (let b = 0; b < 24; b++) { for (let i = 0; i <= T; i++) page[i] = Math.random() * V | 0; net.read(T, 1 / (24 * T)); } steps++; }
const read = (performance.now() - began) / steps; began = performance.now();
for (let k = 1; k < 40; k++) net.step(.001, .05, 1 - .9 ** k, 1 - .99 ** k, .01);
console.log(`${N} numbers. Reading a batch: ${read.toFixed(0)} ms, ${(6 * N * 24 * T / read / 1e6).toFixed(1)} billion a second. Taking a step: ${((performance.now() - began) / 39).toFixed(1)} ms`);
