import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

// Accesso con una password unica per tutto lo staff (variabile STAFF_PASSWORD).
// Dopo il login il browser riceve un cookie firmato valido 1 anno. Cambiando la
// password tutti i dispositivi devono rifare l'accesso.

export const COOKIE = 'tavoli_sess';
const MAX_AGE_MS = 365 * 24 * 3600 * 1000;

export type Session = { name: string | null };

export class Auth {
  private secret: string;
  private pwTag: string;

  constructor(private password: string, secret?: string) {
    this.secret = secret || crypto.createHash('sha256').update(`tavoli:${password}`).digest('hex');
    this.pwTag = crypto.createHash('sha256').update(password).digest('hex').slice(0, 12);
  }

  checkPassword(input: string): boolean {
    const a = crypto.createHash('sha256').update(input).digest();
    const b = crypto.createHash('sha256').update(this.password).digest();
    return crypto.timingSafeEqual(a, b);
  }

  private sign(payload: string): string {
    return crypto.createHmac('sha256', this.secret).update(payload).digest('base64url');
  }

  issue(name: string | null): string {
    const payload = Buffer.from(JSON.stringify({ n: name, p: this.pwTag, t: Date.now() })).toString('base64url');
    return `${payload}.${this.sign(payload)}`;
  }

  verify(token: string | undefined): Session | null {
    if (!token) return null;
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expected = this.sign(payload);
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
      if (data.p !== this.pwTag) return null;
      if (typeof data.t !== 'number' || Date.now() - data.t > MAX_AGE_MS) return null;
      return { name: typeof data.n === 'string' && data.n ? data.n : null };
    } catch {
      return null;
    }
  }

  setCookie(res: Response, token: string, secure: boolean): void {
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure, maxAge: MAX_AGE_MS, path: '/' });
  }
}

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

export function requireAuth(auth: Auth) {
  return (req: Request, res: Response, next: NextFunction) => {
    const session = auth.verify(readCookie(req, COOKIE));
    if (!session) return res.status(401).json({ error: 'Accesso richiesto' });
    res.locals.session = session;
    next();
  };
}

/** Limita i tentativi di login: 10 al minuto per indirizzo. */
export function loginLimiter() {
  const hits = new Map<string, { n: number; reset: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip ?? 'x';
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + 60_000 });
    else if (++h.n > 10) return res.status(429).json({ error: 'Troppi tentativi, riprova tra un minuto' });
    if (hits.size > 5000) hits.clear();
    next();
  };
}
