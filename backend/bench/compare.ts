// Proves two benchmark runs returned the same data, and prints how much faster the second was.
//   bun bench/compare.ts <before> <after>
import path from 'node:path';
const [before, after] = await Promise.all(process.argv.slice(2, 4).map((l) => Bun.file(path.join(import.meta.dir, 'results', `${l}.json`)).json()));

/** Key order, and the order of rows that were never sorted by the old API, are not differences. */
const canonical = (value: any, sortRows: boolean): any => {
  if (Array.isArray(value)) {
    const items = value.map((v) => canonical(v, sortRows));
    return sortRows ? items.sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)) : items;
  }
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((k) => [k, canonical(value[k], sortRows)]));
  return value;
};
let different = 0;
let logs = 0;
const names = Object.keys(before.reads);
for (const name of names) {
  const exact = JSON.stringify(canonical(before.bodies[name], false)) === JSON.stringify(canonical(after.bodies[name], false));
  const sameRows = exact || JSON.stringify(canonical(before.bodies[name], true)) === JSON.stringify(canonical(after.bodies[name], true));
  if (!sameRows) different++;
  const x = before.reads[name].p50 / after.reads[name].p50;
  logs += Math.log(x);
  console.log(name.padEnd(22), before.reads[name].p50.toFixed(2).padStart(8), '->', after.reads[name].p50.toFixed(2).padStart(7), 'ms', `${x.toFixed(1)}x`.padStart(8), ' ', exact ? 'identical' : sameRows ? 'same rows, new order' : 'DIFFERENT');
}
console.log(`typical (geometric mean) ${Math.exp(logs / names.length).toFixed(1)}x; mixed load ${before.load.rps.toFixed(0)} -> ${after.load.rps.toFixed(0)} req/s (${(after.load.rps / before.load.rps).toFixed(0)}x); p95 ${before.load.p95.toFixed(0)} -> ${after.load.p95.toFixed(1)} ms; memory ${before.load.rssMB.toFixed(0)} -> ${after.load.rssMB.toFixed(0)} MB; ${different} different`);
