import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  interpolate,
  interpolateColor,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  type SharedValue
} from 'react-native-reanimated';

import { GUTTER, SPACING } from '@/feature/common/constants/layout';
import { useTheme } from '@/feature/common/helpers/use-theme';

const DOT = 6;
const ACTIVE_DOT_WIDTH = 18;

/** One page dot that widens and takes the primary colour as `progress` approaches its index. */
function PageDot({ index, progress }: { index: number; progress: SharedValue<number> }) {
  const { colors } = useTheme();
  const activeColor = colors.primary;
  const restColor = colors.borderStrong;

  const style = useAnimatedStyle(() => {
    const nearness = Math.max(0, 1 - Math.abs(progress.get() - index));

    return {
      width: interpolate(nearness, [0, 1], [DOT, ACTIVE_DOT_WIDTH]),
      backgroundColor: interpolateColor(nearness, [0, 1], [restColor, activeColor])
    };
  });

  return <Animated.View style={[styles.dot, style]} />;
}

type PagedCarouselProps<Item> = {
  items: Item[];
  itemWidth: number;
  keyOf: (item: Item) => string;
  renderItem: (item: Item) => ReactNode;
  gap?: number;
};

/** A horizontal row that snaps item by item, bleeding to the screen edges, with a dot per item under it. */
export function PagedCarousel<Item>({
  items,
  itemWidth,
  keyOf,
  renderItem,
  gap = SPACING.sm
}: PagedCarouselProps<Item>) {
  const interval = itemWidth + gap;
  const offset = useSharedValue(0);
  const maxOffset = useSharedValue(0);
  const lastIndex = items.length - 1;

  const onScroll = useAnimatedScrollHandler((event) => {
    offset.set(event.contentOffset.x);
    maxOffset.set(Math.max(0, event.contentSize.width - event.layoutMeasurement.width));
  });

  const progress = useDerivedValue(() => {
    const max = maxOffset.get();
    if (max <= 0) return 0;

    return interpolate(offset.get(), [0, max], [0, lastIndex], 'clamp');
  });

  return (
    <View style={styles.root}>
      <Animated.ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={interval}
        snapToAlignment="start"
        decelerationRate="fast"
        onScroll={onScroll}
        scrollEventThrottle={16}
        style={styles.bleed}
        contentContainerStyle={[styles.content, { gap }]}
      >
        {items.map((item) => (
          <View key={keyOf(item)} style={{ width: itemWidth }}>
            {renderItem(item)}
          </View>
        ))}
      </Animated.ScrollView>
      {items.length > 1 ? (
        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {items.map((item, dotIndex) => (
            <PageDot key={keyOf(item)} index={dotIndex} progress={progress} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: SPACING.sm },
  bleed: { marginHorizontal: -GUTTER },
  content: { paddingHorizontal: GUTTER, paddingVertical: SPACING.xxs },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: SPACING.xs },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 }
});
