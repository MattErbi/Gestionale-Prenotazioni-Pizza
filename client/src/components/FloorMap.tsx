import { useEffect, useRef, useState } from 'react';
import { MAP_HEIGHT, MAP_WIDTH, TABLES, WALLS, type Rect } from '../../../shared/layout';
import { minToLabel, overlappingTables, tableView, type Reservation, type TableState } from '../../../shared/logic';
import { cx } from '../format';

export const STATE_STYLE: Record<TableState, { table: string; info: string; dot: string; label: string }> = {
  libero: { table: 'bg-white border-emerald-500 text-emerald-800', info: 'bg-white/70 text-stone-500', dot: 'bg-white border-emerald-600', label: 'Libero' },
  prenotato: { table: 'bg-amber-300 border-amber-500 text-amber-950', info: 'bg-amber-100 text-amber-950', dot: 'bg-amber-300 border-amber-500', label: 'Prenotato' },
  occupato: { table: 'bg-rose-500 border-rose-600 text-white', info: 'bg-rose-100 text-rose-950', dot: 'bg-rose-500 border-rose-600', label: 'Occupato' },
};

const ZOOMS = [1, 1.6, 2.4, 3.2];

type Props = {
  reservations: Reservation[];
  at: number | null;
  highlight?: string | null;
  onTable: (tableId: string) => void;
};

export function FloorMap({ reservations, at, highlight, onTable }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, maxH: 0 });
  const [zoom, setZoom] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      // Su schermi grandi la cartina entra tutta in altezza; su smartphone si adatta alla larghezza.
      const wide = window.innerWidth >= 1024;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setSize({ w: el.clientWidth, maxH: wide ? Math.max(420, window.innerHeight - top - 36) : Infinity });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const fit = Math.min(size.w / MAP_WIDTH, size.maxH / MAP_HEIGHT);
  const s = fit * ZOOMS[zoom];
  const mode: 'tiny' | 'compact' | 'full' = s < 0.4 ? 'tiny' : s < 0.62 ? 'compact' : 'full';
  const px = (r: Rect) => ({ left: r.x * s, top: r.y * s, width: r.w * s, height: r.h * s });
  // Su schermi piccoli i tavoli più piccoli vengono ingranditi attorno al loro centro, per poterli toccare.
  const MIN = mode === 'full' ? 0 : 22;
  const tablePx = (r: Rect) => {
    const w = Math.max(r.w * s, MIN);
    const h = Math.max(r.h * s, MIN);
    return { left: (r.x + r.w / 2) * s - w / 2, top: (r.y + r.h / 2) * s - h / 2, width: w, height: h };
  };
  const overlaps = overlappingTables(reservations);
  const p = (n: number) => `${n}p`;

  return (
    <div className="relative">
      <div ref={box} className="overflow-auto rounded-2xl bg-white shadow-sm ring-1 ring-stone-200">
        {size.w > 0 && (
          <div className="relative mx-auto" style={{ width: MAP_WIDTH * s, height: MAP_HEIGHT * s }}>
            {WALLS.map((w, i) => (
              <div key={i} className="absolute bg-stone-800" style={px(w)} />
            ))}
            {TABLES.map((t) => {
              const v = tableView(reservations, t.id, at);
              const st = STATE_STYLE[v.state];
              const shown = (v.main ? 1 : 0) + (v.next ? 1 : 0);
              const open = reservations.filter((r) => r.tableId === t.id && r.status !== 'liberato').length;
              const more = at === null ? open - shown : 0;
              const clash = overlaps.has(t.id);
              let line1 = '';
              let line2 = '';
              if (mode === 'tiny') {
                line1 = v.main ? minToLabel(v.main.start) : v.next ? `→${minToLabel(v.next.start)}` : '';
              } else {
                const sep = mode === 'full' ? ' · ' : ' ';
                line1 = v.main ? `${minToLabel(v.main.start)}${sep}${p(v.main.people)}` : v.next ? 'libero' : '';
                line2 = v.next ? `→${minToLabel(v.next.start)}${mode === 'full' ? sep + p(v.next.people) : ''}` : '';
                if (more > 0) line2 += ` +${more}`;
              }
              const hi = highlight === t.id;
              return (
                <div key={t.id}>
                  <button
                    type="button"
                    aria-label={`Tavolo ${t.id}: ${st.label}${clash ? ', sovrapposizione' : ''}`}
                    onClick={() => onTable(t.id)}
                    className={cx(
                      'absolute flex items-center justify-center border-2 font-semibold leading-none transition-colors',
                      t.shape === 'round' ? 'rounded-full' : 'rounded-md',
                      st.table,
                      hi && 'ring-4 ring-sky-500 ring-offset-1',
                    )}
                    style={{ ...tablePx(t.rect), fontSize: Math.max(20 * s, 10) }}
                  >
                    {t.id}
                    {clash && (
                      <span
                        className="absolute -top-2 -right-2 flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-xs font-bold text-white ring-2 ring-white"
                        title="Prenotazioni sovrapposte"
                      >
                        !
                      </span>
                    )}
                  </button>
                  {(line1 || line2) && (
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => onTable(t.id)}
                      className={cx(
                        'absolute flex flex-col justify-center rounded-md text-left leading-tight whitespace-nowrap',
                        mode === 'tiny' ? 'overflow-visible' : 'overflow-hidden',
                        st.info,
                        clash && 'ring-2 ring-rose-500',
                      )}
                      style={{
                        ...px(t.info),
                        fontSize: mode === 'tiny' ? 9 : Math.max(17 * s, 10),
                        padding: `0 ${mode === 'tiny' ? 1 : Math.max(6 * s, 2)}px`,
                      }}
                    >
                      <span className={cx('font-semibold', mode !== 'tiny' && 'truncate')}>{line1}</span>
                      {line2 && <span className="truncate opacity-80">{line2}</span>}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="text-xs text-stone-400">Tocca un tavolo per vedere o aggiungere prenotazioni.</p>
        <div className="flex shrink-0 overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-stone-200">
        <button
          type="button"
          className="h-10 w-10 text-lg font-semibold text-stone-700 disabled:opacity-30"
          disabled={zoom === 0}
          onClick={() => setZoom((z) => Math.max(0, z - 1))}
          aria-label="Riduci"
        >
          −
        </button>
        <button
          type="button"
          className="h-10 w-10 border-l border-stone-200 text-lg font-semibold text-stone-700 disabled:opacity-30"
          disabled={zoom === ZOOMS.length - 1}
          onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))}
          aria-label="Ingrandisci"
        >
          +
        </button>
        </div>
      </div>
    </div>
  );
}

export function Legend() {
  return (
    <div className="flex items-center gap-3 text-xs text-stone-600">
      {(Object.keys(STATE_STYLE) as TableState[]).map((k) => (
        <span key={k} className="flex items-center gap-1.5">
          <span className={cx('h-3 w-3 rounded-sm border', STATE_STYLE[k].dot)} />
          {STATE_STYLE[k].label}
        </span>
      ))}
      <span className="hidden text-stone-400 sm:inline">· 4p = 4 persone</span>
    </div>
  );
}
