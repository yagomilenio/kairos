import { toYears, YEAR_SOURCE_MONTHS } from '../../../../src/yearly';
import type { Adapter } from './common';

/** Construye 1y a partir de las velas mensuales, igual que la app. */
export function withYearly(adapter: Adapter): Adapter {
  return {
    ...adapter,
    async candles(request) {
      if (request.interval !== '1y') return adapter.candles(request);
      // Sin `before`: cortar por meses dejaría un año a medias.
      const months = await adapter.candles({ symbol: request.symbol, interval: '1M', limit: YEAR_SOURCE_MONTHS });
      const { before, limit } = request;
      return toYears(months)
        .filter((c) => before === undefined || c.time < before)
        .slice(-limit);
    },
  };
}
