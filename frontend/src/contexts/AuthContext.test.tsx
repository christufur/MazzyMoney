import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { AuthProvider } from './AuthContext';

it('does not drop the stored user while it starts, so a second tab stays signed in', () => {
  localStorage.setItem('authToken', 'token');
  localStorage.setItem('userData', JSON.stringify({ id: '1', email: 'a@b.co', fullName: 'A' }));
  const remove = vi.spyOn(Storage.prototype, 'removeItem');

  render(<AuthProvider>app</AuthProvider>);

  expect(remove).not.toHaveBeenCalledWith('userData');
  remove.mockRestore();
  localStorage.clear();
});
