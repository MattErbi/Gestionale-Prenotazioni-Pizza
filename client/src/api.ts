import type { Issue, Reservation, Status } from '../../shared/logic';

export class ApiError extends Error {
  constructor(public status: number, message: string, public data: any) {
    super(message);
  }
}

let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Connessione assente: controlla internet e riprova', null);
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401 && url !== '/api/login') onUnauthorized();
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
  me: () => call<{ name: string | null }>('GET', '/api/me'),
  login: (password: string, name: string) => call<{ name: string | null }>('POST', '/api/login', { password, name }),
  logout: () => call('POST', '/api/logout'),
  day: (date: string) => call<{ reservations: Reservation[] }>('GET', `/api/reservations?date=${date}`),
  from: (date: string) => call<{ reservations: Reservation[] }>('GET', `/api/reservations?from=${date}`),
  create: (input: ReservationInput) => call<{ reservation: Reservation }>('POST', '/api/reservations', input),
  update: (id: string, input: Partial<ReservationInput>) =>
    call<{ reservation: Reservation }>('PATCH', `/api/reservations/${id}`, input),
  remove: (id: string) => call('DELETE', `/api/reservations/${id}`),
  restore: (id: string) => call('POST', `/api/reservations/${id}/restore`),
};

export type OverlapError = { code: 'overlap'; issues: Issue[] };
