import React from 'react';
import welcome from '@/assets/illustrations/welcome.svg';

interface AuthLayoutProps {
  children: React.ReactNode;
  title: string;
  footer: React.ReactNode;
}

/** The form, and beside it (above it on a phone) a picture of what the app is for. */
export const AuthLayout: React.FC<AuthLayoutProps> = ({ children, title, footer }) => (
  <div className="grid min-h-dvh bg-canvas lg:grid-cols-2">
    <main className="flex flex-col justify-center px-5 py-8 md:py-12">
      <div className="mx-auto w-full max-w-sm">
        <p className="flex items-center gap-3 text-lg font-semibold text-ink">
          <img src="/favicon.svg" alt="" width={44} height={44} className="size-11 rounded-md border border-rule" />
          Mazzy Money
        </p>
        <img src={welcome} alt="" width={172} height={140} className="mx-auto h-24 w-auto md:h-[140px] lg:hidden" />
        <h1 className="mb-6 text-figure font-semibold text-ink lg:mt-10">{title}</h1>
        {children}
        <p className="mt-6 text-sm text-muted-foreground">{footer}</p>
      </div>
    </main>
    <div className="sheet m-4 hidden flex-col items-center justify-center p-12 lg:flex">
      <img src={welcome} alt="" width={640} height={520} className="h-auto w-full max-w-lg" />
      <p className="mt-6 max-w-[36ch] text-center text-lg text-ink">
        See what you spent, what is left, and which bills are next.
      </p>
    </div>
  </div>
);
