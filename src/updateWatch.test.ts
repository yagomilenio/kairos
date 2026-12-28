import { describe, expect, it, vi } from 'vitest';
import { RECHECK_MS, watchUpdates } from './update';

const flush = () => new Promise((r) => setTimeout(r, 0));

function fakeDoc() {
  const target = new EventTarget();
  return Object.assign(target, { visibilityState: 'visible' as DocumentVisibilityState });
}

describe('watchUpdates', () => {
  it('vuelve a buscar al regresar a primer plano, pasado el intervalo', async () => {
    const doc = fakeDoc();
    let time = 0;
    const update = { version: '1.3', apkUrl: 'https://example.com/a.apk' };
    const check = vi.fn().mockResolvedValueOnce(null).mockResolvedValue(update);
    const onUpdate = vi.fn();
    const stop = watchUpdates(onUpdate, doc, check, () => time);
    await flush();

    doc.dispatchEvent(new Event('visibilitychange'));
    expect(check).toHaveBeenCalledTimes(1);

    time = RECHECK_MS;
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(check).toHaveBeenCalledTimes(1);

    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(onUpdate).toHaveBeenCalledWith(update);

    stop();
    time = RECHECK_MS * 2;
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('tras un fallo reintenta sin esperar', async () => {
    const doc = fakeDoc();
    const check = vi.fn().mockRejectedValue(new Error('sin red'));
    watchUpdates(vi.fn(), doc, check, () => 0);
    await flush();
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(check).toHaveBeenCalledTimes(2);
  });
});
