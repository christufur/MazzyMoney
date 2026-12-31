import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Hint } from '@/components/shared/Hint';
import { Input } from '@/components/ui/input';

/** A password field whose text can be shown, so a phone typo is easy to find. */
export const PasswordInput: React.FC<React.ComponentProps<typeof Input>> = (props) => {
  const [shown, setShown] = useState(false);
  const label = shown ? 'Hide password' : 'Show password';

  return (
    <div className="relative">
      <Input {...props} type={shown ? 'text' : 'password'} className="h-11 pr-12 md:h-11 md:text-base" />
      <Hint label={label}>
        <button
          type="button"
          aria-label={label}
          onClick={() => setShown(!shown)}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-md text-muted-foreground hover:text-ink"
        >
          {shown ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
        </button>
      </Hint>
    </div>
  );
};
