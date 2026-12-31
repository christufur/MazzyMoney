// Times every read the app makes, over real HTTP, and saves the bodies so two versions can be compared.
//   bun bench/run.ts <label> [server root]      -> bench/results/<label>.json
import jwt from 'jsonwebtoken';
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

const [label = 'run', root = path.resolve(import.meta.dir, '..')] = process.argv.slice(2);
if (!/\/mazzy_bench_test(\?|$)/.test(process.env.DATABASE_URL ?? '')) throw new Error('Refusing: not mazzy_bench_test');
const port = Number(process.env.BENCH_PORT ?? 8123);
const N = Number(process.env.BENCH_N ?? 60);
const base = `http://127.0.0.1:${port}`;
const server = Bun.spawn(['bun', 'src/index.ts'], {
  cwd: root, env: { ...process.env, PORT: String(port), NODE_ENV: 'test' }, stdout: 'ignore', stderr: 'inherit',
});
const headers = { authorization: `Bearer ${jwt.sign({ userId: 'u1' }, process.env.JWT_SECRET!, { expiresIn: '1h' })}` };
const today = new Date().toISOString().slice(0, 10);
const month = today.slice(0, 7);
export const READS: Record<string, string> = {
  me: '/api/auth/me',
  'transactions p1': '/api/transactions?page=1&limit=50',
  'transactions p100': '/api/transactions?page=100&limit=50',
  'transactions search': '/api/transactions?search=store%2012&limit=50',
  'transactions month': `/api/transactions?dateFrom=${month}-01&dateTo=${today}&limit=50`,
  'review count': '/api/transactions/review-count',
  'spend by category': `/api/transactions/categories?dateFrom=${month}-01`,
  'monthly trends': '/api/transactions/monthly-trends?months=12',
  'sync status': '/api/transactions/sync-status',
  accounts: '/api/accounts',
  budgets: '/api/budgets',
  'budget suggestions': '/api/budgets/suggestions',
  'net worth 6m': '/api/networth?range=6m',
  'net worth all': '/api/networth?range=all',
  'analytics trends': '/api/analytics/trends?months=12',
  'analytics insights': '/api/analytics/insights',
  'analytics merchants': '/api/analytics/merchants?limit=10',
  'analytics weekday': '/api/analytics/day-of-week',
  'analytics year': `/api/analytics/monthly-summary?year=${today.slice(0, 4)}`,
  'analytics forecast': '/api/analytics/forecast',
  recurring: '/api/recurring',
  rules: '/api/rules',
};
const pct = (xs: number[], p: number) => xs.sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))];
const rss = () => Number(/VmRSS:\s+(\d+)/.exec(require('node:fs').readFileSync(`/proc/${server.pid}/status`, 'utf8'))![1]) / 1024;
try {
  for (let i = 0; ; i++) {
    if (await fetch(`${base}/health`).then((r) => r.ok, () => false)) break;
    if (i > 100) throw new Error('server did not start');
    await Bun.sleep(100);
  }
  const reads: Record<string, any> = {};
  const bodies: Record<string, unknown> = {};
  // BENCH_COLD=1 asks the server to skip its response cache, so the query work itself is timed.
  const h = process.env.BENCH_COLD ? { ...headers, 'cache-control': 'no-cache' } : headers;
  for (const [name, url] of Object.entries(READS)) {
    const times: number[] = [];
    let bytes = 0;
    for (let i = 0; i < N + 5; i++) {
      const t = performance.now();
      const res = await fetch(base + url, { headers: h });
      const text = await res.text();
      if (i >= 5) times.push(performance.now() - t);
      if (!res.ok) throw new Error(`${name}: ${res.status} ${text.slice(0, 200)}`);
      bytes = text.length;
      bodies[name] = JSON.parse(text);
    }
    reads[name] = { p50: pct(times, 0.5), p95: pct(times, 0.95), bytes };
  }
  // Mixed load: 16 clients walking the same list of reads for 8 seconds.
  const urls = Object.values(READS);
  const end = performance.now() + 8000;
  let done = 0;
  const lat: number[] = [];
  await Promise.all(Array.from({ length: 16 }, async (_, c) => {
    for (let i = c; performance.now() < end; i++) {
      const t = performance.now();
      await fetch(base + urls[i % urls.length], { headers: h }).then((r) => r.arrayBuffer());
      lat.push(performance.now() - t); done++;
    }
  }));
  const load = { rps: done / 8, p50: pct(lat, 0.5), p95: pct(lat, 0.95), rssMB: rss() };
  mkdirSync(path.join(import.meta.dir, 'results'), { recursive: true });
  writeFileSync(path.join(import.meta.dir, 'results', `${label}.json`), JSON.stringify({ label, reads, load, bodies }));
  for (const [k, v] of Object.entries(reads)) console.log(k.padEnd(22), v.p50.toFixed(2).padStart(8), v.p95.toFixed(2).padStart(8), String(v.bytes).padStart(8));
  console.log('load', JSON.stringify(load));
} finally {
  server.kill();
}
