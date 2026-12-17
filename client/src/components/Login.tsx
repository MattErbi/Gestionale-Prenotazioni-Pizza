import { useState, type FormEvent } from 'react';
import { api } from '../api';

export function Login({ onDone }: { onDone: (name: string | null) => void }) {
  const [password, setPassword] = useState('');
  const [name, setName] = useState(() => localStorage.getItem('tavoli:name') ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.login(password, name);
      localStorage.setItem('tavoli:name', name);
      onDone(r.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-stone-200">
        <div>
          <h1 className="text-2xl font-bold">Prenotazioni tavoli</h1>
          <p className="text-sm text-stone-500">Accesso riservato allo staff</p>
        </div>
        <input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          className="h-12 w-full rounded-xl px-3 ring-1 ring-stone-200 outline-none focus:ring-stone-400"
          autoFocus
        />
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Il tuo nome (facoltativo)"
          maxLength={40}
          className="h-12 w-full rounded-xl px-3 ring-1 ring-stone-200 outline-none focus:ring-stone-400"
        />
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <button
          type="submit"
          disabled={!password || busy}
          className="h-12 w-full rounded-xl bg-stone-900 font-semibold text-white disabled:bg-stone-300"
        >
          {busy ? 'Accesso…' : 'Entra'}
        </button>
      </form>
    </div>
  );
}
