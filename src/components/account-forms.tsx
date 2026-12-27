'use client';

import { type ReactNode, type SyntheticEvent, useState } from 'react';
import { api, messageOf } from '@/lib/api';
import { newProfile, ProfileFields, type ProfileValue } from './profile-fields';
import { Button, Field, Input, Notice } from './ui';

/** A full page load after signing in, so nothing rendered for the previous visitor survives. */
function useAccountForm(path: string, next: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (event: SyntheticEvent, body: unknown) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(path, { method: 'POST', body });
      window.location.assign(next);
    } catch (caught) {
      setError(messageOf(caught));
      setBusy(false);
    }
  };
  return { busy, error, submit };
}

function Submit({ busy, error, children }: { busy: boolean; error: string | null; children: ReactNode }) {
  return (
    <>
      {error && <Notice>{error}</Notice>}
      <Button type="submit" busy={busy} className="w-full">
        {children}
      </Button>
    </>
  );
}

function Credentials({
  email,
  password,
  isNew,
  onEmail,
  onPassword,
}: {
  email: string;
  password: string;
  isNew: boolean;
  onEmail: (value: string) => void;
  onPassword: (value: string) => void;
}) {
  return (
    <>
      <Field label="Email">
        <Input
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => onEmail(event.target.value)}
        />
      </Field>
      <Field label="Password" hint={isNew ? 'At least 10 characters.' : undefined}>
        <Input
          type="password"
          autoComplete={isNew ? 'new-password' : 'current-password'}
          required
          minLength={isNew ? 10 : undefined}
          value={password}
          onChange={(event) => onPassword(event.target.value)}
        />
      </Field>
    </>
  );
}

function NameField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field label="Your name">
      <Input
        autoComplete="given-name"
        required
        maxLength={60}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

export function GuestForm({ next }: { next: string }) {
  const { busy, error, submit } = useAccountForm('/api/auth/guest', next);
  const [name, setName] = useState('');
  const [profile, setProfile] = useState<ProfileValue>(newProfile());
  return (
    <form className="space-y-5" onSubmit={(event) => submit(event, { name, profile })}>
      <NameField value={name} onChange={setName} />
      <ProfileFields value={profile} onChange={setProfile} />
      <Submit busy={busy} error={error}>
        Start ordering
      </Submit>
    </form>
  );
}

export function SignupForm({ next }: { next: string }) {
  const { busy, error, submit } = useAccountForm('/api/auth/signup', next);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [profile, setProfile] = useState<ProfileValue>(newProfile());
  return (
    <form className="space-y-5" onSubmit={(event) => submit(event, { name, email, password, profile })}>
      <NameField value={name} onChange={setName} />
      <Credentials isNew email={email} password={password} onEmail={setEmail} onPassword={setPassword} />
      <ProfileFields value={profile} onChange={setProfile} />
      <Submit busy={busy} error={error}>
        Create account
      </Submit>
    </form>
  );
}

export function LoginForm({ next }: { next: string }) {
  const { busy, error, submit } = useAccountForm('/api/auth/login', next);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return (
    <form className="space-y-5" onSubmit={(event) => submit(event, { email, password })}>
      <Credentials
        isNew={false}
        email={email}
        password={password}
        onEmail={setEmail}
        onPassword={setPassword}
      />
      <Submit busy={busy} error={error}>
        Log in
      </Submit>
    </form>
  );
}

/** Lets a guest keep everything they have by adding an email and password. */
export function ClaimForm({ initialName }: { initialName: string }) {
  const { busy, error, submit } = useAccountForm('/api/auth/claim', '/settings');
  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return (
    <form className="space-y-5" onSubmit={(event) => submit(event, { name, email, password })}>
      <NameField value={name} onChange={setName} />
      <Credentials isNew email={email} password={password} onEmail={setEmail} onPassword={setPassword} />
      <Submit busy={busy} error={error}>
        Save my account
      </Submit>
    </form>
  );
}
