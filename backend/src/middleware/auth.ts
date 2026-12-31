import type { MiddlewareHandler } from 'hono';
import { verifyToken, extractTokenFromHeader } from '../services/jwtService';
import { prisma } from '../lib/prisma';
import { dataVersion } from '../lib/version';
import type { AppEnv, AuthUser } from '../http/types';

const MAX_AGE_MS = 60_000;
const users = new Map<string, { version: number; storedAt: number; user: AuthUser }>();

/** The token's user, from memory while nothing in the database has changed since it was read. */
async function findUser(id: string): Promise<AuthUser | null> {
  const version = dataVersion();
  const known = users.get(id);
  if (known && known.version === version && Date.now() - known.storedAt < MAX_AGE_MS) return known.user;

  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, fullName: true, createdAt: true },
  });
  if (user) users.set(id, { version, storedAt: Date.now(), user });
  else users.delete(id);
  return user;
}

export const authenticateToken: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = extractTokenFromHeader(c.req.header('authorization'));
  if (!token) return c.json({ error: 'Access token required' }, 401);

  let user: AuthUser | null;
  try {
    // The signature and expiry are checked on every request; only the user row is remembered.
    const decoded = verifyToken(token) as { userId: string };
    user = await findUser(decoded.userId);
  } catch (error) {
    console.error('Auth middleware error:', error);
    return c.json({ error: 'Invalid token' }, 401);
  }
  if (!user) return c.json({ error: 'Invalid token - user not found' }, 401);

  c.set('user', user);
  return next();
};
