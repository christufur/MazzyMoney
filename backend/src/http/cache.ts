// In-memory cache of finished GET responses.
//
// A stored response is served only while (1) nothing has been written since it was built, (2) it is
// still the same day, in UTC and in the household's zone, and (3) it is under a minute old. The
// last one covers changes this process cannot see, such as a manual psql edit or a restored backup.
import type { MiddlewareHandler } from 'hono';
import { dataVersion } from '../lib/version';
import { householdDay } from '../services/notifyService';
import type { AppEnv } from './types';

const MAX_AGE_MS = 60_000;
const MAX_ENTRIES = 500;
/** Below this a gzip header costs more than it saves. */
const GZIP_FROM_BYTES = 1024;

interface Entry {
  version: number;
  day: string;
  storedAt: number;
  etag: string;
  body: Uint8Array<ArrayBuffer>;
  gzip: Uint8Array<ArrayBuffer> | null;
}

const entries = new Map<string, Entry>();

const today = () => `${new Date().toISOString().slice(0, 10)}/${householdDay().toISOString().slice(0, 10)}`;

function respond(entry: Entry, request: Request): Response {
  const headers: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    // The browser may keep a copy but must ask first; an unchanged answer is then an empty 304.
    'cache-control': 'private, no-cache',
    vary: 'Authorization, Accept-Encoding',
    etag: entry.etag,
  };
  if (request.headers.get('if-none-match') === entry.etag) {
    return new Response(null, { status: 304, headers });
  }
  if (entry.gzip && /\bgzip\b/.test(request.headers.get('accept-encoding') ?? '')) {
    headers['content-encoding'] = 'gzip';
    return new Response(entry.gzip, { headers });
  }
  return new Response(entry.body, { headers });
}

/** Mount after authentication: the user id is part of the key. */
export const responseCache: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (c.req.method !== 'GET') return next();

  const url = new URL(c.req.url);
  const key = `${c.var.user.id} ${url.pathname}${url.search}`;
  const day = today();
  // Read before the handler runs: a write that lands meanwhile makes this entry stale at birth.
  const version = dataVersion();

  const hit = entries.get(key);
  // `Cache-Control: no-cache` is what a browser's hard reload sends; it always gets a fresh answer.
  const forceFresh = c.req.header('cache-control') === 'no-cache';
  if (hit && !forceFresh && hit.version === version && hit.day === day && Date.now() - hit.storedAt < MAX_AGE_MS) {
    return respond(hit, c.req.raw);
  }

  await next();
  if (c.res.status !== 200 || !c.res.headers.get('content-type')?.startsWith('application/json')) return;

  const body = new Uint8Array(await c.res.arrayBuffer());
  const entry: Entry = {
    version,
    day,
    storedAt: Date.now(),
    etag: `"${Bun.hash(body).toString(36)}"`,
    body,
    gzip: body.length >= GZIP_FROM_BYTES ? Bun.gzipSync(body, { level: 1 }) : null,
  };
  entries.delete(key);
  entries.set(key, entry);
  if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value!);

  c.res = undefined;
  c.res = respond(entry, c.req.raw);
};
