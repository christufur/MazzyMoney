// Times a first bank sync, a replay of the same data, and a login. Plaid is faked; nothing leaves this machine.
//   bun bench/writes.ts [server root]
import path from 'node:path';
if (!/\/mazzy_bench_test(\?|$)/.test(process.env.DATABASE_URL ?? '')) throw new Error('Refusing: not mazzy_bench_test');
const src = path.join(process.argv[2] ?? path.resolve(import.meta.dir, '..'), 'src');
const { plaidClient } = await import(`${src}/lib/plaid`);
const { prisma } = await import(`${src}/lib/prisma`);
const { TransactionSyncService } = await import(`${src}/services/transactionSyncService`);
const { registerUser, loginUser } = await import(`${src}/services/authService`);
console.log = () => {};
const N = Number(process.env.BENCH_SYNC ?? 5000);
process.env.INVITE_CODE = 'x';
await prisma.user.deleteMany({ where: { email: 'sync@example.test' } });
const { user } = await registerUser('sync@example.test', 'correct horse', 'Sync', 'x');
const item = await prisma.plaidItem.create({ data: { userId: user.id, accessToken: 't', itemId: `bench-${Date.now()}`, institutionId: 'i', institutionName: 'Bank' } });
const added = Array.from({ length: N }, (_, i) => ({
  transaction_id: `sync-${i}`, account_id: 'acc', amount: (i % 900) / 7, date: new Date(Date.now() - (i % 700) * 864e5).toISOString().slice(0, 10),
  name: `POS PURCHASE ${i % 300}`, merchant_name: i % 3 ? `Shop ${i % 300}` : null, pending: false,
  personal_finance_category: { primary: 'GENERAL_MERCHANDISE', detailed: null },
}));
Object.assign(plaidClient, {
  accountsGet: async () => ({ data: { accounts: [{ account_id: 'acc', name: 'Checking', type: 'depository', subtype: 'checking', balances: { current: 1 } }] } }),
  transactionsSync: async ({ cursor }: any) => {
    const from = Number(cursor ?? 0);
    return { data: { added: added.slice(from, from + 500), modified: [], removed: [], next_cursor: String(from + 500), has_more: from + 500 < N } };
  },
});
const time = async (fn: () => Promise<unknown>) => { const t = performance.now(); const result = await fn(); return [Math.round(performance.now() - t), result]; };
const [first, firstResult] = await time(() => TransactionSyncService.syncItem(item.id));
await prisma.plaidItem.update({ where: { id: item.id }, data: { cursor: null } });
const [replay] = await time(() => TransactionSyncService.syncItem(item.id));
// Longest the server could not answer anyone while 8 people log in at once.
let blocked = 0, last = performance.now();
const tick = setInterval(() => { const now = performance.now(); blocked = Math.max(blocked, now - last); last = now; }, 1);
await Bun.sleep(20); blocked = 0; last = performance.now();
const [logins] = await time(() => Promise.all(Array.from({ length: 8 }, () => loginUser('sync@example.test', 'correct horse'))));
await Bun.sleep(5); clearInterval(tick);
const rows = await prisma.transaction.findMany({ where: { userId: user.id }, orderBy: { plaidTransactionId: 'asc' }, omit: { id: true, userId: true, accountId: true, createdAt: true, updatedAt: true } });
process.stdout.write(JSON.stringify({ transactions: N, firstSyncMs: first, replayMs: replay, firstResult, eightLoginsMs: logins, longestFreezeMs: Math.round(blocked), storedRowsHash: Bun.hash(JSON.stringify(rows)).toString(36), rows: rows.length }) + '\n');
await prisma.user.delete({ where: { id: user.id } });
process.exit(0);
