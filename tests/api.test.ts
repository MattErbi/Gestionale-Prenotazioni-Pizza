import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from '../server/app';
import { Auth } from '../server/auth';
import { createPool, migrate } from '../server/db';

const pool = createPool(process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/tavoli_test');
const { app, closeRealtime } = createApp({ pool, auth: new Auth('segreta') });
let server: Server;
let base = '';
let cookie = '';

async function api(method: string, path: string, body?: unknown, withCookie = true) {
  const r = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(withCookie && cookie ? { Cookie: cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await r.json().catch(() => null);
  return { status: r.status, json, headers: r.headers };
}

beforeAll(async () => {
  await migrate(pool);
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  closeRealtime();
  await new Promise((r) => server.close(r));
  await pool.end();
});

beforeEach(async () => {
  await pool.query('DELETE FROM reservations');
});

describe('accesso', () => {
  it('rifiuta senza login e con password errata', async () => {
    expect((await api('GET', '/api/reservations?date=2026-12-18', undefined, false)).status).toBe(401);
    expect((await api('POST', '/api/login', { password: 'no' }, false)).status).toBe(401);
  });

  it('accede con la password corretta', async () => {
    const r = await api('POST', '/api/login', { password: 'segreta', name: 'Marco' }, false);
    expect(r.status).toBe(200);
    cookie = r.headers.get('set-cookie')!.split(';')[0];
    expect((await api('GET', '/api/me')).json).toEqual({ name: 'Marco' });
  });
});

describe('prenotazioni', () => {
  beforeAll(async () => {
    if (!cookie) {
      const r = await api('POST', '/api/login', { password: 'segreta', name: 'Marco' }, false);
      cookie = r.headers.get('set-cookie')!.split(';')[0];
    }
  });

  const base4 = { date: '2026-12-18', tableId: '4', start: 1230, people: 4 };

  it('crea con soli persone e orario, poi modifica, sposta e cancella', async () => {
    const c = await api('POST', '/api/reservations', base4);
    expect(c.status).toBe(201);
    const r = c.json.reservation;
    expect(r).toMatchObject({ tableId: '4', start: 1230, people: 4, name: null, status: 'prenotata', createdBy: 'Marco' });

    const u = await api('PATCH', `/api/reservations/${r.id}`, { start: 1260, people: 5, tableId: 'M1' });
    expect(u.status).toBe(200);
    expect(u.json.reservation).toMatchObject({ start: 1260, people: 5, tableId: 'M1' });

    const list = await api('GET', '/api/reservations?date=2026-12-18');
    expect(list.json.reservations).toHaveLength(1);

    expect((await api('DELETE', `/api/reservations/${r.id}`)).status).toBe(200);
    expect((await api('GET', '/api/reservations?date=2026-12-18')).json.reservations).toHaveLength(0);

    expect((await api('POST', `/api/reservations/${r.id}/restore`)).status).toBe(200);
    expect((await api('GET', '/api/reservations?date=2026-12-18')).json.reservations).toHaveLength(1);
  });

  it('blocca la doppia prenotazione senza conferma e la accetta se confermata', async () => {
    const first = (await api('POST', '/api/reservations', base4)).json.reservation;
    const dup = await api('POST', '/api/reservations', { ...base4, people: 2 });
    expect(dup.status).toBe(409);
    expect(dup.json.code).toBe('overlap');
    expect(dup.json.issues[0]).toMatchObject({ level: 'conflict', reservationId: first.id });

    const forced = await api('POST', '/api/reservations', { ...base4, people: 2, ack: [first.id] });
    expect(forced.status).toBe(201);
  });

  it('secondo turno: richiede conferma perché il primo turno non ha orario di uscita', async () => {
    const first = (await api('POST', '/api/reservations', { ...base4, start: 1140 })).json.reservation;
    const second = await api('POST', '/api/reservations', { ...base4, start: 1290 });
    expect(second.status).toBe(409);
    expect(second.json.issues[0].level).toBe('warning');
    expect((await api('POST', '/api/reservations', { ...base4, start: 1290, ack: [first.id] })).status).toBe(201);
  });

  it('nessuna conferma se il primo turno si libera prima', async () => {
    await api('POST', '/api/reservations', { ...base4, start: 1020, end: 1170 });
    expect((await api('POST', '/api/reservations', { ...base4, start: 1170 })).status).toBe(201);
  });

  it('richieste simultanee sullo stesso tavolo: ne passa una sola', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => api('POST', '/api/reservations', { ...base4, tableId: 'B2' })),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(4);
  });

  it('spostare su un tavolo occupato allo stesso orario richiede conferma', async () => {
    const a = (await api('POST', '/api/reservations', { ...base4, tableId: '7' })).json.reservation;
    const b = (await api('POST', '/api/reservations', { ...base4, tableId: '8' })).json.reservation;
    expect((await api('PATCH', `/api/reservations/${b.id}`, { tableId: '7' })).status).toBe(409);
    expect((await api('PATCH', `/api/reservations/${b.id}`, { tableId: '7', ack: [a.id] })).status).toBe(200);
    // Modificare solo il nome non richiede conferme
    expect((await api('PATCH', `/api/reservations/${b.id}`, { name: 'Rossi' })).status).toBe(200);
  });

  it("segnare 'arrivati' libera i clienti precedenti dello stesso tavolo", async () => {
    const a = (await api('POST', '/api/reservations', { ...base4, start: 1140, status: 'arrivati' })).json.reservation;
    const b = (await api('POST', '/api/reservations', { ...base4, start: 1290, ack: [a.id] })).json.reservation;
    await api('PATCH', `/api/reservations/${b.id}`, { status: 'arrivati' });
    const list = (await api('GET', '/api/reservations?date=2026-12-18')).json.reservations;
    expect(list.find((r: any) => r.id === a.id).status).toBe('liberato');
  });

  it('gestisce orari dopo mezzanotte e prenotazioni future', async () => {
    expect((await api('POST', '/api/reservations', { ...base4, start: 1500 })).status).toBe(201);
    await api('POST', '/api/reservations', { ...base4, date: '2027-01-05' });
    const future = await api('GET', '/api/reservations?from=2026-12-18');
    expect(future.json.reservations.map((r: any) => r.date)).toEqual(['2026-12-18', '2027-01-05']);
  });

  it('valida i dati', async () => {
    expect((await api('POST', '/api/reservations', { ...base4, tableId: '13' })).status).toBe(400);
    expect((await api('POST', '/api/reservations', { ...base4, people: 0 })).status).toBe(400);
    expect((await api('POST', '/api/reservations', { ...base4, start: 100 })).status).toBe(400);
    expect((await api('POST', '/api/reservations', { tableId: '4', start: 1230, people: 2 })).status).toBe(400);
  });
});

describe('tempo reale', () => {
  it('notifica gli altri dispositivi quando cambia una prenotazione', async () => {
    const ctrl = new AbortController();
    const r = await fetch(base + '/api/events', { headers: { Cookie: cookie }, signal: ctrl.signal });
    expect(r.status).toBe(200);
    const reader = r.body!.getReader();
    const dec = new TextDecoder();
    let buf = '';
    await reader.read(); // hello
    await api('POST', '/api/reservations', { date: '2026-12-20', tableId: '9', start: 1200, people: 3 });
    while (!buf.includes('event: change')) buf += dec.decode((await reader.read()).value);
    expect(buf).toContain('"dates":["2026-12-20"]');
    ctrl.abort();
  });
});
