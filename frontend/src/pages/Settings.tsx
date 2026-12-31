import React, { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import SidebarLayout from '../components/layout/SidebarLayout';
import { api } from '../services/api';
import { FieldError } from '@/components/shared/FieldError';
import { ErrorBanner } from '@/components/shared/ErrorBanner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { moneyWhole } from '@/lib/money';

/**
 * Notification settings (plan E2). Pushes leave this server through a self-hosted ntfy
 * instance; the topic is the address the household's phones subscribe to, so it is the
 * one field that must be easy to copy onto a phone and hard to guess.
 */

export interface NotificationSettings {
  ntfyTopic: string | null;
  notifyLargeOver: number | null;
  notifyLowBalance: number | null;
  notifyBills: boolean;
  notifyWeekly: boolean;
  serverConfigured: boolean;
  /** The ntfy address a phone uses; null when the server does not state it. */
  serverUrl: string | null;
}

export interface TestResult {
  sent: boolean;
  reason?: string;
}

/** The reason phrases the server can answer with, as something the owner can act on. */
const REASON_TEXT: Record<string, string> = {
  'not-configured': 'This server has no NTFY_URL yet, so nothing can be sent.',
  'no-topic': 'Add a topic and save before sending a test.',
  duplicate: 'This notification was already sent.',
  'send-failed': 'The ntfy server did not accept the push. Check that it is running.',
  error: 'The push could not be sent. Check the server logs.',
};

/** Kept in the page: `services/api.ts` is shared with other agents right now. */
const notificationAPI = {
  get: async (): Promise<NotificationSettings> => {
    const response = await api.get('/api/settings/notifications');
    return response.data;
  },

  save: async (changes: Partial<NotificationSettings>): Promise<NotificationSettings> => {
    const response = await api.put('/api/settings/notifications', changes);
    return response.data;
  },

  test: async (): Promise<TestResult> => {
    const response = await api.post('/api/settings/notifications/test');
    return response.data;
  },
};

const TOPIC_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const TOPIC_BODY_LENGTH = 12;

/** `mazzy-` plus twelve random characters: the shape ntfy topics like and people can read out. */
const generateTopic = (): string => {
  const bytes = new Uint8Array(TOPIC_BODY_LENGTH);

  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    // Only reachable on an old runtime; the topic still needs to be unguessable enough
    // to keep a household's pushes off a shared server.
    for (let index = 0; index < bytes.length; index++) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  const body = Array.from(bytes, (byte) => TOPIC_ALPHABET[byte % TOPIC_ALPHABET.length]).join('');
  return `mazzy-${body}`;
};

/** '' is off (null). `undefined` is not an amount. */
const parseAmount = (text: string): number | null | undefined => {
  if (text.trim() === '') return null;
  const amount = Number(text);
  return Number.isFinite(amount) && amount >= 0 ? amount : undefined;
};

/** A wrong value, by the id of its field: the message shows under that field. */
interface FieldProblem {
  id: string;
  text: string;
}

const AmountField: React.FC<{
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** What happens at this amount, and what an empty field means. */
  on: (amount: string) => string;
  off: string;
  error?: string;
}> = ({ id, label, value, onChange, on, off, error }) => {
  const amount = parseAmount(value);
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative w-full sm:max-w-[11rem]">
        <span
          aria-hidden
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"
        >
          $
        </span>
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          placeholder="Off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="pl-7 tabular-nums"
          aria-invalid={Boolean(error)}
        />
      </div>
      <FieldError message={error} />
      <p className="text-xs text-muted-foreground">{typeof amount === 'number' ? on(moneyWhole(amount)) : off}</p>
    </div>
  );
};

const SwitchRow: React.FC<{
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}> = ({ id, label, description, checked, onChange }) => (
  <div className="flex items-start justify-between gap-4 border-t border-rule pt-5">
    <div className="min-w-0 space-y-1">
      <Label htmlFor={id} className="text-base font-medium text-ink">
        {label}
      </Label>
      <p className="text-xs text-muted-foreground">{description}</p>
    </div>
    <Checkbox id={id} checked={checked} onCheckedChange={(next) => onChange(next === true)} className="relative mt-1 shrink-0 after:absolute after:-inset-3" />
  </div>
);

const Settings: React.FC = () => {
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [topic, setTopic] = useState('');
  const [largeOver, setLargeOver] = useState('');
  const [lowBalance, setLowBalance] = useState('');
  const [bills, setBills] = useState(false);
  const [weekly, setWeekly] = useState(true);

  const [formError, setFormError] = useState<string | null>(null);
  const [fieldProblem, setFieldProblem] = useState<FieldProblem | null>(null);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const applySettings = useCallback((next: NotificationSettings) => {
    setSettings(next);
    setTopic(next.ntfyTopic ?? '');
    setLargeOver(next.notifyLargeOver === null ? '' : String(next.notifyLargeOver));
    setLowBalance(next.notifyLowBalance === null ? '' : String(next.notifyLowBalance));
    setBills(next.notifyBills);
    setWeekly(next.notifyWeekly);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      applySettings(await notificationAPI.get());
    } catch (err: any) {
      setLoadError(
        err.response?.data?.error ||
          'Could not load your notification settings. Check that the server is running, then try again.'
      );
    } finally {
      setLoading(false);
    }
  }, [applySettings]);

  useEffect(() => {
    load();
  }, [load]);

  const errorFor = (id: string) => (fieldProblem?.id === id ? fieldProblem.text : undefined);

  const findProblem = (form: HTMLFormElement): FieldProblem | null => {
    if (topic.trim() !== '' && !/^[A-Za-z0-9_-]{1,64}$/.test(topic.trim())) {
      return { id: 'ntfy-topic', text: 'A topic is 1 to 64 characters: letters, numbers, dash and underscore.' };
    }
    // The browser gives '' for text that is not a number, which would save as "off".
    const isWrong = (id: string, value: string) =>
      (form.elements.namedItem(id) as HTMLInputElement).validity.badInput || parseAmount(value) === undefined;
    const wrong = isWrong('ntfy-large-over', largeOver)
      ? 'ntfy-large-over'
      : isWrong('ntfy-low-balance', lowBalance)
        ? 'ntfy-low-balance'
        : null;
    return wrong ? { id: wrong, text: 'Enter an amount of 0 or more, or leave it empty.' } : null;
  };

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const problem = findProblem(event.currentTarget);
    setFieldProblem(problem);
    if (problem) {
      document.getElementById(problem.id)?.focus();
      return;
    }

    try {
      setSaving(true);
      applySettings(
        await notificationAPI.save({
          ntfyTopic: topic.trim() || null,
          notifyLargeOver: parseAmount(largeOver),
          notifyLowBalance: parseAmount(lowBalance),
          notifyBills: bills,
          notifyWeekly: weekly,
        })
      );
      toast.success('Notification settings saved.');
    } catch (err: any) {
      setFormError(err.response?.data?.error || 'Could not save these settings. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setFormError(null);
    try {
      setTesting(true);
      const result = await notificationAPI.test();
      if (result.sent) {
        toast.success('Test push sent. Check your phone.');
      } else {
        const reason = (result.reason && REASON_TEXT[result.reason]) || REASON_TEXT.error;
        setFormError(reason);
      }
    } catch (err: any) {
      setFormError(err.response?.data?.error || 'Could not send a test push. Try again.');
    } finally {
      setTesting(false);
    }
  };

  const serverConfigured = settings?.serverConfigured ?? true;

  return (
    <SidebarLayout title="Settings">
      {loadError && <ErrorBanner className="mb-4 md:mb-6" message={loadError} onAction={load} />}

      <div className="grid grid-cols-1 gap-4 md:gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <section aria-label="Notifications" className="sheet p-4 md:p-6">
          <div className="pb-4 border-b border-rule md:pb-5">
            <h2 className="section-label">Notifications</h2>
            <p className="mt-1 text-base text-muted-foreground">
              Pushes go to your phone through ntfy, on your own server.
            </p>
          </div>

          {loading && !settings ? (
            <div className="mt-5 space-y-5" aria-busy="true">
              <span className="sr-only">Loading notification settings</span>
              <div className="space-y-2">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-11 w-full md:h-9" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-4 w-44" />
                <Skeleton className="h-11 w-40 md:h-9" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-3.5 w-3/4" />
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSave}
              onChange={() => {
                setFormError(null);
                setFieldProblem(null);
              }}
              onBlur={(event) => {
                const problem = findProblem(event.currentTarget);
                if (problem) setFieldProblem(problem);
              }}
              noValidate
              className="mt-5"
            >
              {!serverConfigured && (
                <p className="mb-5 rounded-md bg-canvas px-4 py-3 text-sm text-muted-foreground">
                  Notifications are not set up on this server yet. The person who runs it sets NTFY_URL.
                </p>
              )}

              <div className="space-y-5">
                <div className="space-y-1.5">
                  <Label htmlFor="ntfy-topic">Topic</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="ntfy-topic"
                      value={topic}
                      maxLength={64}
                      autoComplete="off"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder="mazzy-household"
                      onChange={(event) => setTopic(event.target.value)}
                      aria-invalid={fieldProblem?.id === 'ntfy-topic'}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setTopic(generateTopic());
                        setFieldProblem(null);
                      }}
                      className="shrink-0"
                    >
                      Generate
                    </Button>
                  </div>
                  <FieldError message={errorFor('ntfy-topic')} />
                  <p className="text-xs text-muted-foreground">
                    The topic is the address your phones listen on. Anyone who knows it can read
                    your pushes, so treat it like a password.
                  </p>
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <AmountField
                    id="ntfy-large-over"
                    label="Tell me about charges over"
                    value={largeOver}
                    onChange={setLargeOver}
                    error={errorFor('ntfy-large-over')}
                    on={(amount) => `A push for any single charge over ${amount}.`}
                    off="Leave it empty to stop the large charge pushes."
                  />
                  <AmountField
                    id="ntfy-low-balance"
                    label="Tell me when a balance is under"
                    value={lowBalance}
                    onChange={setLowBalance}
                    error={errorFor('ntfy-low-balance')}
                    on={(amount) => `A push when checking or savings drops under ${amount}.`}
                    off="Leave it empty to stop the low balance pushes."
                  />
                </div>

                <SwitchRow
                  id="ntfy-bills"
                  label="Bills due soon"
                  description="One push two days before a repeating bill, with your balance if it is recent."
                  checked={bills}
                  onChange={setBills}
                />
                <SwitchRow
                  id="ntfy-weekly"
                  label="Weekly recap"
                  description="One push on Sunday evening: what the week cost, what the month has saved, and what still needs review."
                  checked={weekly}
                  onChange={setWeekly}
                />
              </div>

              {formError && (
                <p
                  role="alert"
                  className="mt-5 rounded-md bg-negative-tint px-3.5 py-2.5 text-sm text-negative"
                >
                  {formError}
                </p>
              )}

              <div className="mt-6 flex flex-col gap-2.5 md:flex-row md:items-center">
                <Button type="submit" disabled={saving} className="w-full md:w-auto">
                  {saving ? 'Saving…' : 'Save'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleTest}
                  disabled={testing}
                  className="w-full md:w-auto"
                >
                  {testing ? 'Sending…' : 'Send a test'}
                </Button>
              </div>
            </form>
          )}
        </section>

        {serverConfigured && (
          <section aria-label="How to get the pushes" className="sheet p-4 md:p-6">
            <h2 className="section-label">How to get the pushes</h2>
            <ol className="mt-3 list-decimal space-y-2.5 pl-5 text-base leading-relaxed text-ink marker:text-muted-foreground">
              <li>Install the ntfy app on your phone (iOS or Android).</li>
              <li>
                {settings?.serverUrl ? (
                  <>
                    Add this server:{' '}
                    <span className="mt-0.5 block break-words text-sm font-medium text-ink">{settings.serverUrl}</span>
                  </>
                ) : (
                  'Add the ntfy server. Ask the person who runs this server for its address (NTFY_PUBLIC_URL).'
                )}
              </li>
              <li>Subscribe to the topic above, spelled exactly as it is saved.</li>
              <li>Send a test and check that the push arrives.</li>
            </ol>
            <p className="mt-4 text-sm text-muted-foreground">
              Your phone has to be on the tailnet for this address to answer, which is the same
              network the app already uses.
            </p>
          </section>
        )}
      </div>
    </SidebarLayout>
  );
};

export default Settings;
