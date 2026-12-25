import { describe, expect, it } from 'vitest';
import { newAlert } from './alerts';
import { alertText } from './useAlerts';

describe('texto de la alerta', () => {
  it('no enseña el prefijo interno de las acciones', () => {
    const text = (symbol: string) => alertText(newAlert(symbol, 'above', 10, 0, 'a'));
    expect(text('US:AAPL')).toBe('AAPL: el precio ha subido hasta 10');
    expect(text('CA:FFH')).toBe('FFH.TO: el precio ha subido hasta 10');
    expect(text('BTCUSDT')).toBe('BTCUSDT: el precio ha subido hasta 10');
  });
});
