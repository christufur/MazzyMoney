import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it } from 'vitest';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

const Page = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>New budget</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>New budget</DialogTitle>
        </DialogContent>
      </Dialog>
    </>
  );
};

it('gives the focus back to the button that opened a dialog from state', async () => {
  render(<Page />);
  const opener = screen.getByRole('button', { name: 'New budget' });
  opener.focus();
  fireEvent.click(opener);
  fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' });
  await waitFor(() => expect(opener).toHaveFocus());
});
