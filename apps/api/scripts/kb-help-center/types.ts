export type HelpOwner = 'maya' | 'daniel' | 'priya' | 'admin';
export type HelpVerify = '30d' | '90d' | '180d' | 'expired' | null;
export type HelpSpace = 'help' | 'team' | 'members';
export type HelpChartType = 'bar' | 'line' | 'pie' | 'donut';

export type HelpScreenshot =
  | 'login'
  | 'signup'
  | 'forgot-password'
  | 'org-landing'
  | 'course-landing'
  | 'student-dashboard'
  | 'student-courses'
  | 'lesson-view'
  | 'lesson-video'
  | 'course-outline'
  | 'exercise'
  | 'exercise-result'
  | 'course-progress'
  | 'certificate'
  | 'profile-settings'
  | 'community'
  | 'mobile-lesson'
  | 'mobile-dashboard'
  | 'help-center-search'
  | 'admin-course-lessons'
  | 'admin-students'
  | 'admin-certificate-settings'
  | 'admin-kb-editor'
  | 'admin-analytics';

export type HelpBlock =
  | { type: 'text'; html: string }
  | { type: 'video'; youtubeId: string }
  | { type: 'screenshot'; screenshot: HelpScreenshot; alt: string }
  | { type: 'photo'; photo: string; alt: string }
  | { type: 'chart'; title: string; chart: HelpChartType; points: [string, number][] }
  | { type: 'process'; steps: { heading: string; body: string }[] };

export interface HelpArticle {
  key: string;
  title: string;
  aliases?: string[];
  icon: string;
  photo?: string;
  owner: HelpOwner;
  verify: HelpVerify;
  editedDaysAgo: number;
  tags?: string[];
  feedback?: [helpful: number, notHelpful: number];
  views?: number;
  draft?: boolean;
  blocks: HelpBlock[];
}

export interface HelpTopic extends HelpArticle {
  space: HelpSpace;
  articles: HelpArticle[];
}
