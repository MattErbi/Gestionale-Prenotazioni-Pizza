import { useCallback, useEffect, useRef, useState } from 'react';
import { TABLES } from '../../shared/layout';
import { addDays, currentService, minToLabel, serviceSlots, tableView, type Reservation } from '../../shared/logic';
import { api, getStaffName, setStaffName } from './api';
import { FloorMap, Legend } from './components/FloorMap';
import { ReservationForm } from './components/ReservationForm';
import { ReservationRow } from './components/ReservationRow';
import { TableSheet } from './components/TableSheet';
import { UpcomingSheet } from './components/UpcomingSheet';
import { cx, longDate, relativeDay, shortDate } from './format';
import { useLive, type LiveStatus } from './useLive';

type Panel =
  | { kind: 'table'; tableId: string }
  | { kind: 'form'; editing: Reservation | null; initial: { date: string; tableId: string | null; start: number | null } }
  | { kind: 'upcoming' }
  | null;

type Toast = { text: string; undo?: () => void } | null;

const SLOTS = serviceSlots(30);

export default function App() {
  return <Main />;
}

function Main() {
  const [now, setNow] = useState(() => currentService());
  const [date, setDate] = useState(now.date);
  const [at, setAt] = useState<number | null>(null);
  const [followNow, setFollowNow] = useState(false);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loadedDate, setLoadedDate] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [toast, setToast] = useState<Toast>(null);
  const [liveTick, setLiveTick] = useState(0);
  const dateRef = useRef(date);
  dateRef.current = date;

  const load = useCallback(async (d: string) => {
    try {
      const res = await api.day(d);
      if (dateRef.current !== d) return;
      setReservations(res.reservations);
      setLoadedDate(d);
      setLoadError(null);
    } catch (e) {
      if (dateRef.current === d) setLoadError(e instanceof Error ? e.message : 'Errore di caricamento');
    }
  }, []);

  useEffect(() => {
    load(date);
  }, [date, load]);

  const live: LiveStatus = useLive(true, (dates) => {
    setLiveTick((t) => t + 1);
    if (!dates || dates.includes(dateRef.current)) load(dateRef.current);
  });

  // Orologio: aggiorna "adesso" ogni 30 secondi
  useEffect(() => {
    const id = setInterval(() => setNow(currentService()), 30_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (followNow) {
      if (date !== now.date) setDate(now.date);
      setAt(now.minute);
    }
  }, [followNow, now, date]);

  // Toast che scompare da solo
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), toast.undo ? 7000 : 3000);
    return () => clearTimeout(id);
  }, [toast]);

  const shown = loadedDate === date ? reservations : [];
  const active = shown.filter((r) => r.status !== 'liberato');
  const totalPeople = active.reduce((s, r) => s + r.people, 0);
  const bookedTables = new Set(active.map((r) => r.tableId)).size;
  const counts = { libero: 0, prenotato: 0, occupato: 0 };
  if (at !== null) for (const t of TABLES) counts[tableView(shown, t.id, at).state]++;
  const sorted = [...shown].sort((a, b) => a.start - b.start || a.tableId.localeCompare(b.tableId, 'it', { numeric: true }));

  const changeDate = (d: string) => {
    setFollowNow(false);
    setDate(d);
  };
  const openNew = (tableId: string | null = null) =>
    setPanel({ kind: 'form', editing: null, initial: { date, tableId, start: at !== null && !followNow ? at : null } });
  const openEdit = (r: Reservation) => setPanel({ kind: 'form', editing: r, initial: { date: r.date, tableId: r.tableId, start: r.start } });
  const rel = relativeDay(date, now.date);

  return (
    <div className="mx-auto flex min-h-full max-w-[1600px] flex-col">
      {/* Intestazione */}
      <header className="z-20 [@media(min-height:640px)]:sticky [@media(min-height:640px)]:top-0 border-b border-stone-200 bg-white/95 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 backdrop-blur md:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <img src="/logo.png" alt="Perbene" className="h-11 w-auto shrink-0" />
          {/* Sul telefono la data va in una seconda riga a tutta larghezza */}
          <div className="order-last flex w-full min-w-0 items-center gap-2 sm:order-none sm:w-auto">
          <button type="button" onClick={() => changeDate(addDays(date, -1))} className="h-10 w-10 shrink-0 rounded-xl bg-stone-100 text-xl" aria-label="Giorno precedente">
            ‹
          </button>
          <label className="relative min-w-0 flex-1 cursor-pointer text-center sm:flex-none sm:px-3">
            <div className="truncate text-lg leading-tight font-bold">
              <span className="sm:hidden">{shortDate(date)}</span>
              <span className="hidden sm:inline">{longDate(date)}</span>
            </div>
            <div className="text-xs text-stone-500">{rel ?? 'tocca per scegliere la data'}</div>
            <input
              type="date"
              value={date}
              onChange={(e) => e.target.value && changeDate(e.target.value)}
              className="absolute inset-0 opacity-0"
              aria-label="Scegli data"
            />
          </label>
          <button type="button" onClick={() => changeDate(addDays(date, 1))} className="h-10 w-10 shrink-0 rounded-xl bg-stone-100 text-xl" aria-label="Giorno successivo">
            ›
          </button>
          {date !== now.date && (
            <button type="button" onClick={() => changeDate(now.date)} className="h-10 shrink-0 rounded-xl bg-stone-100 px-3 text-sm font-semibold">
              Oggi
            </button>
          )}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <button type="button" onClick={() => setPanel({ kind: 'upcoming' })} className="h-10 rounded-xl bg-stone-100 px-3 text-sm font-semibold">
              <span className="hidden sm:inline">Prossime prenotazioni</span>
              <span className="sm:hidden">Prossime</span>
            </button>
            <LiveDot status={live} />
          </div>
        </div>

        {/* Riepilogo */}
        <div className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
          <span>
            <b className="text-lg">{active.length}</b> {active.length === 1 ? 'prenotazione' : 'prenotazioni'}
          </span>
          <span>
            <b className="text-lg">{totalPeople}</b> {totalPeople === 1 ? 'persona' : 'persone'}
          </span>
          <span>
            <b className="text-lg">{bookedTables}</b>/{TABLES.length} {bookedTables === 1 ? 'tavolo prenotato' : 'tavoli prenotati'}
          </span>
          {at !== null && (
            <span className="text-stone-600">
              alle {minToLabel(at)}: <b className="text-emerald-700">{counts.libero} {counts.libero === 1 ? 'libero' : 'liberi'}</b>,{' '}
              {counts.prenotato} {counts.prenotato === 1 ? 'prenotato' : 'prenotati'}, {counts.occupato}{' '}
              {counts.occupato === 1 ? 'occupato' : 'occupati'}
            </span>
          )}
        </div>

        {/* Orario */}
        <div className="-mx-3 mt-2 flex gap-1.5 overflow-x-auto px-3 pb-1 no-scrollbar md:-mx-5 md:px-5">
          <Chip on={at === null} onClick={() => { setFollowNow(false); setAt(null); }}>
            Tutta la sera
          </Chip>
          {date === now.date && (
            <Chip on={followNow} onClick={() => setFollowNow(true)}>
              Adesso
            </Chip>
          )}
          {SLOTS.map((m) => (
            <Chip key={m} on={!followNow && at === m} onClick={() => { setFollowNow(false); setAt(m); }}>
              {minToLabel(m)}
            </Chip>
          ))}
        </div>
      </header>

      {live === 'offline' && (
        <div className="mx-3 mt-3 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-900 ring-1 ring-amber-200 md:mx-5">
          Connessione persa: sto riprovando. Finché il pallino non torna verde i dati potrebbero non essere aggiornati.
        </div>
      )}
      {loadError && (
        <div className="mx-3 mt-3 rounded-xl bg-rose-50 px-4 py-2 text-sm text-rose-800 ring-1 ring-rose-200 md:mx-5">
          {loadError}{' '}
          <button type="button" className="font-semibold underline" onClick={() => load(date)}>
            Riprova
          </button>
        </div>
      )}

      <main className="flex flex-1 flex-col gap-4 p-3 pb-28 md:p-5 lg:flex-row lg:items-start">
        <section className="min-w-0 flex-1">
          <div className="mb-2 flex items-center justify-between">
            <Legend />
            <span className="text-xs text-stone-400">{at === null ? 'Situazione della serata' : `Situazione alle ${minToLabel(at)}`}</span>
          </div>
          <FloorMap
            reservations={shown}
            at={at}
            highlight={panel?.kind === 'table' ? panel.tableId : null}
            onTable={(id) => setPanel({ kind: 'table', tableId: id })}
          />
        </section>

        <section className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-stone-200 lg:sticky lg:top-40 lg:w-[400px] lg:shrink-0">
          <h2 className="border-b border-stone-100 px-4 py-3 font-semibold">Prenotazioni della serata</h2>
          {loadedDate !== date && !loadError ? (
            <p className="px-4 py-6 text-center text-stone-400">Caricamento…</p>
          ) : sorted.length === 0 ? (
            <p className="px-4 py-6 text-center text-stone-500">Nessuna prenotazione.</p>
          ) : (
            <div className="divide-y divide-stone-100 lg:max-h-[calc(100dvh-14rem)] lg:overflow-y-auto">
              {sorted.map((r) => (
                <ReservationRow key={r.id} r={r} onClick={() => openEdit(r)} />
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Pulsante aggiungi */}
      <button
        type="button"
        onClick={() => openNew()}
        className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex h-14 items-center gap-2 rounded-full bg-stone-900 px-6 text-base font-semibold text-white shadow-lg active:scale-95"
      >
        <span className="text-2xl leading-none">+</span> Prenotazione
      </button>

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4">
          <div className="pointer-events-auto flex items-center gap-4 rounded-2xl bg-stone-900 px-4 py-3 text-white shadow-lg">
            <span>{toast.text}</span>
            {toast.undo && (
              <button type="button" className="font-semibold text-amber-300" onClick={() => { toast.undo!(); setToast(null); }}>
                Annulla
              </button>
            )}
          </div>
        </div>
      )}

      {panel?.kind === 'table' && (
        <TableSheet
          tableId={panel.tableId}
          date={date}
          at={at}
          reservations={shown}
          onClose={() => setPanel(null)}
          onAdd={() => openNew(panel.tableId)}
          onEdit={openEdit}
        />
      )}
      {panel?.kind === 'upcoming' && (
        <UpcomingSheet
          today={now.date}
          liveTick={liveTick}
          onClose={() => setPanel(null)}
          onPickDate={(d) => {
            changeDate(d);
            setPanel(null);
          }}
          onEdit={openEdit}
        />
      )}
      {panel?.kind === 'form' && (
        <ReservationForm
          key={panel.editing?.id ?? 'new'}
          editing={panel.editing}
          initial={panel.initial}
          dayDate={date}
          dayReservations={shown}
          liveTick={liveTick}
          onClose={() => setPanel(null)}
          onSaved={(r, created) => {
            setPanel(null);
            load(date);
            const where = r.date !== date ? ` per ${shortDate(r.date)}` : '';
            setToast({ text: created ? `Prenotazione salvata${where}: tavolo ${r.tableId}, ${minToLabel(r.start)}` : 'Modifiche salvate' });
          }}
          onDeleted={(r) => {
            setPanel(null);
            load(date);
            setToast({
              text: `Prenotazione delle ${minToLabel(r.start)} cancellata`,
              undo: () => api.restore(r.id).then(() => load(dateRef.current)).catch(() => setToast({ text: 'Impossibile annullare' })),
            });
          }}
        />
      )}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'h-9 shrink-0 rounded-full px-3.5 text-sm font-semibold tabular-nums whitespace-nowrap ring-1',
        on ? 'bg-stone-900 text-white ring-stone-900' : 'bg-white text-stone-700 ring-stone-200',
      )}
    >
      {children}
    </button>
  );
}

function LiveDot({ status }: { status: LiveStatus }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(getStaffName);
  const label = status === 'online' ? 'Aggiornato in tempo reale' : status === 'offline' ? 'Connessione persa: riconnessione…' : 'Connessione…';
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 items-center gap-2 rounded-xl bg-stone-100 px-3"
        aria-label={label}
        title={label}
      >
        <span
          className={cx(
            'h-2.5 w-2.5 rounded-full',
            status === 'online' ? 'bg-emerald-500' : status === 'offline' ? 'animate-pulse bg-rose-500' : 'bg-amber-400',
          )}
        />
        {name && <span className="hidden max-w-24 truncate text-sm font-medium md:inline">{name}</span>}
      </button>
      {open && (
        <div className="absolute top-12 right-0 z-30 w-64 rounded-2xl bg-white p-3 text-sm shadow-lg ring-1 ring-stone-200">
          <p className="font-medium">{label}</p>
          <label className="mt-3 block text-stone-500">
            Il tuo nome (facoltativo)
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setStaffName(e.target.value);
              }}
              maxLength={40}
              placeholder="es. Marco"
              className="mt-1 h-10 w-full rounded-xl px-3 text-stone-900 ring-1 ring-stone-200 outline-none focus:ring-stone-400"
            />
          </label>
          <p className="mt-1 text-xs text-stone-400">Serve solo a sapere chi ha inserito o modificato una prenotazione.</p>
          <button type="button" onClick={() => setOpen(false)} className="mt-3 h-10 w-full rounded-xl bg-stone-100 font-semibold">
            Chiudi
          </button>
        </div>
      )}
    </div>
  );
}
