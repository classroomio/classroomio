export const KB_SIDEBAR_DEFAULT_WIDTH = 244;
export const KB_SIDEBAR_MIN_WIDTH = 200;
export const KB_SIDEBAR_MAX_WIDTH = 420;
export const KB_SIDEBAR_WIDTH_STORAGE_KEY = 'classroomio-kb-sidebar-width';

export const KB_SIDEBAR_ACTIVE_ROW_CLASS =
  'ui:bg-primary/10 ui:text-primary ui:hover:bg-primary/10 ui:dark:bg-primary/20 ui:dark:hover:bg-primary/20 font-medium';

export function clampKbSidebarWidth(width: number) {
  return Math.min(KB_SIDEBAR_MAX_WIDTH, Math.max(KB_SIDEBAR_MIN_WIDTH, width));
}
