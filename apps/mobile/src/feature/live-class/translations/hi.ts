import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const hi: TranslatedMessages<typeof en> = {
  upcomingTitle: 'आगामी लाइव क्लास',
  liveNow: 'अभी लाइव',
  timeRange: '{day}, {start}–{end}',
  timeAt: '{day}, {start}',
  courseWithHost: '{course} · {host}',
  register: 'रजिस्टर करें',
  registered: 'रजिस्टर हो गया',
  cancelRegistration: 'रजिस्ट्रेशन रद्द करें',
  joinNow: 'अभी जुड़ें',
  addToCalendar: 'कैलेंडर में जोड़ें',
  paidCourse: 'भाग लेने के लिए वेबसाइट पर नामांकन करें।',
  registerFailed: 'आपका रजिस्ट्रेशन नहीं हुआ',
  unregisterFailed: 'आपका रजिस्ट्रेशन रद्द नहीं हुआ',
  calendarFailed: 'कैलेंडर नहीं खुला',
  liveToday: 'आज लाइव',
  registeredHint: 'कैलेंडर में जोड़ने या रद्द करने के विकल्प दिखाता है',
  openSchedule: 'शेड्यूल खोलें',
  today: 'आज',
  tomorrow: 'कल',
  nextWeekday: 'अगला {day}',
  dayAtTime: '{day} · {time}',
  detailWithLength: '{lead} · {minutes} मिनट',
  cohortGoalDue: 'कोहोर्ट लक्ष्य की अंतिम तिथि · {cohort}',
  scheduleTitle: 'शेड्यूल',
  scheduleOffline: 'आपका सहेजा हुआ शेड्यूल दिख रहा है। लाइव सत्र में शामिल होने के लिए कनेक्शन चाहिए।',
  scheduleLoadError: 'आपका शेड्यूल लोड नहीं हुआ',
  scheduleEmptyTitle: 'कुछ भी निर्धारित नहीं',
  scheduleEmptyDescription: 'आपके कोर्स की लाइव क्लास और कोहोर्ट की अंतिम तिथियाँ उनकी तारीखों के साथ दिखती हैं।'
};
