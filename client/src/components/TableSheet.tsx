import { minToLabel, tableView, type Reservation } from '../../../shared/logic';
import { longDate } from '../format';
import { STATE_STYLE } from './FloorMap';
import { ReservationRow } from './ReservationRow';
import { Sheet } from './Sheet';

type Props = {
  tableId: string;
  date: string;
  at: number | null;
  reservations: Reservation[];
  onClose: () => void;
  onAdd: () => void;
  onEdit: (r: Reservation) => void;
};

/** Riepilogo di un tavolo nella serata: prenotazioni in ordine e aggiunta rapida. */
export function TableSheet({ tableId, date, at, reservations, onClose, onAdd, onEdit }: Props) {
  const list = reservations.filter((r) => r.tableId === tableId).sort((a, b) => a.start - b.start);
  const v = tableView(reservations, tableId, at);
  const st = STATE_STYLE[v.state];
  return (
    <Sheet
      onClose={onClose}
      title={
        <div className="flex items-center gap-2">
          <span>Tavolo {tableId}</span>
          <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${st.table}`}>
            {st.label}
            {at !== null && ` alle ${minToLabel(at)}`}
          </span>
        </div>
      }
      footer={
        <button type="button" onClick={onAdd} className="h-12 w-full rounded-xl bg-stone-900 text-base font-semibold text-white">
          + Nuova prenotazione sul tavolo {tableId}
        </button>
      }
    >
      <p className="mb-2 text-sm text-stone-500">{longDate(date)}</p>
      {list.length === 0 ? (
        <p className="py-6 text-center text-stone-500">Nessuna prenotazione su questo tavolo.</p>
      ) : (
        <div className="-mx-5 divide-y divide-stone-100">
          {list.map((r) => (
            <ReservationRow key={r.id} r={r} showTable={false} onClick={() => onEdit(r)} />
          ))}
        </div>
      )}
    </Sheet>
  );
}
