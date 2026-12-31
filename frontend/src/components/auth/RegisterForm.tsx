import React, { useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { PasswordInput } from './PasswordInput';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const SHORT_PASSWORD = 'Use a password with at least 8 characters.';

export const RegisterForm: React.FC = () => {
  const [formData, setFormData] = useState({ fullName: '', email: '', password: '', inviteCode: '' });
  const [error, setError] = useState('');
  const { register, loading } = useAuth();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    if (error) setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const fullName = formData.fullName.trim();
    const email = formData.email.trim();
    const inviteCode = formData.inviteCode.trim();
    if (!email || !formData.password || !fullName) {
      setError('Fill in your name, email, and a password.');
      return;
    }
    if (formData.password.length < 8) {
      setError(SHORT_PASSWORD);
      return;
    }
    try {
      await register(email, formData.password, fullName, inviteCode || undefined);
    } catch (err: any) {
      const code = err.response?.data?.error;
      setError(
        code === 'Invite code required'
          ? 'This server needs an invite code. Ask the person who set it up.'
          : code === 'User already exists'
            ? 'An account with this email already exists. Sign in instead.'
            : code || 'Could not create the account. Try again.'
      );
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {error && (
        <p role="alert" className="rounded-md bg-negative-tint px-3.5 py-2.5 text-sm text-negative">
          {error}
        </p>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="fullName">Name</Label>
        <Input
          id="fullName"
          name="fullName"
          type="text"
          autoComplete="name"
          autoCapitalize="words"
          value={formData.fullName}
          onChange={handleChange}
          className="h-11 md:h-11 md:text-base"
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="you@example.com"
          value={formData.email}
          onChange={handleChange}
          className="h-11 md:h-11 md:text-base"
          required
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">Password</Label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          minLength={8}
          value={formData.password}
          onChange={handleChange}
          onBlur={() => formData.password && formData.password.length < 8 && setError(SHORT_PASSWORD)}
          required
        />
        <p className="text-xs text-muted-foreground">At least 8 characters.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="inviteCode">Invite code</Label>
        <Input
          id="inviteCode"
          name="inviteCode"
          type="text"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Optional"
          value={formData.inviteCode}
          onChange={handleChange}
          className="h-11 md:h-11 md:text-base"
        />
        <p className="text-xs text-muted-foreground">
          Not needed for the first account on this server.
        </p>
      </div>
      <Button type="submit" disabled={loading} size="lg" className="mt-1 w-full">
        {loading ? 'Creating account…' : 'Create account'}
      </Button>
    </form>
  );
};
