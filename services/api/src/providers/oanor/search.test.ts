import { describe, expect, it } from 'vitest';
import { createOanor } from '.';
import { ServiceError } from '../common';
import type { OanorMarket } from './types';

const match = { provider: 'oanor' as const, symbol: 'ZA:NPN', name: 'Naspers', exchange: 'JSE', currency: 'ZAR' };
const works: OanorMarket = { prefix: 'ZA', exchange: 'JSE', currency: 'ZAR', search: async () => [match] };
const fails: OanorMarket = {
  prefix: 'AE',
  exchange: 'ADX/DFM',
  currency: 'AED',
  search: async () => {
    throw new ServiceError('quota_exceeded', 'sin cupo');
  },
};

describe('búsqueda de oanor', () => {
  it('conserva los resultados si falla un mercado', async () => {
    await expect(createOanor({ key: 'k' }, [fails, works]).search('npn')).resolves.toEqual([match]);
  });

  it('informa del fallo si no hay ningún resultado', async () => {
    await expect(createOanor({ key: 'k' }, [fails]).search('npn')).rejects.toMatchObject({ code: 'quota_exceeded' });
  });
});
