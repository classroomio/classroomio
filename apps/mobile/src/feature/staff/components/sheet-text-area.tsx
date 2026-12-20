import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useState, type ComponentProps } from 'react';
import { StyleSheet } from 'react-native';

import { RADII, SPACING } from '@/feature/common/constants/layout';
import { TEXT_VARIANTS } from '@/feature/common/constants/typography';
import { useTheme } from '@/feature/common/helpers/use-theme';

type SheetTextAreaProps = ComponentProps<typeof BottomSheetTextInput> & { invalid?: boolean };

/** A multi-line text field for use inside a sheet, so the sheet rises with the keyboard. */
export function SheetTextArea({ invalid = false, onFocus, onBlur, style, ...props }: SheetTextAreaProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const borderColor = invalid ? colors.danger : focused ? colors.primary : colors.border;

  return (
    <BottomSheetTextInput
      multiline
      textAlignVertical="top"
      placeholderTextColor={colors.inkSubtle}
      selectionColor={colors.primary}
      cursorColor={colors.primary}
      {...props}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      style={[styles.input, { color: colors.ink, backgroundColor: colors.surface, borderColor }, style]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    ...TEXT_VARIANTS.body,
    minHeight: 112,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.sm,
    borderWidth: 1,
    borderRadius: RADII.input,
    borderCurve: 'continuous'
  }
});
