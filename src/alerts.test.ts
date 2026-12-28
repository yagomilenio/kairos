import { describe, expect, it } from 'vitest';
import {
  alertsKey,
  canCreateAlert,
  evaluateAlerts,
  inferDir,
  lineLevel,
  loadAlerts,
  newAlert,
  reached,
  saveAlerts,
  type PriceAlert,
} from './alerts';
import type { KV } from './drawings';

const memStore = (): KV & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
};

const A = (id: string, dir: 'above' | 'below', price: number, extra: Partial<PriceAlert> = {}): PriceAlert => ({
  ...newAlert('BTCUSDT', dir, price, 0, id),
  ...extra,
});

describe('reached', () => {
  it('dispara al alcanzar o superar el nivel en su dirección', () => {
    expect(reached('above', 100, 100)).toBe(true);
    expect(reached('above', 100, 101)).toBe(true);
    expect(reached('above', 100, 99)).toBe(false);
    expect(reached('below', 100, 100)).toBe(true);
    expect(reached('below', 100, 99)).toBe(true);
    expect(reached('below', 100, 101)).toBe(false);
  });
  it('ignora valores no válidos', () => {
    expect(reached('above', 100, Infinity)).toBe(false);
    expect(reached('below', 100, 0)).toBe(false);
    expect(reached('below', 100, NaN)).toBe(false);
    expect(reached('above', NaN, 101)).toBe(false);
  });
});

describe('evaluateAlerts', () => {
  it('la primera lectura ya dispara si el nivel está superado', () => {
    const r = evaluateAlerts([A('a', 'above', 100)], 'BTCUSDT', 150, 1);
    expect(r.fired.map((a) => a.id)).toEqual(['a']);
  });

  it('dispara una vez y la marca como disparada', () => {
    const r1 = evaluateAlerts([A('a', 'above', 100)], 'BTCUSDT', 101, 5);
    expect(r1.fired.map((a) => a.id)).toEqual(['a']);
    expect(r1.alerts[0].firedAt).toBe(5);
    // Un segundo cruce posterior no la vuelve a disparar.
    const r2 = evaluateAlerts(r1.alerts, 'BTCUSDT', 101, 9);
    expect(r2.fired).toEqual([]);
    expect(r2.alerts[0].firedAt).toBe(5);
  });

  it('un salto de varios niveles dispara todos los atravesados y solo esos', () => {
    const alerts = [
      A('a', 'above', 100),
      A('b', 'above', 110),
      A('c', 'above', 120),
      A('d', 'above', 200),
      A('e', 'below', 90),
    ];
    const r = evaluateAlerts(alerts, 'BTCUSDT', 125, 7);
    expect(r.fired.map((a) => a.id).sort()).toEqual(['a', 'b', 'c']);
    expect(r.alerts.find((a) => a.id === 'd')!.firedAt).toBeNull();
    expect(r.alerts.find((a) => a.id === 'e')!.firedAt).toBeNull();
  });

  it('no toca alertas ya disparadas, aunque se vuelva a cruzar su nivel', () => {
    const done = A('a', 'above', 100, { firedAt: 3 });
    const r = evaluateAlerts([done], 'BTCUSDT', 110, 8);
    expect(r.fired).toEqual([]);
    expect(r.alerts[0].firedAt).toBe(3);
  });

  it('ignora alertas de otros símbolos', () => {
    const other = { ...A('x', 'above', 100), symbol: 'ETHUSDT' };
    const r = evaluateAlerts([other], 'BTCUSDT', 110, 1);
    expect(r.fired).toEqual([]);
  });

  it('no muta la entrada', () => {
    const alerts = [A('a', 'above', 100)];
    const snap = JSON.stringify(alerts);
    evaluateAlerts(alerts, 'BTCUSDT', 101, 1);
    expect(JSON.stringify(alerts)).toBe(snap);
  });
});

describe('inferDir', () => {
  it('por encima si el nivel está sobre el último precio, por debajo en otro caso', () => {
    expect(inferDir(110, 100)).toBe('above');
    expect(inferDir(90, 100)).toBe('below');
  });
});

describe('persistencia', () => {
  it('guarda y carga por símbolo', () => {
    const s = memStore();
    const a = A('a', 'above', 100, { firedAt: 4 });
    expect(saveAlerts(s, 'BTCUSDT', [a])).toBe(true);
    expect(s.data.has(alertsKey('BTCUSDT'))).toBe(true);
    expect(loadAlerts(s, 'BTCUSDT')).toEqual([a]);
    expect(loadAlerts(s, 'ETHUSDT')).toEqual([]);
  });
  it('JSON corrupto o con forma inválida devuelve lista vacía', () => {
    const s = memStore();
    s.setItem(alertsKey('BTCUSDT'), '{no es json');
    expect(loadAlerts(s, 'BTCUSDT')).toEqual([]);
    s.setItem(alertsKey('BTCUSDT'), '{"a":1}');
    expect(loadAlerts(s, 'BTCUSDT')).toEqual([]);
  });
  it('descarta entradas inválidas y conserva las buenas', () => {
    const s = memStore();
    s.setItem(
      alertsKey('BTCUSDT'),
      JSON.stringify([
        { id: 'ok', dir: 'below', price: 50, createdAt: 1, firedAt: null },
        { id: 'neg', dir: 'below', price: -5 },
        { id: 'dir', dir: 'sideways', price: 5 },
        { dir: 'above', price: 5 },
        null,
      ]),
    );
    expect(loadAlerts(s, 'BTCUSDT').map((a) => a.id)).toEqual(['ok']);
  });
  it('saveAlerts devuelve false si el almacenamiento falla', () => {
    const bad: KV = {
      getItem: () => null,
      setItem: () => {
        throw new Error('cuota');
      },
      removeItem: () => {},
    };
    expect(saveAlerts(bad, 'BTCUSDT', [])).toBe(false);
  });
});

describe('canCreateAlert', () => {
  it('admite niveles por encima y por debajo del precio', () => {
    expect(canCreateAlert(101, 100)).toBe(true);
    expect(canCreateAlert(99, 100)).toBe(true);
  });
  it('rechaza el precio actual, que no contaría como cruce', () => {
    expect(canCreateAlert(100, 100)).toBe(false);
  });
  it('rechaza niveles no válidos o sin precio', () => {
    expect(canCreateAlert(NaN, 100)).toBe(false);
    expect(canCreateAlert(0, 100)).toBe(false);
    expect(canCreateAlert(100, null)).toBe(false);
  });
});

describe('líneas dibujadas', () => {
  const line = { drawing: 'd1', kind: 'trend' as const, points: [{ t: 0, p: 100 }, { t: 10, p: 200 }] };
  const id = (t: number) => t;

  it('el nivel sigue la pendiente y respeta el alcance del trazo', () => {
    expect(lineLevel(line, id, 5)).toBe(150);
    expect(lineLevel(line, id, 20)).toBeNull();
    expect(lineLevel({ ...line, kind: 'ray' }, id, 20)).toBe(300);
    expect(lineLevel({ ...line, kind: 'extended' }, id, -5)).toBe(50);
  });

  it('dispara al cruzar el nivel del momento', () => {
    const a = [A('l', 'above', 100, { line })];
    expect(evaluateAlerts(a, 'BTCUSDT', 140, 5).fired).toHaveLength(0);
    expect(evaluateAlerts(a, 'BTCUSDT', 160, 5).fired).toHaveLength(1);
  });

  it('se conserva al guardar y cargar', () => {
    const store = memStore();
    saveAlerts(store, 'BTCUSDT', [A('l', 'above', 100, { line })]);
    expect(loadAlerts(store, 'BTCUSDT')[0].line).toEqual(line);
  });
});
