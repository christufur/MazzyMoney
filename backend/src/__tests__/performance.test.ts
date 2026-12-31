// The speed-ups must never change an answer: what the cache may serve, who it may serve it to,
// how sync batches are cut, and passwords hashed by the previous library.
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { app } from '../index';
import { prisma } from '../lib/prisma';
import { batches } from '../services/transactionSyncService';
import { loginUser } from '../services/authService';
import { monthsAgo } from '../services/analyticsService';
import { generateToken } from '../services/jwtService';

const run = `perf-${Date.now()}`;
const users: string[] = [];
let accountId = '';

const get = (user: string, path: string, headers: Record<string, string> = {}) =>
  app.request(path, { headers: { authorization: `Bearer ${generateToken(user)}`, ...headers } });
const count = async (user: string) => (await (await get(user, '/api/transactions')).json()).pagination.totalCount;
const row = (name: string) => ({ userId: users[0], accountId, name, amount: 5, date: new Date() });

beforeAll(async () => {
  for (const n of [1, 2]) {
    const user = await prisma.user.create({
      data: { email: `${run}-${n}@example.test`, fullName: 'P', passwordHash: 'x' },
    });
    users.push(user.id);
  }
  const account = await prisma.account.create({
    data: { userId: users[0], name: 'A', type: 'depository', subtype: 'checking' },
  });
  accountId = account.id;
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: users } } });
});

describe('response cache', () => {
  it('shows a write on the very next read', async () => {
    expect(await count(users[0])).toBe(0);
    await prisma.transaction.create({ data: row('one') });
    expect(await count(users[0])).toBe(1);
    await prisma.transaction.updateMany({ where: { userId: users[0] }, data: { hidden: true } });
    expect(await count(users[0])).toBe(0);
    await prisma.transaction.deleteMany({ where: { userId: users[0] } });
  });

  it('does not keep the old answer when a read happens inside an open transaction', async () => {
    await prisma.$transaction(async (tx) => {
      await tx.transaction.create({ data: row('uncommitted') });
      // Runs on another connection: not committed yet, so the honest answer is still 0.
      expect(await count(users[0])).toBe(0);
    });
    expect(await count(users[0])).toBe(1);
    await prisma.transaction.deleteMany({ where: { userId: users[0] } });
  });

  it('never serves one user the other user\'s data', async () => {
    await prisma.transaction.create({ data: row('private') });
    expect(await count(users[0])).toBe(1);
    expect(await count(users[1])).toBe(0);
    await prisma.transaction.deleteMany({ where: { userId: users[0] } });
  });

  it('stops accepting a deleted user at once', async () => {
    const user = await prisma.user.create({ data: { email: `${run}-gone@example.test`, fullName: 'G', passwordHash: 'x' } });
    expect((await get(user.id, '/api/auth/me')).status).toBe(200);
    await prisma.user.delete({ where: { id: user.id } });
    expect((await get(user.id, '/api/auth/me')).status).toBe(401);
    expect((await get(user.id, '/api/transactions')).status).toBe(401);
  });

  it('answers an unchanged request with an empty 304, and a changed one in full', async () => {
    const etag = (await get(users[0], '/api/accounts')).headers.get('etag')!;
    const again = await get(users[0], '/api/accounts', { 'if-none-match': etag });
    expect(again.status).toBe(304);
    expect(await again.text()).toBe('');

    await prisma.account.update({ where: { id: accountId }, data: { name: 'Renamed' } });
    expect((await get(users[0], '/api/accounts', { 'if-none-match': etag })).status).toBe(200);
  });

  it('compresses to the same content', async () => {
    await prisma.transaction.createMany({ data: Array.from({ length: 30 }, (_, i) => row(`row ${i}`)) });
    const plain = await (await get(users[0], '/api/transactions')).text();
    const zipped = await get(users[0], '/api/transactions', { 'accept-encoding': 'gzip' });
    expect(zipped.headers.get('content-encoding')).toBe('gzip');
    expect(new TextDecoder().decode(Bun.gunzipSync(await zipped.arrayBuffer()))).toBe(plain);
    await prisma.transaction.deleteMany({ where: { userId: users[0] } });
  });
});

describe('transaction list', () => {
  it('treats % and _ as text, and pages same-day rows without repeats or gaps', async () => {
    await prisma.transaction.createMany({ data: [row('50% off_sale'), row('500 offers'), row('plain'), row('it\'s "quoted" \\ odd')] });
    const names = async (search: string) =>
      (await (await get(users[0], `/api/transactions?search=${encodeURIComponent(search)}`)).json()).transactions.map((t: any) => t.name);
    expect(await names('50% OFF')).toEqual(['50% off_sale']);
    expect(await names('f_s')).toEqual(['50% off_sale']);
    expect(await names('\'s "quoted" \\')).toEqual(['it\'s "quoted" \\ odd']);

    const seen = new Set<string>();
    for (const page of [1, 2, 3, 4]) {
      const body = await (await get(users[0], `/api/transactions?limit=1&page=${page}`)).json();
      seen.add(body.transactions[0].id);
    }
    expect(seen.size).toBe(4);
    await prisma.transaction.deleteMany({ where: { userId: users[0] } });
  });

  it('returns the same fields as the database row', async () => {
    const created = await prisma.transaction.create({
      data: { ...row('full'), notes: 'n', authorizedDate: new Date('2026-01-02'), categories: ['a', 'b'] },
    });
    const { transactions } = await (await get(users[0], '/api/transactions')).json();
    const { account, ...fields } = transactions[0];
    // A column added to the schema but not to the list query fails here.
    expect(fields).toEqual(JSON.parse(JSON.stringify(created)));
    expect(account.id).toBe(accountId);
  });
});

describe('sync batches', () => {
  const tx = (id: string, pending?: string) => ({ transaction_id: id, pending_transaction_id: pending }) as any;
  const cut = (items: any[]) => [...batches(items)].map((batch) => batch.map((t) => t.transaction_id));

  it('starts a new batch when a transaction depends on one already in it', () => {
    expect(cut([tx('a'), tx('b')])).toEqual([['a', 'b']]);
    expect(cut([tx('a'), tx('a')])).toEqual([['a'], ['a']]);
    expect(cut([tx('pending'), tx('posted', 'pending')])).toEqual([['pending'], ['posted']]);
    expect(cut(Array.from({ length: 1001 }, (_, i) => tx(`t${i}`))).map((b) => b.length)).toEqual([500, 500, 1]);
  });
});

describe('passwords hashed by bcryptjs', () => {
  it('still log in, including one longer than bcrypt reads', async () => {
    const cases = [
      ['correct horse', "$2b$10$E9J62XLtieY5LbD4kjuFGeft1esLrisCU8k0wd6/IrBbCbrsUYHFC"],
      ['p\u00e4ss'.repeat(30), "$2b$10$0E48XfTw.UW6NJoH/LCpu.WrXjRoZZcTO.Zk6e4USKRHvYqaMXNki"],
    ];
    for (const [password, passwordHash] of cases) {
      await prisma.user.update({ where: { id: users[0] }, data: { passwordHash } });
      expect((await loginUser(`${run}-1@example.test`, password)).user.id).toBe(users[0]);
      await expect(loginUser(`${run}-1@example.test`, `x${password}`)).rejects.toThrow('Invalid credentials');
    }
  });
});

describe('monthsAgo', () => {
  it('clamps to the shorter month instead of overflowing', () => {
    expect(monthsAgo(1, new Date('2026-12-31T06:00:00Z')).toISOString()).toBe('2026-11-30T00:00:00.000Z');
    expect(monthsAgo(12, new Date('2028-02-29T06:00:00Z')).toISOString()).toBe('2027-02-28T00:00:00.000Z');
    expect(monthsAgo(2, new Date('2026-01-15T06:00:00Z')).toISOString()).toBe('2025-11-15T00:00:00.000Z');
  });
});
