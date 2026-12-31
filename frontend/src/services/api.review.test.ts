import { afterEach, expect, it, vi } from 'vitest';
import { api, transactionAPI } from './api';
import { onReviewCountChange } from '../lib/reviewCount';

afterEach(() => vi.restoreAllMocks());

it('collects unreviewed ids from every page with the same filters', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async (_url: string, config: any) => ({
    data: {
      transactions: [{ id: `t-${config.params.page}` }],
      pagination: { hasNext: config.params.page < 3 },
    },
  }) as any);

  expect(await transactionAPI.getUnreviewedIds({ search: 'shop', page: 2, limit: 50 })).toEqual(['t-1', 't-2', 't-3']);
  expect(get).toHaveBeenLastCalledWith('/api/transactions', {
    params: { search: 'shop', reviewed: false, page: 3, limit: 200 },
  });
});

it('saves in batches the server accepts and tells the menu badge', async () => {
  const put = vi.spyOn(api, 'put').mockResolvedValue({ data: { updated: 1 } } as any);
  const heard = vi.fn();
  const stop = onReviewCountChange(heard);

  await transactionAPI.setReviewed(Array.from({ length: 1201 }, (_, i) => String(i)), true);
  stop();

  expect(put.mock.calls.map(([, body]: any) => body.ids.length)).toEqual([500, 500, 201]);
  expect(heard).toHaveBeenCalledTimes(3);
});
