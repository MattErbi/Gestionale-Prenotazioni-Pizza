// Logica condivisa tra server e client: orari, stato dei tavoli, sovrapposizioni.
//
// Orari: ogni prenotazione appartiene a una "serata" (service_date). L'orario è
// salvato in minuti dalla mezzanotte di quella serata; gli orari dopo mezzanotte
// (fino alle 05:59) valgono 24h in più. Es.: 20:30 -> 1230, 01:00 -> 1500.

export type Status = 'prenotata' | 'arrivati' | 'liberato';

export type Reservation = {
  id: string;
  date: string; // YYYY-MM-DD (serata)
  tableId: string;
  start: number; // minuti (vedi sopra)
  end: number | null; // "si libera alle" facoltativo
  people: number;
  name: string | null;
  notes: string | null;
  status: Status;
  createdBy: string | null;
  updatedBy: string | null;
  updatedAt: string;
};

export const DAY_START_HOUR = 6; // prima delle 06:00 si è ancora nella serata precedente
export const SERVICE_START = 17 * 60;
export const SERVICE_LAST = 26 * 60 + 30; // 02:30

export function minToLabel(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** "20:30" -> 1230, "01:15" -> 1515. Restituisce null se non valido. */
export function labelToMin(label: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(label.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 23 || mm > 59) return null;
  const base = h * 60 + mm;
  return h < DAY_START_HOUR ? base + 1440 : base;
}

export function isValidStart(min: number): boolean {
  return Number.isInteger(min) && min >= DAY_START_HOUR * 60 && min < DAY_START_HOUR * 60 + 1440;
}

/** Orari proposti per la serata, ogni `step` minuti dalle 17:00 alle 02:30. */
export function serviceSlots(step = 15): number[] {
  const out: number[] = [];
  for (let t = SERVICE_START; t <= SERVICE_LAST; t += step) out.push(t);
  return out;
}

// ---------------------------------------------------------------------------
// Data/ora corrente in Italia

const TZ = 'Europe/Rome';

function romeParts(now: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, h: Number(get('hour')), m: Number(get('minute')) };
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Serata corrente e minuto corrente (nella scala della serata). */
export function currentService(now = new Date()): { date: string; minute: number } {
  const p = romeParts(now);
  if (p.h < DAY_START_HOUR) return { date: addDays(p.date, -1), minute: 1440 + p.h * 60 + p.m };
  return { date: p.date, minute: p.h * 60 + p.m };
}

export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// ---------------------------------------------------------------------------
// Stato dei tavoli

export type TableState = 'libero' | 'prenotato' | 'occupato';

export type TableView = {
  state: TableState;
  /** Prenotazione principale da mostrare (in corso all'orario scelto, oppure la prima della serata). */
  main: Reservation | null;
  /** Prenotazione successiva. */
  next: Reservation | null;
  /** Numero totale di prenotazioni sul tavolo nella serata. */
  total: number;
};

const byStart = (a: Reservation, b: Reservation) => a.start - b.start;

/**
 * Stato di un tavolo.
 * - `at === null`: visione dell'intera serata.
 * - `at = minuto`: situazione a quell'orario. Una prenotazione senza "si libera alle"
 *   resta considerata attiva finché non c'è la successiva o non viene segnata come
 *   liberata: l'app non inventa durate.
 */
export function tableView(list: Reservation[], tableId: string, at: number | null): TableView {
  const res = list.filter((r) => r.tableId === tableId).sort(byStart);
  const total = res.length;
  if (at === null) {
    const open = res.filter((r) => r.status !== 'liberato');
    const occupied = open.find((r) => r.status === 'arrivati');
    const main = occupied ?? open[0] ?? null;
    const next = main ? (open[open.indexOf(main) + 1] ?? null) : null;
    return { state: occupied ? 'occupato' : open.length ? 'prenotato' : 'libero', main, next, total };
  }
  const active = res.filter(
    (r) => r.start <= at && r.status !== 'liberato' && (r.end === null || r.end > at),
  );
  const next = res.find((r) => r.start > at && r.status !== 'liberato') ?? null;
  const seated = active.filter((r) => r.status === 'arrivati');
  if (seated.length) return { state: 'occupato', main: seated[seated.length - 1], next, total };
  if (active.length) return { state: 'prenotato', main: active[active.length - 1], next, total };
  return { state: 'libero', main: null, next, total };
}

// ---------------------------------------------------------------------------
// Controllo sovrapposizioni

export type IssueLevel = 'info' | 'warning' | 'conflict';

export type Issue = {
  level: IssueLevel;
  reservationId: string;
  message: string;
};

export type Candidate = {
  id?: string;
  tableId: string;
  start: number;
  end: number | null;
};

function who(r: Reservation): string {
  return `${r.people} pers.${r.name ? ` (${r.name})` : ''}`;
}

/**
 * Confronta una prenotazione (nuova o modificata) con le altre dello stesso tavolo
 * nella stessa serata.
 * - conflict: stesso orario, oppure sovrapposizione certa (orari di uscita noti).
 * - warning: la prenotazione precedente non ha un orario di uscita, quindi non si sa
 *   se il tavolo sarà libero: decide lo staff.
 * - info: c'è una prenotazione successiva (il tavolo va liberato entro quell'ora).
 * `warning` e `conflict` richiedono una conferma esplicita per salvare.
 */
export function checkOverlaps(c: Candidate, list: Reservation[]): Issue[] {
  const others = list
    .filter((r) => r.tableId === c.tableId && r.id !== c.id && r.status !== 'liberato')
    .sort(byStart);
  const issues: Issue[] = [];

  for (const o of others) {
    if (o.start === c.start) {
      issues.push({ level: 'conflict', reservationId: o.id, message: `Tavolo già prenotato alle ${minToLabel(o.start)}: ${who(o)}` });
    } else if (o.start < c.start && o.end !== null && o.end > c.start) {
      issues.push({
        level: 'conflict',
        reservationId: o.id,
        message: `Il tavolo è occupato dalle ${minToLabel(o.start)} alle ${minToLabel(o.end)}: ${who(o)}`,
      });
    } else if (o.start > c.start && c.end !== null && c.end > o.start) {
      issues.push({
        level: 'conflict',
        reservationId: o.id,
        message: `Alle ${minToLabel(o.start)} arriva un'altra prenotazione (${who(o)}), prima delle ${minToLabel(c.end)}`,
      });
    }
  }

  const flagged = new Set(issues.map((i) => i.reservationId));
  const prev = [...others].reverse().find((o) => o.start < c.start);
  if (prev && !flagged.has(prev.id) && prev.end === null) {
    issues.push({
      level: 'warning',
      reservationId: prev.id,
      message:
        prev.status === 'arrivati'
          ? `Al tavolo ci sono ancora i clienti delle ${minToLabel(prev.start)} (${who(prev)})`
          : `Prenotato alle ${minToLabel(prev.start)} (${who(prev)}): non è indicato quando si libera`,
    });
  }
  const next = others.find((o) => o.start > c.start);
  if (next && !flagged.has(next.id)) {
    issues.push({
      level: 'info',
      reservationId: next.id,
      message: `Prenotazione successiva alle ${minToLabel(next.start)} (${who(next)}): il tavolo va liberato entro quell'ora`,
    });
  }
  const order: Record<IssueLevel, number> = { conflict: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => order[a.level] - order[b.level]);
}

/** Tavoli con prenotazioni sicuramente sovrapposte (stesso orario o orari di uscita incompatibili). */
export function overlappingTables(list: Reservation[]): Set<string> {
  const out = new Set<string>();
  for (const r of list) {
    if (r.status === 'liberato' || out.has(r.tableId)) continue;
    if (checkOverlaps(r, list).some((i) => i.level === 'conflict')) out.add(r.tableId);
  }
  return out;
}

export function blockingIssues(issues: Issue[]): Issue[] {
  return issues.filter((i) => i.level !== 'info');
}

export function worstLevel(issues: Issue[]): IssueLevel | 'ok' {
  if (issues.some((i) => i.level === 'conflict')) return 'conflict';
  if (issues.some((i) => i.level === 'warning')) return 'warning';
  if (issues.some((i) => i.level === 'info')) return 'info';
  return 'ok';
}
