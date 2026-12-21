export interface RecordingSegment {
  id: string;
  label: string;
  shortLabel: string;
  askedBy: string;
  recordingTitle: string;
  duration: string;
  photo: string;
  question: string;
  options: string[];
  correctOption: number;
  passMark: number;
  questionCount: number;
  learners: number;
  passed: number;
  proof: string;
  pitch: string;
}

export const recordingSegments: RecordingSegment[] = [
  {
    id: 'compliance',
    label: 'Compliance training',
    shortLabel: 'Compliance',
    askedBy: 'The auditor',
    recordingTitle: 'Annual data-protection refresher',
    duration: '47:12',
    photo: '/home/images/hero-boardroom.jpg',
    question: 'A customer file is open on a shared screen. What do you do first?',
    options: ['Close it, then report it', 'Take a photo as evidence', 'Leave it for IT'],
    correctOption: 0,
    passMark: 80,
    questionCount: 10,
    learners: 230,
    passed: 212,
    proof: 'A completion report per person, with scores and dates, ready for the audit.',
    pitch: 'Staff on the briefing can rewatch the part they need, then take the quiz when they are ready.'
  },
  {
    id: 'certification',
    label: 'Certification and exam prep',
    shortLabel: 'Certification',
    askedBy: 'The exam board',
    recordingTitle: 'Live revision clinic: Module 4',
    duration: '1:12:40',
    photo: '/home/images/workshop.jpg',
    question: 'What is the critical path in a project schedule?',
    options: ['The longest chain of dependent tasks', 'The tasks with the most people', 'The cheapest way to finish'],
    correctOption: 0,
    passMark: 70,
    questionCount: 15,
    learners: 148,
    passed: 131,
    proof: 'A verifiable certificate for each person who reaches the pass mark you require.',
    pitch: 'Add every live class to the course as a lesson, so students revise from it before the quiz.'
  },
  {
    id: 'customer-education',
    label: 'Customer education',
    shortLabel: 'Customers',
    askedBy: 'Customer success',
    recordingTitle: 'Webinar: Build your first workflow',
    duration: '38:05',
    photo: '/home/images/team-laptop-talk.jpg',
    question: 'Before a workflow goes live, what should you run?',
    options: ['A test with sample data', 'A billing export', 'Nothing, just publish'],
    correctOption: 0,
    passMark: 60,
    questionCount: 6,
    learners: 1840,
    passed: 1512,
    proof: 'Which customers learned the feature, so success knows who to call before renewal.',
    pitch: 'Every webinar attendee gets the recording and the slides to come back to, with a short quiz at the end.'
  },
  {
    id: 'partners',
    label: 'Partner enablement',
    shortLabel: 'Partners',
    askedBy: 'The channel manager',
    recordingTitle: 'Partner briefing: Spring release',
    duration: '52:30',
    photo: '/home/images/team-meeting.jpg',
    question: 'A prospect says it’s too expensive. What’s the first move from the briefing?',
    options: ['Ask what they compare it with', 'Offer a discount', 'End the call'],
    correctOption: 0,
    passMark: 80,
    questionCount: 12,
    learners: 96,
    passed: 81,
    proof: 'A certified-partner list, so only people who passed can sell the new release.',
    pitch: 'Partners rewatch the briefing whenever a deal needs it, and take the quiz before they sell.'
  },
  {
    id: 'onboarding',
    label: 'Employee onboarding',
    shortLabel: 'Onboarding',
    askedBy: 'HR and L&D',
    recordingTitle: 'New-hire welcome session',
    duration: '1:04:18',
    photo: '/home/images/hero-team-room.jpg',
    question: 'Who approves your access to customer data?',
    options: ['My manager, through the access form', 'Anyone on my team', 'No one, it’s automatic'],
    correctOption: 0,
    passMark: 80,
    questionCount: 8,
    learners: 64,
    passed: 61,
    proof: 'Each new hire’s progress through week one, without anyone running the session again.',
    pitch: 'Every new hire on the welcome call gets the recording and the files, and finishes with a short quiz.'
  }
];
