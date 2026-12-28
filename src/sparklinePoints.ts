/** Puntos de una polilínea que ocupa width×height, con 1 px de margen arriba y abajo. */
export function sparklinePoints(values: readonly number[], width: number, height: number): string {
  if (values.length < 2) return '';
  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  return values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = range === 0 ? height / 2 : height - 1 - ((v - min) / range) * (height - 2);
      return `${+x.toFixed(2)},${+y.toFixed(2)}`;
    })
    .join(' ');
}
