import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const vi: TranslatedMessages<typeof en> = {
  title: 'Hỏi AI',
  description: 'Về khóa học và mục tiêu của bạn',
  emptyTitle: 'Hỏi về việc học của bạn',
  emptyDescription: 'Hỏi về khóa học, hạn sắp tới hoặc cách đạt mục tiêu tuần.',
  placeholder: 'Đặt câu hỏi',
  inputLabel: 'Câu hỏi cho trợ lý',
  send: 'Gửi',
  stop: 'Dừng trả lời',
  stopped: 'Câu trả lời đã dừng. Hãy hỏi lại.',
  requestFailed: 'Trợ lý chưa trả lời',
  capReachedTitle: 'Đã hết lượt hỏi tháng này',
  capReachedDescription: 'Tổ chức của bạn quy định số câu hỏi mỗi học viên được hỏi.',
  poolExhaustedTitle: 'Trợ lý hiện không khả dụng',
  poolExhaustedDescription: 'Tổ chức đã dùng hết hạn mức AI tháng này.',
  disabledTitle: 'Trợ lý đang tắt',
  disabledDescription: 'Tổ chức chưa bật gia sư AI.',
  notConfiguredTitle: 'Trợ lý hiện không khả dụng',
  notConfiguredDescription: 'Máy chủ này chưa cấu hình nhà cung cấp AI.',
  noCoursesTitle: 'Hãy tham gia một khóa học trước',
  noCoursesDescription: 'Trợ lý trả lời câu hỏi về các khóa học bạn đã ghi danh.',
  sheetTitle: 'ClassroomIO AI',
  greeting:
    'Chào {name}, tôi là trợ lý học tập của bạn. Hãy hỏi tôi về khóa học, buổi học trực tiếp hoặc mục tiêu của bạn.',
  greetingNoName:
    'Chào bạn, tôi là trợ lý học tập của bạn. Hãy hỏi tôi về khóa học, buổi học trực tiếp hoặc mục tiêu của bạn.',
  promptNext: 'Tôi nên học gì tiếp theo?',
  promptLiveClass: 'Buổi học trực tiếp tiếp theo của tôi là khi nào?',
  promptStreak: 'Chuỗi ngày học của tôi thế nào?',
  promptProgress: 'Tóm tắt tiến độ của tôi',
  placeholderAnything: 'Hỏi bất cứ điều gì',
  descriptionTutor: 'Về học viên và khóa học của bạn',
  descriptionAdmin: 'Về học viện và đội ngũ của bạn',
  greetingTutor:
    'Xin chào {name}, tôi là trợ lý giảng dạy của bạn. Hãy hỏi tôi về học viên, khóa học và bài nộp của bạn.',
  greetingTutorNoName:
    'Xin chào, tôi là trợ lý giảng dạy của bạn. Hãy hỏi tôi về học viên, khóa học và bài nộp của bạn.',
  greetingAdmin:
    'Xin chào {name}, tôi là trợ lý học viện của bạn. Hãy hỏi tôi về học viên, khóa học, đội ngũ hoặc tháng này.',
  greetingAdminNoName:
    'Xin chào, tôi là trợ lý học viện của bạn. Hãy hỏi tôi về học viên, khóa học, đội ngũ hoặc tháng này.',
  promptNudge: 'Ai cần được nhắc nhở trong tuần này?',
  promptLowestCompletion: 'Khóa học nào có tỷ lệ hoàn thành thấp nhất?',
  promptSubmissions: 'Tóm tắt các bài nộp gần đây',
  promptAnnouncement: 'Soạn một thông báo',
  promptLearnersOverall: 'Nhìn chung học viên đang học thế nào?',
  promptFastestGrowing: 'Khóa học nào đang tăng trưởng nhanh nhất?',
  promptTeam: 'Ai có trong đội ngũ của tôi?',
  promptMonth: 'Tóm tắt tháng này'
};
