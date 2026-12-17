import type { Issue, Reservation, Status } from '../../shared/logic';

export class ApiError extends Error {
  constructor(public status: number, message: string, public data: any) {
    super(message);
  }
}

const NAME_KEY = 'tavoli:name';
export function getStaffName(): string {
  return localStorage.getItem(NAME_KEY) ?? '';
}
export function setStaffName(name: string) {
  localStorage.setItem(NAME_KEY, name.trim().slice(0, 40));
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(getStaffName() ? { 'X-Staff-Name': encodeURIComponent(getStaffName()) } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Connessione assente: controlla internet e riprova', null);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error ?? 'Errore, riprova', data);
  return data as T;
}

export type ReservationInput = {
  date: string;
  tableId: string;
  start: number;
  end: number | null;
  people: number;
  name: string | null;
  notes: string | null;
  status?: Status;
  ack?: string[];
};

export const api = {
  day: (date: string) => call<{ reservations: Reservation[] }>('GET', `/api/reservations?date=${date}`),
  from: (date: string) => call<{ reservations: Reservation[] }>('GET', `/api/reservations?from=${date}`),
  create: (input: ReservationInput) => call<{ reservation: Reservation }>('POST', '/api/reservations', input),
  update: (id: string, input: Partial<ReservationInput>) =>
    call<{ reservation: Reservation }>('PATCH', `/api/reservations/${id}`, input),
  remove: (id: string) => call('DELETE', `/api/reservations/${id}`),
  restore: (id: string) => call('POST', `/api/reservations/${id}/restore`),
};

export type OverlapError = { code: 'overlap'; issues: Issue[] };
