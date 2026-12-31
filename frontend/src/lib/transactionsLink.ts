/** A link to the Transactions page with its filters set. The page reads the same names from its address. */
export function transactionsLink(filters: {
  account?: string;
  category?: string;
  search?: string;
  from?: string;
  to?: string;
}): string {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value) as [string, string][]);
  return `/transactions?${query}`;
}
