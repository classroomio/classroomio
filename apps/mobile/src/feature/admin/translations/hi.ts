import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const hi: TranslatedMessages<typeof en> = {
  newThisMonth: { one: 'इस महीने +{count}', other: 'इस महीने +{count}' },
  activeThisWeek: 'इस सप्ताह सक्रिय',
  completion: 'पूर्णता',
  certificates: 'प्रमाणपत्र',
  learnerTrendA11y: 'पिछले 30 दिनों में शिक्षार्थी',
  courses: 'कोर्स',
  draftCount: { one: '{count} ड्राफ़्ट', other: '{count} ड्राफ़्ट' },
  tutors: 'ट्यूटर',
  seatsLeft: 'शेष सीटें',
  loginDayA11y: '{day}: {count}',
  needsAttention: 'आपके ध्यान की ज़रूरत',
  nothingNeedsAttention: 'कोई ड्राफ़्ट कोर्स बाकी नहीं है।',
  planUsage: 'प्लान उपयोग',
  topCourses: 'शीर्ष कोर्स',
  seeAll: 'सभी देखें',
  noCourses: 'अभी कोई प्रकाशित कोर्स नहीं है।',
  tutorActivity: 'ट्यूटर गतिविधि',
  noTutors: 'अभी कोई ट्यूटर नहीं है।',
  seeAllCount: 'सभी {count} देखें',
  peopleFootnote: 'भूमिकाएँ और बिलिंग वेब पर प्रबंधित होती हैं।',
  add: 'जोड़ें',
  addPeople: 'लोग जोड़ें',
  emailsLabel: 'ईमेल पते',
  emailsPlaceholder: 'name@example.com',
  invalidEmails: { one: '{count} पता मान्य नहीं है: {emails}', other: '{count} पते मान्य नहीं हैं: {emails}' },
  sendInvites: 'आमंत्रण भेजें',
  copyLinkStudent: 'छात्र आमंत्रण लिंक कॉपी करें',
  copyLinkTutor: 'ट्यूटर आमंत्रण लिंक कॉपी करें',
  linkCopied: 'आमंत्रण लिंक कॉपी हुआ',
  linkCopiedDescription: 'इस लिंक वाला कोई भी व्यक्ति इस भूमिका के साथ जुड़ सकता है।',
  linkTurnedOff: 'यह आमंत्रण लिंक बंद है',
  linkTurnedOffDescription: 'इसे वेब पर संगठन सेटिंग में चालू करें।',
  linkFailed: 'आमंत्रण लिंक लोड नहीं हुआ',
  studentLimitReached: 'छात्र सीमा पूरी हो गई',
  studentLimitDescription:
    'आपका प्लान {limit} छात्रों की अनुमति देता है। और लोगों को आमंत्रित करने के लिए वेब पर प्लान बदलें।',
  seatsRemaining: {
    one: 'आपके प्लान में {formatted} छात्र सीट बाकी है।',
    other: 'आपके प्लान में {formatted} छात्र सीटें बाकी हैं।'
  },
  studentsInvited: { one: '{count} छात्र आमंत्रित', other: '{count} छात्र आमंत्रित' },
  noStudentsInvited: 'कोई नया छात्र आमंत्रित नहीं हुआ',
  importSkipped: {
    one: '{count} छोड़ा गया: पहले से सदस्य या टीम में',
    other: '{count} छोड़े गए: पहले से सदस्य या टीम में'
  },
  importOverLimit: { one: '{count} नहीं जोड़ा गया: छात्र सीमा पूरी', other: '{count} नहीं जोड़े गए: छात्र सीमा पूरी' },
  teamInvitesSent: { one: '{count} आमंत्रण भेजा गया', other: '{count} आमंत्रण भेजे गए' },
  teamInvitesFailed: {
    one: '{count} आमंत्रण नहीं भेजा गया: {emails}',
    other: '{count} आमंत्रण नहीं भेजे गए: {emails}'
  },
  alreadyOnTeam: 'पहले से टीम में: {emails}। बाकी भेजने के लिए इन्हें हटाएँ।',
  confirmStudentsTitle: {
    one: 'इस विद्यार्थी को टीम में आमंत्रित करें?',
    other: 'इन विद्यार्थियों को टीम में आमंत्रित करें?'
  },
  confirmStudentsBody: {
    one: 'यह व्यक्ति पहले से इस संगठन में विद्यार्थी है: {emails}। क्या आप {role} बनने का आमंत्रण भेजना चाहते हैं? भूमिका तभी बदलेगी, जब आमंत्रण स्वीकार किया जाएगा।',
    other:
      'ये लोग पहले से इस संगठन में विद्यार्थी हैं: {emails}। क्या आप इन्हें {role} के रूप में आमंत्रित करना चाहते हैं? उनकी भूमिकाएँ आमंत्रण स्वीकार करने के बाद ही बदलेंगी।'
  },
  sendInvitation: 'आमंत्रण भेजें',
  last30Days: 'पिछले 30 दिन',
  learnerTotal: { one: '{formatted} शिक्षार्थी', other: '{formatted} शिक्षार्थी' },
  acrossOrg: '{org} में',
  seatsOf: 'आपके प्लान की {limit} में से',
  tutorNameAndMore: { one: '{name} और {count} अन्य', other: '{name} और {count} अन्य' },
  tutorActive: 'सक्रिय',
  weeklyActivity: 'साप्ताहिक गतिविधि',
  studentLogins: 'छात्र लॉगिन',
  draftCourses: { one: '{count} ड्राफ़्ट कोर्स', other: '{count} ड्राफ़्ट कोर्स' },
  draftCoursesDetail: '{titles} · वेब पर प्रकाशित करें',
  learnerSeats: 'शिक्षार्थी सीटें',
  seatsUsed: '{limit} में से {used} उपयोग में',
  seatsLeftCount: { one: '{formatted} सीट बाकी', other: '{formatted} सीटें बाकी' },
  groupHeading: '{label} · {count}',
  inviteInstructionsStudent: 'हर पंक्ति में एक ईमेल लिखें। उन्हें छात्र के रूप में जुड़ने का आमंत्रण मिलेगा।',
  inviteInstructionsTutor: 'हर पंक्ति में एक ईमेल लिखें। उन्हें ट्यूटर के रूप में जुड़ने का आमंत्रण मिलेगा।'
};
