import { useEffect, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';

import { DARK_COLORS, LIGHT_COLORS } from '@/feature/common/constants/colors';
import {
  PhosphorFill,
  PhosphorRegular,
  TAB_GLYPHS,
  TAB_ICON_SIZE,
  type TabGlyph
} from '@/feature/common/constants/phosphor-font';

type TabIconSource = {
  default: ImageSourcePropType;
  selected: ImageSourcePropType;
  disabledLight: ImageSourcePropType;
  disabledDark: ImageSourcePropType;
};

export type TabIcons = Partial<Record<TabGlyph, TabIconSource>>;

let rendered: TabIcons | null = null;
let rendering: Promise<TabIcons> | null = null;

async function renderTabIcon(glyph: TabGlyph) {
  const [regular, fill, disabledLight, disabledDark] = await Promise.all([
    PhosphorRegular.getImageSource(glyph, TAB_ICON_SIZE, 'white'),
    PhosphorFill.getImageSource(glyph, TAB_ICON_SIZE, 'white'),
    PhosphorRegular.getImageSource(glyph, TAB_ICON_SIZE, LIGHT_COLORS.inkSubtle),
    PhosphorRegular.getImageSource(glyph, TAB_ICON_SIZE, DARK_COLORS.inkSubtle)
  ]);
  if (!regular || !fill || !disabledLight || !disabledDark) return null;

  return [glyph, { default: regular, selected: fill, disabledLight, disabledDark }] as const;
}

async function renderTabIcons() {
  const glyphs = Object.keys(TAB_GLYPHS) as TabGlyph[];
  const entries = await Promise.all(glyphs.map((glyph) => renderTabIcon(glyph).catch(() => null)));
  const icons: TabIcons = {};
  for (const entry of entries) {
    if (entry) icons[entry[0]] = entry[1];
  }
  rendered = icons;

  return icons;
}

/**
 * Tab bar glyphs rendered to images once per launch. Returns null until they are ready; the root layout waits for them
 * because the native tab bar does not re-measure every item when an icon arrives after its first layout.
 */
export function useTabIcons() {
  const [icons, setIcons] = useState(rendered);

  useEffect(() => {
    if (icons) return;

    let active = true;
    rendering ??= renderTabIcons();
    void rendering.then((result) => {
      if (active) setIcons(result);
    });

    return () => {
      active = false;
    };
  }, [icons]);

  return icons;
}

/** Props for a tab's `NativeTabs.Trigger.Icon`; a disabled tab gets a grey glyph because iOS 26 ignores unselected tints. */
export function tabIcon(icons: TabIcons | null, glyph: TabGlyph, disabled: boolean, isDark: boolean) {
  const icon = icons?.[glyph];
  if (!icon) return { src: undefined, renderingMode: 'template' as const };
  if (disabled) return { src: isDark ? icon.disabledDark : icon.disabledLight, renderingMode: 'original' as const };

  return { src: { default: icon.default, selected: icon.selected }, renderingMode: 'template' as const };
}
