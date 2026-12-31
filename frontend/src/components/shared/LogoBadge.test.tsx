import { fireEvent, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Landmark, ShoppingBag } from 'lucide-react';
import { LogoBadge } from './LogoBadge';
import { logosAPI } from '@/services/api';

vi.mock('@/services/api', () => ({
  logosAPI: {
    getAll: vi.fn(),
  },
}));

// Logos are kept for one signed-in person, so each test is another person.
let person = 0;
const signIn = () => localStorage.setItem('authToken', `token-${++person}`);

beforeEach(() => {
  signIn();
  vi.mocked(logosAPI.getAll).mockReset();
});

describe('LogoBadge', () => {
  it('falls back to IconBadge while loading and when no logo exists', async () => {
    let resolveLogos!: (value: { merchants: Record<string, string>; institutions: Record<string, string> }) => void;
    vi.mocked(logosAPI.getAll).mockReturnValue(
      new Promise((resolve) => {
        resolveLogos = resolve;
      })
    );

    const { container } = render(
      <LogoBadge name="Local Bakery" kind="merchant" icon={ShoppingBag} hue="amber" />
    );

    // While loading, the category icon shows and no img is rendered.
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
    expect(container.querySelector('.cat-icon')).not.toBeNull();

    resolveLogos({ merchants: { Netflix: 'https://cdn.example.com/netflix.png' }, institutions: {} });

    await waitFor(() => {
      expect(logosAPI.getAll).toHaveBeenCalledTimes(1);
    });
    // Still falls back because Local Bakery has no logo.
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  it('shows the logo image when one exists for a merchant or institution', async () => {
    vi.mocked(logosAPI.getAll).mockResolvedValue({
      merchants: { Netflix: 'https://cdn.example.com/netflix.png' },
      institutions: { 'First Harbor': 'data:image/png;base64,iVBORw0KGgo=' },
    });

    const { container } = render(
      <>
        <LogoBadge name="Netflix" kind="merchant" icon={ShoppingBag} hue="violet" />
        <LogoBadge name="First Harbor" kind="institution" icon={Landmark} hue="blue" size="sm" />
      </>
    );

    await waitFor(() => {
      expect(container.querySelectorAll('img')).toHaveLength(2);
    });

    const [merchantImg, bankImg] = Array.from(container.querySelectorAll('img'));
    expect(merchantImg.getAttribute('src')).toBe('https://cdn.example.com/netflix.png');
    expect(merchantImg.getAttribute('alt')).toBe('');
    expect(merchantImg.getAttribute('loading')).toBe('lazy');
    expect(merchantImg.getAttribute('decoding')).toBe('async');
    expect(merchantImg.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(merchantImg.parentElement?.className).toContain('bg-white');
    expect(merchantImg.parentElement?.className).toContain('border-rule');
    expect(merchantImg.parentElement?.className).toContain('rounded-full');

    expect(bankImg.getAttribute('src')).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(bankImg.parentElement?.className).toContain('size-7');
  });

  it('falls back to IconBadge when the logo image fails to load', async () => {
    vi.mocked(logosAPI.getAll).mockResolvedValue({
      merchants: { BrokenShop: 'https://cdn.example.com/broken.png' },
      institutions: {},
    });

    const { container } = render(
      <LogoBadge name="BrokenShop" kind="merchant" icon={ShoppingBag} hue="violet" />
    );

    const img = await waitFor(() => {
      const el = container.querySelector('img');
      expect(el).not.toBeNull();
      return el!;
    });

    fireEvent.error(img);

    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg')).not.toBeNull();
    expect(container.querySelector('.cat-icon')).not.toBeNull();
  });

  it('fetches logos only once across many badges in the same session', async () => {
    vi.mocked(logosAPI.getAll).mockResolvedValue({
      merchants: {
        Netflix: 'https://cdn.example.com/netflix.png',
        Spotify: 'https://cdn.example.com/spotify.png',
        Target: 'https://cdn.example.com/target.png',
      },
      institutions: {},
    });

    const { container } = render(
      <div>
        <LogoBadge name="Netflix" kind="merchant" icon={ShoppingBag} hue="violet" />
        <LogoBadge name="Spotify" kind="merchant" icon={ShoppingBag} hue="green" />
        <LogoBadge name="Target" kind="merchant" icon={ShoppingBag} hue="rose" />
        <LogoBadge name="Unknown" kind="merchant" icon={ShoppingBag} hue="slate" />
        <LogoBadge name={null} kind="merchant" icon={ShoppingBag} hue="slate" />
      </div>
    );

    await waitFor(() => {
      expect(container.querySelectorAll('img')).toHaveLength(3);
    });
    expect(logosAPI.getAll).toHaveBeenCalledTimes(1);

    // The next person gets their own logos.
    signIn();
    vi.mocked(logosAPI.getAll).mockResolvedValue({
      merchants: { Netflix: 'https://cdn.example.com/netflix-2.png' },
      institutions: {},
    });

    render(<LogoBadge name="Netflix" kind="merchant" icon={ShoppingBag} hue="violet" />);
    await waitFor(() => {
      expect(logosAPI.getAll).toHaveBeenCalledTimes(2);
    });
  });
});
