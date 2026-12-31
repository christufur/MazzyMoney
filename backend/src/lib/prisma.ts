import { PrismaClient } from '../../prisma/generated/prisma';
import { dataChanged } from './version';

declare const globalThis: { prismaGlobal: PrismaClient } & typeof global;

/** Operations that cannot change a row. Anything else, including a new Prisma method, counts as a write. */
const READS = new Set([
  'findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany',
  'count', 'aggregate', 'groupBy', '$queryRaw',
]);

function createClient(): PrismaClient {
  const extended = new PrismaClient().$extends({
    query: {
      async $allOperations({ operation, args, query }) {
        if (READS.has(operation)) return query(args);
        // Before: a read that starts now must not be stored under the old number.
        // After: a read that ran while the write was in flight may have seen the old row.
        dataChanged();
        try {
          return await query(args);
        } finally {
          dataChanged();
        }
      },
    },
  });

  // Rows written inside a transaction only become visible at commit, after the per-operation
  // signal above, so the commit itself has to signal too.
  return new Proxy(extended as unknown as PrismaClient, {
    get(target, key) {
      const value = Reflect.get(target, key, target);
      if (key !== '$transaction') return value;
      return async (...args: unknown[]) => {
        try {
          return await (value as (...a: unknown[]) => Promise<unknown>).apply(target, args);
        } finally {
          dataChanged();
        }
      };
    },
  });
}

// Reuse the client across `bun --watch` reloads.
export const prisma = globalThis.prismaGlobal || createClient();
