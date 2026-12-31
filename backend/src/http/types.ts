import { Hono } from 'hono';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  createdAt: Date;
}

export type AppEnv = { Variables: { user: AuthUser; body: any } };

/** Every router: `/api/x` and `/api/x/` are the same address. */
export const createRouter = () => new Hono<AppEnv>({ strict: false });
