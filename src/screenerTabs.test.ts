import { describe, expect, it } from 'vitest';
import { tabForKey } from './screenerTabs';

describe('tabForKey', () => {
  it('las flechas pasan a la pestaña vecina y dan la vuelta', () => {
    expect(tabForKey('ArrowRight', 'crypto')).toBe('stocks');
    expect(tabForKey('ArrowRight', 'stocks')).toBe('crypto');
    expect(tabForKey('ArrowLeft', 'crypto')).toBe('stocks');
    expect(tabForKey('ArrowLeft', 'stocks')).toBe('crypto');
  });

  it('Inicio y Fin van a los extremos', () => {
    expect(tabForKey('Home', 'stocks')).toBe('crypto');
    expect(tabForKey('End', 'crypto')).toBe('stocks');
  });

  it('ignora el resto de teclas', () => {
    expect(tabForKey('Enter', 'crypto')).toBeNull();
    expect(tabForKey('Escape', 'stocks')).toBeNull();
  });
});
