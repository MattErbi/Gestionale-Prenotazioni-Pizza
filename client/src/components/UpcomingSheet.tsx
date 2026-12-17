import { useEffect, useState } from 'react';
import type { Reservation } from '../../../shared/logic';
import { TABLES } from '../../../shared/layout';
import { api } from '../api';
import { longDate, relativeDay } from '../format';
import { ReservationRow } from './ReservationRow';
import { Sheet } from './Sheet';

type Props = {
  today: string;
  liveTick: number;
  onClose: () => void;
  onPickDate: (date: string) => void;
  onEdit: (r: Reservation) => void;
};

/** Tutte le prenotazioni da stasera in avanti, raggruppate per serata. */
export function UpcomingSheet({ today, liveTick, onClose, onPickDate, onEdit }: Props) {
  const [list, setList] = useState<Reservation[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .from(today)
      .then((d) => {
        setList(d.reservations);
        setError(null);
      })
      .catch((e) => setError(e.message));
  }, [today, liveTick]);

  const groups = new Map<string, Reservation[]>();
  for (const r of list ?? []) {
    if (!groups.has(r.date)) groups.set(r.date, []);
    groups.get(r.date)!.push(r);
  }

  return (
    <Sheet title="Prossime prenotazioni" onClose={onClose} wide>
      {error && <p className="text-rose-600">{error}</p>}
      {list === null && !error && <p className="py-6 text-center text-stone-500">Caricamento…</p>}
      {list && list.length === 0 && <p className="py-6 text-center text-stone-500">Nessuna prenotazione futura.</p>}
      <div className="space-y-5">
        {[...groups.entries()].map(([date, rs]) => {
          const active = rs.filter((r) => r.status !== 'liberato');
          const people = active.reduce((s, r) => s + r.people, 0);
          const tables = new Set(active.map((r) => r.tableId)).size;
          return (
            <section key={date}>
              <button
                type="button"
                onClick={() => onPickDate(date)}
                className="flex w-full items-baseline justify-between gap-2 rounded-xl bg-stone-100 px-4 py-2.5 text-left"
              >
                <span className="font-semibold">
                  {relativeDay(date, today) && <span className="mr-1.5 text-amber-700">{relativeDay(date, today)} ·</span>}
                  {longDate(date)}
                </span>
                <span className="shrink-0 text-sm text-stone-600">
                  {active.length} pren. · {people} pers. · {tables}/{TABLES.length} tav. ›
                </span>
              </button>
              <div className="divide-y divide-stone-100">
                {rs.map((r) => (
                  <ReservationRow key={r.id} r={r} onClick={() => onEdit(r)} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </Sheet>
  );
}
