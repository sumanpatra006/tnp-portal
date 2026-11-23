import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backoffMs, startNotificationStream, type EventSourceLike } from './stream';

class FakeSource implements EventSourceLike {
  onopen: ((event: Event) => unknown) | null = null;
  onerror: ((event: Event) => unknown) | null = null;
  closed = false;
  private listeners = new Map<string, () => void>();
  addEventListener(type: string, listener: () => void) {
    this.listeners.set(type, listener);
  }
  emit(type: string) {
    this.listeners.get(type)?.();
  }
  close() {
    this.closed = true;
  }
}

function setup() {
  const sources: FakeSource[] = [];
  const events: string[] = [];
  const stop = startNotificationStream({
    open: () => {
      const s = new FakeSource();
      sources.push(s);
      return s;
    },
    onNotification: () => events.push('notification'),
    onOpen: () => events.push('open'),
    onDown: () => events.push('down'),
    beforeReconnect: () => {
      events.push('renew');
      return Promise.resolve();
    },
  });
  return { sources, events, stop };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('backoffMs', () => {
  it('doubles from one second and stops at thirty', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 10].map(backoffMs)).toEqual([
      1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000,
    ]);
  });
});

describe('notification stream', () => {
  it('reports opening and each notification', () => {
    const { sources, events } = setup();
    sources[0]?.onopen?.(new Event('x'));
    sources[0]?.emit('notification');
    expect(events).toEqual(['open', 'notification']);
  });

  it('reconnects after a drop, renewing the session first, with growing waits', async () => {
    const { sources, events } = setup();
    sources[0]?.onerror?.(new Event('x'));
    expect(sources[0]?.closed).toBe(true);
    expect(events).toEqual(['down']);

    await vi.advanceTimersByTimeAsync(999);
    expect(sources).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(events).toEqual(['down', 'renew']);
    expect(sources).toHaveLength(2);

    // Still failing: the next wait is two seconds.
    sources[1]?.onerror?.(new Event('x'));
    await vi.advanceTimersByTimeAsync(1_999);
    expect(sources).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(sources).toHaveLength(3);
  });

  it('starts the waits over once a connection has opened', async () => {
    const { sources } = setup();
    sources[0]?.onerror?.(new Event('x'));
    await vi.advanceTimersByTimeAsync(1_000);
    sources[1]?.onerror?.(new Event('x'));
    await vi.advanceTimersByTimeAsync(2_000);
    sources[2]?.onopen?.(new Event('x'));
    sources[2]?.onerror?.(new Event('x'));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sources).toHaveLength(4);
  });

  it('reconnects even when renewing the session fails', async () => {
    const sources: FakeSource[] = [];
    startNotificationStream({
      open: () => {
        const s = new FakeSource();
        sources.push(s);
        return s;
      },
      onNotification: () => {},
      onOpen: () => {},
      onDown: () => {},
      beforeReconnect: () => Promise.reject(new Error('offline')),
    });
    sources[0]?.onerror?.(new Event('x'));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sources).toHaveLength(2);
  });

  it('stops for good: closes the stream and never reconnects', async () => {
    const { sources, stop } = setup();
    sources[0]?.onerror?.(new Event('x'));
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(sources).toHaveLength(1);

    const second = setup();
    second.stop();
    expect(second.sources[0]?.closed).toBe(true);
  });
});
