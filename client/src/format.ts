const WEEKDAYS = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
const MONTHS = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

function parts(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  return { wd: d.getUTCDay(), day: d.getUTCDate(), month: d.getUTCMonth(), year: d.getUTCFullYear() };
}

export function longDate(date: string): string {
  const p = parts(date);
  return `${WEEKDAYS[p.wd]} ${p.day} ${MONTHS[p.month]}`;
}

export function shortDate(date: string): string {
  const p = parts(date);
  return `${WEEKDAYS[p.wd].slice(0, 3)} ${p.day} ${MONTHS[p.month].slice(0, 3)}`;
}

export function relativeDay(date: string, today: string): string | null {
  const diff = Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
  if (diff === 0) return 'Stasera';
  if (diff === 1) return 'Domani';
  if (diff === -1) return 'Ieri';
  return null;
}

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(' ');
}
