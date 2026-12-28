import { afterEach, describe, expect, it, vi } from 'vitest';
import { timeoutSignal } from './abort';

describe('timeoutSignal', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('no usa AbortSignal.any ni AbortSignal.timeout', () => {
    const { any, timeout } = AbortSignal;
    Object.assign(AbortSignal, { any: undefined, timeout: undefined });
    try {
      expect(timeoutSignal(1000, new AbortController().signal).aborted).toBe(false);
    } finally {
      Object.assign(AbortSignal, { any, timeout });
    }
  });

  it('aborta al vencer el plazo', () => {
    vi.useFakeTimers();
    const signal = timeoutSignal(1000);
    vi.advanceTimersByTime(999);
    expect(signal.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect((signal.reason as DOMException).name).toBe('TimeoutError');
  });

  it('aborta con la señal externa, antes o después de crearse', () => {
    const ac = new AbortController();
    const later = timeoutSignal(1000, ac.signal);
    ac.abort('fuera');
    expect(later.reason).toBe('fuera');
    expect(timeoutSignal(1000, ac.signal).reason).toBe('fuera');
  });
});
