import type { TransactionListParams } from '../../services/api';
import { shortDay } from './transaction';

export type Tab = 'all' | 'review';
export type DateRange = '30' | '90' | '365' | 'all';
export type TypeFilter = 'all' | 'income' | 'expense';

export interface TransactionFiltersState {
  tab: Tab;
  page: number;
  search: string;
  category: string;
  accountId: string;
  dateRange: DateRange;
  from: string | null;
  to: string | null;
  type: TypeFilter;
}

const VALID_RANGES = new Set<DateRange>(['30', '90', '365', 'all']);
const VALID_TYPES = new Set<TypeFilter>(['income', 'expense']);

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Validates a YYYY-MM-DD string against the real calendar so bad dates like 2026-02-30 are ignored. */
export const parseIsoDate = (value: string | null): string | null => {
  if (!value || !ISO_DATE_RE.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return value;
};

/** Reads all transaction list filters from the URL, ignoring invalid values. */
export const parseTransactionFilters = (params: URLSearchParams): TransactionFiltersState => {
  const tab: Tab = params.get('tab') === 'review' ? 'review' : 'all';

  const rawPage = Number(params.get('page'));
  const page = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;

  const search = params.get('search')?.trim() ?? '';
  const rawCategory = params.get('category')?.trim() ?? '';
  const category = rawCategory && rawCategory !== 'all' ? rawCategory : 'all';

  const rawAccount = params.get('account')?.trim() ?? '';
  const accountId = rawAccount && rawAccount !== 'all' ? rawAccount : 'all';

  const rawType = params.get('type') as TypeFilter | null;
  const type: TypeFilter = rawType && VALID_TYPES.has(rawType) ? rawType : 'all';

  const rawRange = params.get('range') as DateRange | null;
  const dateRange: DateRange = rawRange && VALID_RANGES.has(rawRange) ? rawRange : '90';

  let from = parseIsoDate(params.get('from'));
  let to = parseIsoDate(params.get('to'));
  if (from && to && from > to) {
    from = null;
    to = null;
  }

  return { tab, page, search, category, accountId, dateRange, from, to, type };
};

/** "Today minus N days" as a plain date, in UTC so the browser's zone cannot shift it. */
export const dateFromForRange = (range: DateRange): string | undefined => {
  if (range === 'all') return undefined;
  const cutoff = new Date();
  cutoff.setUTCDate(cutoff.getUTCDate() - Number(range));
  return cutoff.toISOString().slice(0, 10);
};

/** Builds API query params from parsed URL filters; custom from/to wins over range. */
export const toApiParams = (
  filters: TransactionFiltersState,
  limit: number
): TransactionListParams => {
  const next: TransactionListParams = { page: filters.page, limit };

  if (filters.tab === 'review') next.reviewed = false;
  if (filters.search) next.search = filters.search;
  if (filters.category !== 'all') next.category = filters.category;
  if (filters.accountId !== 'all') next.accountId = filters.accountId;
  if (filters.type !== 'all') next.type = filters.type;

  if (filters.from || filters.to) {
    if (filters.from) next.dateFrom = filters.from;
    if (filters.to) next.dateTo = filters.to;
  } else {
    const dateFrom = dateFromForRange(filters.dateRange);
    if (dateFrom) next.dateFrom = dateFrom;
  }

  return next;
};

/** Readable label for a custom from/to range, e.g. "Dec 1 to Dec 31". */
export const customRangeLabel = (from: string | null, to: string | null): string | null => {
  if (from && to) {
    return from === to ? shortDay(from) : `${shortDay(from)} to ${shortDay(to)}`;
  }
  if (from) return `From ${shortDay(from)}`;
  if (to) return `Through ${shortDay(to)}`;
  return null;
};

/** Human label for the active period, shown in the Summary card and Date select. */
export const periodLabelFor = (filters: TransactionFiltersState): string => {
  const custom = customRangeLabel(filters.from, filters.to);
  if (custom) return custom;
  if (filters.dateRange === '30') return 'Last 30 days';
  if (filters.dateRange === '365') return 'Last 365 days';
  if (filters.dateRange === 'all') return 'All time';
  return 'Last 90 days';
};

/** Default 90-day range is not counted; custom from/to counts as one active filter. */
export const activeFilterCountOf = (filters: TransactionFiltersState): number => {
  const hasCustomDate = Boolean(filters.from || filters.to);
  return (
    (filters.category !== 'all' ? 1 : 0) +
    (filters.accountId !== 'all' ? 1 : 0) +
    (hasCustomDate || filters.dateRange !== '90' ? 1 : 0) +
    (filters.type !== 'all' ? 1 : 0)
  );
};
