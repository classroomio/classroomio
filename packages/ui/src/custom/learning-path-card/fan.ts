export interface LearningPathFanCourse {
  title: string;
  coverImage?: string | null;
}

export const FAN_MAX_COVERS = 3;

const FAN_SLOTS = {
  1: ['center'],
  2: ['left', 'right'],
  3: ['left', 'center', 'right']
} as const;

export type LearningPathFanSlot = (typeof FAN_SLOTS)[keyof typeof FAN_SLOTS][number];

export const FAN_SLOT_CLASSES: Record<LearningPathFanSlot, string> = {
  left: 'ui:group-hover/stack:-translate-x-[62px] ui:group-hover/stack:-translate-y-[54px] ui:group-hover/stack:-rotate-9 ui:group-focus-within/stack:-translate-x-[62px] ui:group-focus-within/stack:-translate-y-[54px] ui:group-focus-within/stack:-rotate-9',
  center:
    'ui:group-hover/stack:-translate-y-[72px] ui:group-hover/stack:delay-50 ui:group-focus-within/stack:-translate-y-[72px] ui:group-focus-within/stack:delay-50',
  right:
    'ui:group-hover/stack:translate-x-[62px] ui:group-hover/stack:-translate-y-[54px] ui:group-hover/stack:rotate-9 ui:group-hover/stack:delay-100 ui:group-focus-within/stack:translate-x-[62px] ui:group-focus-within/stack:-translate-y-[54px] ui:group-focus-within/stack:rotate-9 ui:group-focus-within/stack:delay-100'
};

/**
 * Decides what the hover fan of a path card shows: one cover for a single
 * course, up to three covers, or two covers plus a "+N" tile past three
 * courses. `showAddFirstCourse` adds a dashed ghost leaf for an empty path.
 */
export function getFanLayout(
  courseCount: number,
  previewCourses: LearningPathFanCourse[],
  showAddFirstCourse: boolean
) {
  const hasMoreTile = courseCount > FAN_MAX_COVERS;
  const covers = previewCourses.slice(0, hasMoreTile ? FAN_MAX_COVERS - 1 : FAN_MAX_COVERS);
  const leafCount = Math.min(covers.length + (hasMoreTile ? 1 : 0), FAN_MAX_COVERS);
  const slots = leafCount > 0 ? FAN_SLOTS[leafCount as 1 | 2 | 3] : [];
  const underlayCount = courseCount === 1 ? 0 : hasMoreTile ? 2 : 1;

  return {
    covers,
    slots,
    hasMoreTile,
    hiddenCount: Math.max(courseCount - 2, 0),
    hasFan: leafCount > 0 || showAddFirstCourse,
    showAddFirstCourse,
    underlayCount
  };
}
