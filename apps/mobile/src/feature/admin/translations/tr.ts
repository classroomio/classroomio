import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const tr: TranslatedMessages<typeof en> = {
  newThisMonth: { one: 'bu ay +{count}', other: 'bu ay +{count}' },
  activeThisWeek: 'Bu hafta aktif',
  completion: 'Tamamlama',
  certificates: 'Sertifikalar',
  learnerTrendA11y: 'Son 30 gündeki öğrenciler',
  courses: 'Kurslar',
  draftCount: { one: '{count} taslak', other: '{count} taslak' },
  tutors: 'Eğitmenler',
  seatsLeft: 'Kalan koltuk',
  loginDayA11y: '{day}: {count}',
  needsAttention: 'İlgilenmeniz gerekiyor',
  nothingNeedsAttention: 'Bekleyen taslak kurs yok.',
  planUsage: 'Plan kullanımı',
  topCourses: 'En çok tercih edilen kurslar',
  seeAll: 'Tümünü gör',
  noCourses: 'Henüz yayımlanmış kurs yok.',
  tutorActivity: 'Eğitmen etkinliği',
  noTutors: 'Henüz eğitmen yok.',
  seeAllCount: '{count} kişinin tümünü gör',
  peopleFootnote: 'Roller ve faturalandırma web’de yönetilir.',
  add: 'Ekle',
  addPeople: 'Kişi ekle',
  emailsLabel: 'E-posta adresleri',
  emailsPlaceholder: 'ad@ornek.com',
  invalidEmails: { one: '{count} adres geçersiz: {emails}', other: '{count} adres geçersiz: {emails}' },
  sendInvites: 'Davet gönder',
  copyLinkStudent: 'Öğrenci davet bağlantısını kopyala',
  copyLinkTutor: 'Eğitmen davet bağlantısını kopyala',
  linkCopied: 'Davet bağlantısı kopyalandı',
  linkCopiedDescription: 'Bu bağlantıya sahip herkes bu rolle katılabilir.',
  linkTurnedOff: 'Bu davet bağlantısı kapalı',
  linkTurnedOffDescription: 'Web’deki kuruluş ayarlarından açın.',
  linkFailed: 'Davet bağlantısı yüklenemedi',
  studentLimitReached: 'Öğrenci sınırına ulaşıldı',
  studentLimitDescription:
    'Planınız {limit} öğrenciye izin veriyor. Daha fazla davet etmek için planınızı web’de değiştirin.',
  seatsRemaining: {
    one: 'Planınızda {formatted} öğrenci koltuğu kaldı.',
    other: 'Planınızda {formatted} öğrenci koltuğu kaldı.'
  },
  studentsInvited: { one: '{count} öğrenci davet edildi', other: '{count} öğrenci davet edildi' },
  noStudentsInvited: 'Yeni öğrenci davet edilmedi',
  importSkipped: { one: '{count} atlandı: zaten üye veya ekipte', other: '{count} atlandı: zaten üye veya ekipte' },
  importOverLimit: {
    one: '{count} eklenmedi: öğrenci sınırına ulaşıldı',
    other: '{count} eklenmedi: öğrenci sınırına ulaşıldı'
  },
  teamInvitesSent: { one: '{count} davet gönderildi', other: '{count} davet gönderildi' },
  teamInvitesFailed: { one: '{count} davet gönderilemedi: {emails}', other: '{count} davet gönderilemedi: {emails}' },
  alreadyOnTeam: 'Zaten ekipte: {emails}. Kalanları göndermek için bunları kaldırın.',
  confirmStudentsTitle: { one: 'Bu öğrenci ekibe davet edilsin mi?', other: 'Bu öğrenciler ekibe davet edilsin mi?' },
  confirmStudentsBody: {
    one: 'Bu kişi zaten bu kuruluşta öğrenci: {emails}. Onu {role} rolüyle davet etmek istiyor musunuz? Rolü yalnızca daveti kabul ettiğinde değişir.',
    other:
      'Bu kişiler zaten bu kuruluşta öğrenci: {emails}. Onları {role} rolüyle davet etmek istiyor musunuz? Rolleri yalnızca daveti kabul ettiklerinde değişir.'
  },
  sendInvitation: 'Davet gönder',
  last30Days: 'Son 30 gün',
  learnerTotal: { one: '{formatted} öğrenci', other: '{formatted} öğrenci' },
  acrossOrg: '{org} genelinde',
  seatsOf: 'planınızdaki {limit} koltuktan',
  tutorNameAndMore: { one: '{name} ve {count} kişi daha', other: '{name} ve {count} kişi daha' },
  tutorActive: 'Aktif',
  weeklyActivity: 'Haftalık etkinlik',
  studentLogins: 'Öğrenci girişleri',
  draftCourses: { one: '{count} taslak kurs', other: '{count} taslak kurs' },
  draftCoursesDetail: '{titles} · web’de yayımlayın',
  learnerSeats: 'Öğrenci koltukları',
  seatsUsed: '{limit} koltuğun {used} tanesi kullanılıyor',
  seatsLeftCount: { one: '{formatted} koltuk kaldı', other: '{formatted} koltuk kaldı' },
  groupHeading: '{label} · {count}',
  inviteInstructionsStudent: 'Her satıra bir e-posta adresi girin. Bu kişiler öğrenci olarak katılmak için davet alır.',
  inviteInstructionsTutor: 'Her satıra bir e-posta adresi girin. Bu kişiler eğitmen olarak katılmak için davet alır.'
};
