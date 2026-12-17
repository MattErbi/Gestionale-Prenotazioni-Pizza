import { minToLabel, type Reservation } from '../../../shared/logic';
import { cx } from '../format';

const STATUS_BADGE = {
  prenotata: null,
  arrivati: <span className="rounded-full bg-rose-500 px-2 py-0.5 text-xs font-semibold text-white">Arrivati</span>,
  liberato: <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs font-semibold text-stone-600">Liberato</span>,
};

export function ReservationRow({ r, onClick, showTable = true }: { r: Reservation; onClick: () => void; showTable?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'flex w-full items-center gap-3 px-4 py-3 text-left active:bg-stone-50',
        r.status === 'liberato' && 'opacity-50',
      )}
    >
      <span className="w-14 shrink-0 text-lg font-bold tabular-nums">{minToLabel(r.start)}</span>
      {showTable && (
        <span className="flex h-9 min-w-9 shrink-0 items-center justify-center rounded-lg bg-stone-100 px-1.5 text-sm font-bold">
          {r.tableId}
        </span>
      )}
      <span className="w-14 shrink-0 font-semibold tabular-nums">{r.people} pers.</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{r.name || <span className="text-stone-400">—</span>}</span>
        {(r.notes || r.end !== null) && (
          <span className="block truncate text-xs text-stone-500">
            {r.end !== null && <>fino alle {minToLabel(r.end)}{r.notes ? ' · ' : ''}</>}
            {r.notes}
          </span>
        )}
      </span>
      {STATUS_BADGE[r.status]}
    </button>
  );
}
