import { useEffect, useMemo, useState } from 'react';
import { TABLES } from '../../../shared/layout';
import {
  blockingIssues,
  checkOverlaps,
  labelToMin,
  minToLabel,
  worstLevel,
  type Issue,
  type IssueLevel,
  type Reservation,
  type Status,
} from '../../../shared/logic';
import { api, ApiError } from '../api';
import { cx, longDate } from '../format';
import { Sheet } from './Sheet';

const HOURS = [17, 18, 19, 20, 21, 22, 23, 0, 1, 2];
const MINUTES = [0, 15, 30, 45];
const PEOPLE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const TABLE_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8'],
  ['12', '11', '10', '9', '22', '21', '20'],
  ['M1', 'M2', 'M3', '23', '24'],
  ['B1', 'B2', 'B3', 'B4'],
];
const ALL_IN_ROWS = TABLE_ROWS.flat();
if (ALL_IN_ROWS.length !== TABLES.length) console.warn('Elenco tavoli del modulo non allineato alla cartina');

const ISSUE_STYLE: Record<IssueLevel, string> = {
  conflict: 'bg-rose-50 text-rose-900 ring-rose-200',
  warning: 'bg-amber-50 text-amber-900 ring-amber-200',
  info: 'bg-sky-50 text-sky-900 ring-sky-200',
};
const ISSUE_ICON: Record<IssueLevel, string> = { conflict: '⛔', warning: '⚠️', info: 'ℹ️' };

const hourOf = (min: number) => Math.floor((min % 1440) / 60);
const toMin = (h: number, m: number) => (h < 6 ? 1440 : 0) + h * 60 + m;

type Props = {
  /** Prenotazione da modificare, oppure valori iniziali per una nuova. */
  editing: Reservation | null;
  initial: { date: string; tableId: string | null; start: number | null };
  /** Prenotazioni della serata mostrata in app (evita una richiesta se la data è la stessa). */
  dayDate: string;
  dayReservations: Reservation[];
  liveTick: number;
  onClose: () => void;
  onSaved: (r: Reservation, created: boolean) => void;
  onDeleted: (r: Reservation) => void;
};

export function ReservationForm({ editing, initial, dayDate, dayReservations, liveTick, onClose, onSaved, onDeleted }: Props) {
  const [date, setDate] = useState(editing?.date ?? initial.date);
  const [people, setPeople] = useState<number | null>(editing?.people ?? null);
  const [start, setStart] = useState<number | null>(editing?.start ?? initial.start);
  const [tableId, setTableId] = useState<string | null>(editing?.tableId ?? initial.tableId);
  const [end, setEnd] = useState<number | null>(editing?.end ?? null);
  const [name, setName] = useState(editing?.name ?? '');
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [status, setStatus] = useState<Status>(editing?.status ?? 'prenotata');
  const [otherList, setOtherList] = useState<Reservation[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customPeople, setCustomPeople] = useState(editing && editing.people > 10 ? String(editing.people) : '');

  // Prenotazioni della serata scelta nel modulo (se diversa da quella mostrata)
  useEffect(() => {
    if (date === dayDate) return setOtherList(null);
    let alive = true;
    api.day(date).then((d) => alive && setOtherList(d.reservations)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [date, dayDate, liveTick]);

  const list = date === dayDate ? dayReservations : (otherList ?? []);
  const loadingList = date !== dayDate && otherList === null;

  const placementChanged =
    !editing || editing.date !== date || editing.tableId !== tableId || editing.start !== start || editing.end !== end;
  const issues: Issue[] = useMemo(
    () => (tableId && start !== null ? checkOverlaps({ id: editing?.id, tableId, start, end }, list) : []),
    [tableId, start, end, list, editing?.id],
  );
  const blocking = placementChanged && status !== 'liberato' ? blockingIssues(issues) : [];
  const tableLevels = useMemo(() => {
    const out: Record<string, IssueLevel | 'ok'> = {};
    if (start === null) return out;
    for (const t of ALL_IN_ROWS) out[t] = worstLevel(checkOverlaps({ id: editing?.id, tableId: t, start, end }, list));
    return out;
  }, [start, end, list, editing?.id]);
  const freeCount = Object.values(tableLevels).filter((l) => l === 'ok' || l === 'info').length;
  const tableList = tableId ? list.filter((r) => r.tableId === tableId && r.id !== editing?.id).sort((a, b) => a.start - b.start) : [];

  const ready = people !== null && people > 0 && start !== null && tableId !== null && !loadingList;
  const endInvalid = end !== null && start !== null && end <= start;

  async function save() {
    if (!ready || endInvalid || saving) return;
    setSaving(true);
    setError(null);
    const payload = {
      date,
      tableId: tableId!,
      start: start!,
      end,
      people: people!,
      name: name.trim() || null,
      notes: notes.trim() || null,
      status,
      ack: blocking.map((i) => i.reservationId),
    };
    try {
      const res = editing ? await api.update(editing.id, payload) : await api.create(payload);
      onSaved(res.reservation, !editing);
    } catch (e) {
      if (e instanceof ApiError && e.data?.code === 'overlap') {
        setError('Nel frattempo il tavolo è cambiato: controlla le prenotazioni qui sotto e conferma di nuovo.');
        api.day(date).then((d) => setOtherList(d.reservations)).catch(() => {});
      } else {
        setError(e instanceof Error ? e.message : 'Errore, riprova');
      }
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!editing || saving) return;
    setSaving(true);
    try {
      await api.remove(editing.id);
      onDeleted(editing);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Errore, riprova');
      setSaving(false);
    }
  }

  const level = worstLevel(blocking);
  const saveLabel = saving ? 'Salvataggio…' : blocking.length ? 'Salva comunque' : editing ? 'Salva modifiche' : 'Salva prenotazione';

  const footer = (
    <div>
    {blocking.length > 0 && (
      <p className={cx('mb-2 line-clamp-2 text-sm', level === 'conflict' ? 'text-rose-700' : 'text-amber-800')}>
        {ISSUE_ICON[blocking[0].level]} {blocking[0].message}
        {blocking.length > 1 && ` (+${blocking.length - 1})`}
      </p>
    )}
    <div className="flex items-center gap-3">
      {editing && (
        <button
          type="button"
          onClick={remove}
          disabled={saving}
          className="h-12 rounded-xl px-4 font-medium text-rose-600 ring-1 ring-rose-200 active:bg-rose-50"
        >
          Cancella
        </button>
      )}
      <button
        type="button"
        onClick={save}
        disabled={!ready || endInvalid || saving}
        className={cx(
          'h-12 flex-1 rounded-xl text-base font-semibold text-white transition-colors disabled:bg-stone-300',
          level === 'conflict' ? 'bg-rose-600' : level === 'warning' ? 'bg-amber-600' : 'bg-stone-900',
        )}
      >
        {ready ? saveLabel : 'Scegli persone, orario e tavolo'}
      </button>
    </div>
    </div>
  );

  return (
    <Sheet
      onClose={onClose}
      footer={footer}
      title={
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span>{editing ? 'Modifica prenotazione' : 'Nuova prenotazione'}</span>
          <label className="relative text-sm font-normal text-stone-500 underline decoration-dotted underline-offset-4">
            {longDate(date)}
            <input
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="absolute inset-0 opacity-0"
              aria-label="Cambia data"
            />
          </label>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Persone */}
        <section>
          <h3 className="mb-2 text-sm font-semibold text-stone-500">Persone</h3>
          <div className="grid grid-cols-6 gap-2">
            {PEOPLE.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => {
                  setPeople(n);
                  setCustomPeople('');
                }}
                className={cx(
                  'h-12 rounded-xl text-lg font-semibold ring-1 ring-stone-200',
                  people === n && !customPeople ? 'bg-stone-900 text-white ring-stone-900' : 'bg-white active:bg-stone-100',
                )}
              >
                {n}
              </button>
            ))}
            <input
              inputMode="numeric"
              placeholder="11+"
              value={customPeople}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, '').slice(0, 3);
                setCustomPeople(v);
                setPeople(v ? Number(v) : null);
              }}
              className={cx(
                'col-span-2 h-12 min-w-0 rounded-xl px-3 text-center text-lg font-semibold ring-1 outline-none',
                customPeople ? 'bg-stone-900 text-white ring-stone-900 placeholder:text-stone-400' : 'ring-stone-200',
              )}
              aria-label="Numero di persone (altro)"
            />
          </div>
        </section>

        {/* Orario */}
        <section>
          <div className="mb-2 flex items-baseline justify-between">
            <h3 className="text-sm font-semibold text-stone-500">Orario di arrivo</h3>
            <span className="text-2xl font-bold tabular-nums">{start !== null ? minToLabel(start) : '--:--'}</span>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {HOURS.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => setStart(toMin(h, start !== null && hourOf(start) === h ? start % 60 : 0))}
                className={cx(
                  'h-11 rounded-xl font-semibold tabular-nums ring-1 ring-stone-200',
                  start !== null && hourOf(start) === h ? 'bg-stone-900 text-white ring-stone-900' : 'bg-white active:bg-stone-100',
                )}
              >
                {String(h).padStart(2, '0')}
              </button>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-4 gap-2">
            {MINUTES.map((m) => (
              <button
                key={m}
                type="button"
                disabled={start === null}
                onClick={() => start !== null && setStart(toMin(hourOf(start), m))}
                className={cx(
                  'h-11 rounded-xl font-semibold tabular-nums ring-1 ring-stone-200 disabled:opacity-40',
                  start !== null && start % 60 === m ? 'bg-stone-900 text-white ring-stone-900' : 'bg-white active:bg-stone-100',
                )}
              >
                :{String(m).padStart(2, '0')}
              </button>
            ))}
          </div>
          <label className="mt-2 flex items-center gap-2 text-sm text-stone-500">
            Altro orario:
            <input
              type="time"
              value={start !== null ? minToLabel(start) : ''}
              onChange={(e) => {
                const v = labelToMin(e.target.value);
                if (v !== null) setStart(v);
              }}
              className="rounded-lg px-2 py-1 ring-1 ring-stone-200"
            />
          </label>
        </section>

        {/* Tavolo */}
        <section>
          <div className="mb-2 flex items-baseline justify-between">
            <h3 className="text-sm font-semibold text-stone-500">Tavolo</h3>
            {start !== null && (
              <span className="text-sm text-stone-500">
                Liberi alle {minToLabel(start)}: <b className="text-stone-900">{freeCount}</b> su {ALL_IN_ROWS.length}
              </span>
            )}
          </div>
          <div className="space-y-2">
            {TABLE_ROWS.map((row, i) => (
              <div key={i} className="flex flex-wrap gap-2">
                {row.map((t) => {
                  const lv = tableLevels[t];
                  const sel = tableId === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTableId(t)}
                      className={cx(
                        'h-11 min-w-11 rounded-xl px-2 font-semibold ring-1',
                        sel
                          ? 'bg-stone-900 text-white ring-stone-900'
                          : lv === 'conflict'
                            ? 'bg-rose-100 text-rose-900 ring-rose-300'
                            : lv === 'warning'
                              ? 'bg-amber-100 text-amber-900 ring-amber-300'
                              : lv
                                ? 'bg-emerald-50 text-emerald-900 ring-emerald-300'
                                : 'bg-white ring-stone-200',
                      )}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
          {start !== null && (
            <p className="mt-2 text-xs text-stone-500">
              Verde: libero a quell'ora · Giallo: già prenotato prima, senza orario di uscita · Rosso: sovrapposizione
            </p>
          )}

          {tableId && (
            <div className="mt-3 space-y-2">
              {issues.map((i) => (
                <div key={i.reservationId + i.level} className={cx('rounded-xl px-3 py-2 text-sm ring-1', ISSUE_STYLE[i.level])}>
                  {ISSUE_ICON[i.level]} {i.message}
                </div>
              ))}
              {tableList.length > 0 && (
                <div className="rounded-xl bg-stone-50 px-3 py-2 text-sm">
                  <div className="mb-1 font-medium text-stone-600">Tavolo {tableId} in questa serata:</div>
                  {tableList.map((r) => (
                    <div key={r.id} className={cx('flex gap-2 tabular-nums', r.status === 'liberato' && 'text-stone-400 line-through')}>
                      <span className="font-semibold">{minToLabel(r.start)}</span>
                      {r.end !== null && <span>→ {minToLabel(r.end)}</span>}
                      <span>{r.people} pers.</span>
                      {r.name && <span className="truncate">{r.name}</span>}
                      {r.status === 'arrivati' && <span className="text-rose-600">· arrivati</span>}
                    </div>
                  ))}
                </div>
              )}
              {tableList.length === 0 && start !== null && (
                <div className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900 ring-1 ring-emerald-200">
                  ✓ Nessun'altra prenotazione su questo tavolo in questa serata
                </div>
              )}
            </div>
          )}
        </section>

        {/* Facoltativi */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-stone-500">Facoltativi</h3>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nome"
            maxLength={80}
            className="h-12 w-full rounded-xl px-3 ring-1 ring-stone-200 outline-none focus:ring-stone-400"
          />
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Note (seggiolone, allergie, …)"
            maxLength={500}
            rows={2}
            className="w-full rounded-xl px-3 py-2.5 ring-1 ring-stone-200 outline-none focus:ring-stone-400"
          />
          <label className="flex items-center gap-2 text-sm text-stone-600">
            Il tavolo si libera alle
            <input
              type="time"
              value={end !== null ? minToLabel(end) : ''}
              onChange={(e) => setEnd(e.target.value ? labelToMin(e.target.value) : null)}
              className="rounded-lg px-2 py-1 ring-1 ring-stone-200"
            />
            {end !== null && (
              <button type="button" className="text-stone-400 underline" onClick={() => setEnd(null)}>
                togli
              </button>
            )}
          </label>
          {endInvalid && <p className="text-sm text-rose-600">L'orario di uscita deve essere dopo l'arrivo.</p>}
        </section>

        {editing && (
          <section>
            <h3 className="mb-2 text-sm font-semibold text-stone-500">Stato</h3>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['prenotata', 'Prenotata', 'bg-amber-300 text-amber-950 ring-amber-400'],
                  ['arrivati', 'Arrivati (occupato)', 'bg-rose-500 text-white ring-rose-500'],
                  ['liberato', 'Tavolo liberato', 'bg-stone-700 text-white ring-stone-700'],
                ] as const
              ).map(([s, label, on]) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatus(s)}
                  className={cx('min-h-11 rounded-xl px-2 text-sm font-semibold ring-1', status === s ? on : 'bg-white ring-stone-200')}
                >
                  {label}
                </button>
              ))}
            </div>
            {(editing.createdBy || editing.updatedBy) && (
              <p className="mt-3 text-xs text-stone-400">
                {editing.createdBy && <>Inserita da {editing.createdBy}. </>}
                {editing.updatedBy && editing.updatedBy !== editing.createdBy && <>Ultima modifica: {editing.updatedBy}.</>}
              </p>
            )}
          </section>
        )}

        {error && <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200">{error}</div>}
      </div>
    </Sheet>
  );
}
