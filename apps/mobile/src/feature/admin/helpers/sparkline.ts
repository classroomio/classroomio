/** An SVG path through `values`, scaled to fill `width` by `height` with the lowest value on the bottom edge. */
export function sparklinePath(values: number[], width: number, height: number, inset = 2) {
  if (values.length === 0) return '';

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min;
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const usable = height - inset * 2;

  return values
    .map((value, index) => {
      const x = index * step;
      const y = range === 0 ? height / 2 : inset + usable - ((value - min) / range) * usable;

      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}
