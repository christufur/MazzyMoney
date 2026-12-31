import React, { useEffect, useState } from 'react';
import { transactionAPI } from '../../services/api';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

interface TransactionNotesProps {
  transactionId: string;
  /** The saved note from the row. */
  initialNotes?: string;
  onUpdate: (notes: string) => void;
  /** Controlled from the parent so the trigger can sit where the layout puts it. */
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  compact?: boolean;
  className?: string;
}

/**
 * The note on a transaction: the saved line, or the small editor while it is open.
 * On desktop table rows the trigger sits on the name line so a row without a note
 * stays one line tall.
 */
export const TransactionNotes: React.FC<TransactionNotesProps> = ({
  transactionId,
  initialNotes = '',
  onUpdate,
  editing,
  onEditingChange,
  compact = false,
  className,
}) => {
  const [draft, setDraft] = useState(initialNotes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Opening the editor always starts from what is saved, not from an abandoned draft.
  useEffect(() => {
    if (editing) {
      setDraft(initialNotes);
      setError(null);
    }
    // `initialNotes` is read when the editor opens; a save updates it through `onUpdate`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, transactionId]);

  if (!editing) {
    if (!initialNotes) return null;
    return (
      <span
        className={cn(
          'block min-w-0 whitespace-pre-wrap break-words text-muted-foreground',
          compact ? 'text-xs' : 'text-sm',
          className
        )}
      >
        {initialNotes}
      </span>
    );
  }

  const save = async () => {
    try {
      setSaving(true);
      setError(null);
      await transactionAPI.updateNotes(transactionId, draft);
      onUpdate(draft);
      onEditingChange(false);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Could not save the note. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <span className={cn('block w-full space-y-2', compact && 'max-w-md', className)}>
      <Textarea
        value={draft}
        onChange={event => setDraft(event.target.value)}
        placeholder="What should you remember about this?"
        aria-label="Note"
        rows={compact ? 2 : 3}
        maxLength={500}
        aria-invalid={Boolean(error)}
        className="min-h-0 resize-none text-sm"
      />

      {error && <span className="block text-xs text-negative">{error}</span>}

      <span className="flex items-center gap-2">
        <Button size={compact ? 'xs' : 'sm'} onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
        <Button
          size={compact ? 'xs' : 'sm'}
          variant="ghost"
          disabled={saving}
          onClick={() => {
            setDraft(initialNotes);
            setError(null);
            onEditingChange(false);
          }}
        >
          Cancel
        </Button>
      </span>
    </span>
  );
};
