import { useEffect, useRef, useState } from 'react';

export type LiveStatus = 'connecting' | 'online' | 'offline';

/**
 * Collegamento in tempo reale con il server.
 * `onChange(dates)` viene chiamata quando qualcuno modifica le prenotazioni;
 * `onChange(null)` quando bisogna ricaricare tutto (riconnessione, ritorno sull'app).
 */
export function useLive(enabled: boolean, onChange: (dates: string[] | null) => void): LiveStatus {
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const cb = useRef(onChange);
  cb.current = onChange;

  useEffect(() => {
    if (!enabled) return;
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let closed = false;

    const connect = () => {
      es?.close();
      es = new EventSource('/api/events');
      es.addEventListener('hello', () => {
        setStatus('online');
        cb.current(null);
      });
      es.addEventListener('change', (e) => {
        try {
          cb.current(JSON.parse((e as MessageEvent).data).dates);
        } catch {
          cb.current(null);
        }
      });
      es.onerror = () => {
        setStatus('offline');
        if (es?.readyState === EventSource.CLOSED && !closed) {
          clearTimeout(retry);
          retry = setTimeout(connect, 4000);
        }
      };
    };
    connect();

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (!es || es.readyState === EventSource.CLOSED) connect();
      else cb.current(null);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    // Rete di sicurezza: ricarica comunque ogni minuto.
    const poll = setInterval(() => document.visibilityState === 'visible' && cb.current(null), 60_000);

    return () => {
      closed = true;
      es?.close();
      clearTimeout(retry);
      clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
    };
  }, [enabled]);

  return status;
}
