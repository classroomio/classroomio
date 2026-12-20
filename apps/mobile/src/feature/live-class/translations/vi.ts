import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const vi: TranslatedMessages<typeof en> = {
  upcomingTitle: 'Lớp trực tiếp sắp tới',
  liveNow: 'Đang diễn ra',
  timeRange: '{day}, {start}–{end}',
  timeAt: '{day}, {start}',
  courseWithHost: '{course} · {host}',
  register: 'Đăng ký',
  registered: 'Đã đăng ký',
  cancelRegistration: 'Hủy đăng ký',
  joinNow: 'Tham gia ngay',
  addToCalendar: 'Thêm vào lịch',
  paidCourse: 'Ghi danh trên trang web để tham gia.',
  registerFailed: 'Chưa đăng ký được',
  unregisterFailed: 'Chưa hủy được đăng ký',
  calendarFailed: 'Không mở được lịch',
  liveToday: 'Trực tiếp hôm nay',
  registeredHint: 'Hiện tùy chọn thêm vào lịch hoặc hủy',
  openSchedule: 'Mở lịch',
  today: 'Hôm nay',
  tomorrow: 'Ngày mai',
  nextWeekday: '{day} tuần sau',
  dayAtTime: '{day} · {time}',
  detailWithLength: '{lead} · {minutes} phút',
  cohortGoalDue: 'Hạn mục tiêu nhóm học · {cohort}',
  scheduleTitle: 'Lịch',
  scheduleOffline: 'Đang hiển thị lịch đã lưu. Cần có kết nối để tham gia buổi học trực tiếp.',
  scheduleLoadError: 'Không tải được lịch của bạn',
  scheduleEmptyTitle: 'Chưa có lịch nào',
  scheduleEmptyDescription: 'Các buổi học trực tiếp và hạn của nhóm học trong khóa học được liệt kê kèm ngày.'
};
