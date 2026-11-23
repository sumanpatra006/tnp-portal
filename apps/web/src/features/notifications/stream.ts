/** The slice of EventSource this uses, so tests can stand in for it. */
export type EventSourceLike = {
  close: () => void;
  onopen: ((event: Event) => unknown) | null;
  onerror: ((event: Event) => unknown) | null;
  addEventListener: (type: string, listener: () => void) => void;
};

/** 1 s, 2 s, 4 s ... never more than 30 s between tries. */
export const backoffMs = (attempt: number) => Math.min(30_000, 1_000 * 2 ** attempt);

/**
 * Keeps one event stream open, reconnecting with backoff when it drops. The browser's own retry
 * stops for good on some failures (an expired session answers 401), so each retry first calls
 * `beforeReconnect`, which can renew the session. Returns a function that stops everything.
 */
export function startNotificationStream(deps: {
  open: () => EventSourceLike;
  onNotification: () => void;
  onOpen: () => void;
  onDown: () => void;
  beforeReconnect: () => Promise<void>;
}) {
  let source: EventSourceLike | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  let stopped = false;

  const connect = () => {
    if (stopped) return;
    const next = deps.open();
    source = next;
    next.onopen = () => {
      attempt = 0;
      deps.onOpen();
    };
    next.addEventListener('notification', deps.onNotification);
    next.onerror = () => {
      next.close();
      deps.onDown();
      if (stopped) return;
      timer = setTimeout(() => {
        void deps.beforeReconnect().then(connect, connect);
      }, backoffMs(attempt));
      attempt += 1;
    };
  };

  connect();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    source?.close();
  };
}
