// Reads a JSON body into `c.var.body` before the handler runs. No body reads as `{}`.
import type { Context, MiddlewareHandler } from 'hono';
import type { AppEnv } from './types';

interface Options {
  maxBytes: number;
  tooLarge: (c: Context) => Response;
  malformed: (c: Context) => Response;
}

export const jsonBody = ({ maxBytes, tooLarge, malformed }: Options): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    if (c.req.method === 'GET' || c.req.method === 'HEAD') return next();
    // Refuse on the announced size before reading, and on the real size after: the header can lie.
    if (Number(c.req.header('content-length') ?? 0) > maxBytes) return tooLarge(c);
    const raw = await c.req.arrayBuffer();
    if (raw.byteLength > maxBytes) return tooLarge(c);

    let body: unknown = {};
    if (raw.byteLength > 0 && c.req.header('content-type')?.includes('json')) {
      try {
        body = JSON.parse(new TextDecoder().decode(raw)) ?? {};
      } catch {
        return malformed(c);
      }
    }
    c.set('body', body);
    return next();
  };
