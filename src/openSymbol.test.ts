import { beforeEach, describe, expect, it, vi } from 'vitest';

const load = async () => {
  vi.resetModules();
  return import('./openSymbol');
};

describe('abrir un símbolo desde un widget o una notificación', () => {
  let open: Awaited<ReturnType<typeof load>>;
  beforeEach(async () => {
    open = await load();
  });

  it('guarda el que llega antes de que la app esté montada y lo entrega una vez', () => {
    open.deliverSymbol('ETHUSDT');
    const first = vi.fn();
    open.onOpenSymbol(first)();
    const second = vi.fn();
    open.onOpenSymbol(second);
    expect(first.mock.calls).toEqual([['ETHUSDT']]);
    expect(second).not.toHaveBeenCalled();
  });

  it('con la app abierta llega al momento', () => {
    const h = vi.fn();
    open.onOpenSymbol(h);
    open.deliverSymbol('US:AAPL');
    expect(h.mock.calls).toEqual([['US:AAPL']]);
  });

  it('descarta lo que no es un símbolo', () => {
    const h = vi.fn();
    open.onOpenSymbol(h);
    for (const bad of [undefined, 7, '', '../x', '<img>']) open.deliverSymbol(bad);
    expect(h).not.toHaveBeenCalled();
  });
});
