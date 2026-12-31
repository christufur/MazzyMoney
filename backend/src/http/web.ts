// Serves the built frontend from memory, compressed once instead of on every request.
import fs from 'node:fs';
import path from 'node:path';
import type { Handler } from 'hono';
import type { AppEnv } from './types';

interface WebFile {
  body: Uint8Array<ArrayBuffer>;
  gzip: Uint8Array<ArrayBuffer> | null;
  headers: Record<string, string>;
}

function loadFiles(dir: string): Map<string, WebFile> {
  const files = new Map<string, WebFile>();
  if (!fs.existsSync(path.join(dir, 'index.html'))) return files;

  for (const name of fs.readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    const full = path.join(dir, name);
    if (!fs.statSync(full).isFile()) continue;
    const body = new Uint8Array(fs.readFileSync(full));
    const type = Bun.file(full).type;
    const urlPath = `/${name.split(path.sep).join('/')}`;
    files.set(urlPath, {
      body,
      gzip: /text|javascript|json|svg|manifest/.test(type) && body.length > 1024 ? Bun.gzipSync(body) : null,
      headers: {
        'content-type': type,
        // Vite puts a content hash in every /assets/ name, so those can be kept for good.
        'cache-control': urlPath.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
        etag: `"${Bun.hash(body).toString(36)}"`,
        vary: 'Accept-Encoding',
      },
    });
  }
  return files;
}

/** Looks names up in a fixed list read at startup, so no request can reach any other file on disk. */
export function serveWeb(dir: string): Handler<AppEnv> {
  const files = loadFiles(dir);
  if (files.size === 0) console.log(`⚠️  No frontend build found at ${dir}; serving API only`);

  return (c) => {
    const file = files.get(c.req.path) ?? files.get('/index.html');
    if (!file) return c.json({ error: 'Not found' }, 404);

    if (c.req.header('if-none-match') === file.headers.etag) {
      return new Response(null, { status: 304, headers: file.headers });
    }
    if (file.gzip && /\bgzip\b/.test(c.req.header('accept-encoding') ?? '')) {
      return new Response(file.gzip, { headers: { ...file.headers, 'content-encoding': 'gzip' } });
    }
    return new Response(file.body, { headers: file.headers });
  };
}
