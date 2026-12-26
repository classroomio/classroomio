import type { TKbSiteSilkPreset } from '@cio/utils/validation/kb';

type Rgb = [number, number, number];
type KbSilkFixedPreset = Exclude<TKbSiteSilkPreset, 'accent'>;

/** The two colours each fixed Silk preset blends: the main fold colour, then the colour its light shifts towards. */
const KB_SILK_PRESET_COLORS: Record<KbSilkFixedPreset, [string, string]> = {
  ocean: ['#0284c7', '#0d9488'],
  sunset: ['#ea580c', '#db2777'],
  violet: ['#7c3aed', '#c026d3'],
  forest: ['#047857', '#65a30d'],
  midnight: ['#172554', '#4338ca']
};

function hexToRgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);

  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** CSS colours for a preset, with the accent preset reading the live theme accent. */
function getKbSilkCssColors(preset: TKbSiteSilkPreset): [string, string] {
  if (preset === 'accent') return ['var(--landing-accent)', 'var(--landing-accent)'];

  return KB_SILK_PRESET_COLORS[preset];
}

/** A still gradient that previews a preset: used for the picker tiles. */
export function getKbSilkSwatch(preset: TKbSiteSilkPreset): string {
  const [main, shift] = getKbSilkCssColors(preset);

  return `radial-gradient(80% 90% at 20% 10%, color-mix(in oklab, ${main} 75%, #000), transparent 70%), radial-gradient(70% 80% at 90% 100%, color-mix(in oklab, ${shift} 55%, #fff 10%), transparent 70%), color-mix(in oklab, ${main} 45%, #000)`;
}

/** The flat colour behind the Silk canvas, shown before it draws or without WebGL. */
export function getKbSilkFallback(preset: TKbSiteSilkPreset): string {
  const [main] = getKbSilkCssColors(preset);

  return `color-mix(in oklab, ${main} 60%, #000)`;
}

/** The main and shifted colours the Silk shader blends. The accent preset shifts the accent towards its rotated hue. */
export function getKbSilkShaderColors(preset: TKbSiteSilkPreset, accent: Rgb): [Rgb, Rgb] {
  if (preset !== 'accent') {
    const [main, shift] = KB_SILK_PRESET_COLORS[preset];

    return [hexToRgb(main), hexToRgb(shift)];
  }

  const [red, green, blue] = accent;
  const shifted: Rgb = [red * 0.7 + blue * 0.3, green * 0.7 + red * 0.3, blue * 0.7 + green * 0.3];

  return [accent, shifted];
}
