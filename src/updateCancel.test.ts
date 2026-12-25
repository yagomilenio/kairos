import { describe, expect, it, vi } from 'vitest';

const cancel = vi.fn().mockResolvedValue(undefined);
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android' }, registerPlugin: () => ({ cancel }) }));

describe('cancelUpdate', () => {
  it('pide al plugin nativo que detenga la descarga', async () => {
    const { cancelUpdate } = await import('./update');
    await cancelUpdate();
    expect(cancel).toHaveBeenCalledOnce();
  });
});
