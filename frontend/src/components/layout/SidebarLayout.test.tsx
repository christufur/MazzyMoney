import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, Link } from 'react-router-dom';
import { vi, beforeEach, describe, it, expect } from 'vitest';
import type { ReactNode } from 'react';
import SidebarLayout from './SidebarLayout';
import { transactionAPI } from '../../services/api';

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    logout: vi.fn(),
    user: { id: 'u1', email: 'demo@example.test', fullName: 'Demo User' },
  }),
  AuthProvider: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('../../services/api', () => ({
  transactionAPI: {
    getReviewCount: vi.fn(),
    getSyncStatus: vi.fn(),
  },
}));

const LOGIN_TEXT = 'A bank needs you to log in again';

beforeEach(() => {
  vi.mocked(transactionAPI.getReviewCount).mockResolvedValue({ count: 0 });
  vi.mocked(transactionAPI.getSyncStatus).mockReset();
});

function renderLayout() {
  return render(
    <MemoryRouter initialEntries={['/overview']}>
      <Routes>
        <Route
          path="*"
          element={
            <SidebarLayout title="Dashboard">
              <div>Page body</div>
              <Link to="/budgets">Go budgets</Link>
            </SidebarLayout>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

describe('SidebarLayout bank login indicator', () => {
  it('shows the dot on Connections, the More tab, and the More sheet row when status is TOKEN_EXPIRED', async () => {
    vi.mocked(transactionAPI.getSyncStatus).mockResolvedValue({ status: 'TOKEN_EXPIRED' });

    renderLayout();

    await waitFor(() => {
      expect(screen.getAllByText(LOGIN_TEXT)).toHaveLength(2);
    });

    const sidebarConnections = screen.getByRole('link', { name: /Connections/ });
    expect(within(sidebarConnections).getByText(LOGIN_TEXT)).toBeInTheDocument();

    const moreTab = screen.getByRole('button', { name: /More/ });
    expect(within(moreTab).getByText(LOGIN_TEXT)).toBeInTheDocument();

    fireEvent.click(moreTab);

    const dialog = await screen.findByRole('dialog');
    const sheetConnections = within(dialog).getByRole('link', { name: /Connections/ });
    expect(within(sheetConnections).getByText(LOGIN_TEXT)).toBeInTheDocument();
  });

  it('does not show the dot when status is SYNCED', async () => {
    vi.mocked(transactionAPI.getSyncStatus).mockResolvedValue({ status: 'SYNCED' });

    renderLayout();

    await waitFor(() => {
      expect(transactionAPI.getSyncStatus).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText(LOGIN_TEXT)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /More/ }));
    await screen.findByRole('dialog');
    expect(screen.queryByText(LOGIN_TEXT)).not.toBeInTheDocument();
  });

  it('stays quiet when getSyncStatus fails or is missing', async () => {
    vi.mocked(transactionAPI.getSyncStatus).mockRejectedValue(new Error('network error'));

    const { unmount } = renderLayout();

    await waitFor(() => {
      expect(transactionAPI.getSyncStatus).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText(LOGIN_TEXT)).not.toBeInTheDocument();
    unmount();

    const original = transactionAPI.getSyncStatus;
    (transactionAPI as any).getSyncStatus = undefined;
    try {
      renderLayout();
      expect(await screen.findByText('Page body')).toBeInTheDocument();
      expect(screen.queryByText(LOGIN_TEXT)).not.toBeInTheDocument();
    } finally {
      transactionAPI.getSyncStatus = original;
    }
  });

  it('re-checks sync status on navigation', async () => {
    vi.mocked(transactionAPI.getSyncStatus)
      .mockResolvedValueOnce({ status: 'SYNCED' })
      .mockResolvedValueOnce({ status: 'TOKEN_EXPIRED' });

    renderLayout();

    await waitFor(() => {
      expect(transactionAPI.getSyncStatus).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText(LOGIN_TEXT)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: 'Go budgets' }));

    await waitFor(() => {
      expect(transactionAPI.getSyncStatus).toHaveBeenCalledTimes(2);
      expect(screen.getAllByText(LOGIN_TEXT)).toHaveLength(2);
    });
  });
});
