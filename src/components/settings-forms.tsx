'use client';

import { type FormEvent, useState } from 'react';
import { api, messageOf } from '@/lib/api';
import { useLive } from './live';
import { ProfileFields, type ProfileValue } from './profile-fields';
import { Button, Notice } from './ui';

export function ProfileForm({ initial }: { initial: ProfileValue }) {
  const { notify } = useLive();
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/api/profile', { method: 'PUT', body: value });
      notify('Saved. Genie and your connected assistants use this from now on.');
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-5">
      <ProfileFields value={value} onChange={setValue} />
      {error && <Notice>{error}</Notice>}
      <Button type="submit" busy={busy}>
        Save
      </Button>
    </form>
  );
}

export function LogoutButton() {
  const { notify } = useLive();
  const logout = async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
      window.location.assign('/');
    } catch (error) {
      notify(messageOf(error));
    }
  };
  return (
    <Button kind="quiet" onClick={logout}>
      Log out
    </Button>
  );
}
