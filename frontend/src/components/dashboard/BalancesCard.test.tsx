import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import type { NetWorthAccount } from '@/services/api';
import { BalancesCard } from './BalancesCard';

vi.mock('@/lib/logos', () => ({ useLogoUrl: () => null }));

const account = (over: Partial<NetWorthAccount>): NetWorthAccount => ({
  id: 'chk', name: 'Checking', type: 'depository', isManual: false, isLiability: false, mask: '4821',
  institutionName: 'First Bank', balance: 900, availableBalance: 850, lastSyncAt: new Date().toISOString(),
  needsLogin: false, ...over,
});
const show = (accounts: NetWorthAccount[]) =>
  render(<MemoryRouter><BalancesCard loading={false} accounts={accounts} syncing={false} /></MemoryRouter>);

it('shows what can be spent, then what a card owes, and links to the charges', () => {
  show([
    account({ id: 'cc', name: 'Card', type: 'credit', isLiability: true, balance: 120, availableBalance: 4880 }),
    account({}),
    account({ id: 'car', name: 'Car', type: 'vehicle', isManual: true }),
  ]);
  const [checking, card, ...rest] = screen.getAllByRole('listitem');
  expect(rest).toHaveLength(0);
  expect(checking).toHaveTextContent('$850.00available');
  expect(within(checking).getByRole('link')).toHaveAttribute('href', '/transactions?account=chk');
  expect(card).toHaveTextContent('$4,880.00 available credit$120.00owed');
  expect(screen.getByText('Updated just now')).toBeInTheDocument();
});

it('says when a balance is old because the bank wants a login', () => {
  show([account({ needsLogin: true, lastSyncAt: '2020-12-28T12:00:00Z' })]);
  expect(screen.getByText('Old balance, from Dec 28')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Reconnect First Bank' })).toHaveAttribute('href', '/connections');
});

it('keeps a long list short until asked', () => {
  show(Array.from({ length: 7 }, (_, i) => account({ id: `a${i}` })));
  expect(screen.getAllByRole('listitem')).toHaveLength(5);
  fireEvent.click(screen.getByRole('button', { name: 'Show all 7 accounts' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(7);
});
