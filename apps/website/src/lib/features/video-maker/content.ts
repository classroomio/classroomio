import { EDIT_BOARDS, SAMPLE_BOARDS } from './boards';
import type { EditRequest, SceneType } from './types';

export const TRY_IT_OUT = { label: 'Try it out', href: '/signup?feature=video-maker' };

export const SCENES: { key: SceneType; name: string; use: string }[] = [
  { key: 'screen', name: 'Walk-through', use: 'Show where to click' },
  { key: 'steps', name: 'Steps', use: 'One thing leads to the next' },
  { key: 'compare', name: 'Compare', use: 'Two things side by side' },
  { key: 'timeline', name: 'Timeline', use: 'Events in order' },
  { key: 'list', name: 'Points', use: 'The facts worth keeping' },
  { key: 'table', name: 'Table', use: 'Many facts at a glance' }
];

export const LESSON_SAMPLES = [
  {
    key: 'product',
    name: 'Product training',
    title: 'Triage issues in Linear',
    text: 'Triage is the inbox for issues that come from outside your team, such as an integration or a colleague in another team.\n\nDecide on an issue\n\nOpen an issue and read it, then press one key.\n• 1 accepts the issue.\n• 2 declines it.\n• 3 marks it as a duplicate.\n• H snoozes it.\n\nA snoozed issue comes back at the time you choose, or when something new happens on it.',
    board: SAMPLE_BOARDS.product
  },
  {
    key: 'howTo',
    name: 'A team how-to',
    title: 'Show when you are out of office',
    text: 'Going away? Let Google Calendar say so. You need a work or school account.\n1. Open the Google Calendar app.\n2. Tap Create, then Out of office.\n3. Choose the dates you are away.\n4. If you like, edit the message that declines new meetings.\n5. Tap Save.',
    board: SAMPLE_BOARDS.howTo
  },
  {
    key: 'security',
    name: 'Security training',
    title: 'Spot a phishing email',
    text: 'Four signs of a phishing email\n• It wants you to hurry.\n• It asks for personal or financial details.\n• It hides where a link goes.\n• The address is slightly wrong.\n\nWhat to do with a phishing email\n• Do not click a link, and do not reply.\n• Report the email.\n• Delete it.',
    board: SAMPLE_BOARDS.security
  },
  {
    key: 'science',
    name: 'A science lesson',
    title: 'Blood vessels',
    text: 'Blood travels around the body in three kinds of vessel.\n• Arteries carry blood away from the heart. The pressure is high, the walls are thick and elastic, and there are no valves.\n• Veins bring the blood back to the heart. The pressure is low, the walls are thinner, and valves keep the blood from flowing backwards.\n• Capillaries join arteries and veins. The pressure is low, the walls are only one cell thick, and there are no valves.',
    board: SAMPLE_BOARDS.science
  }
];

const OPEN_SETTINGS = 'First, open your course settings and navigate to the Access section.';
const TURN_ON = 'Turn on Publish Course.';
const SAVE = 'Finally, click Save changes so learners can find the course.';

export const EDIT_REQUESTS: EditRequest[] = [
  {
    key: 'shorter',
    ask: 'Make this scene shorter',
    board: EDIT_BOARDS.shorter,
    note: 'Shorter wording, 25 words down to 19. All three steps are still there.',
    lines: [
      { before: OPEN_SETTINGS, after: 'Open course settings and go to Access.' },
      { before: TURN_ON, after: TURN_ON },
      { before: SAVE, after: 'Click Save changes so learners find the course.' }
    ]
  },
  {
    key: 'simpler',
    ask: 'Explain it more simply',
    board: EDIT_BOARDS.simpler,
    note: 'Shorter sentences and plainer words. The three steps stay the same.',
    lines: [
      { before: OPEN_SETTINGS, after: 'Open your course settings. Then go to the Access section.' },
      { before: TURN_ON, after: 'Turn on the Publish Course option.' },
      { before: SAVE, after: 'Click Save changes. Learners will then find the course.' }
    ]
  },
  {
    key: 'friendlier',
    ask: 'Make it sound friendlier',
    board: EDIT_BOARDS.friendlier,
    note: 'A warmer tone. The three steps stay the same.',
    lines: [
      { before: OPEN_SETTINGS, after: 'First, please open your course settings and head over to the Access section.' },
      { before: TURN_ON, after: 'Next, switch on the Publish Course option.' },
      { before: SAVE, after: 'Finally, click Save changes so your learners can easily find the course.' }
    ]
  }
];

export const BY_HAND = [
  { title: 'Write a script', detail: 'Turn the lesson into something you can say out loud.' },
  { title: 'Set up the camera', detail: 'Find a quiet room, good light and a working microphone.' },
  { title: 'Record it', detail: 'Then record it again, because you lost your place.' },
  { title: 'Cut and export', detail: 'Trim the pauses, add the pictures, wait for the file.' },
  { title: 'A button moves', detail: 'Go back to the first step.' }
];

export const WITH_VIDEO_MAKER = [
  { title: 'Open your lesson', detail: 'Video Maker writes the script from your text.' },
  {
    title: 'Press Video Maker',
    detail: 'Then press Generate. The first scene starts drawing and speaking in seconds.'
  },
  { title: 'A button moves', detail: 'Ask the assistant. Only the lines that changed are spoken again.' }
];

export const WORKFLOW = [
  {
    title: 'Press Video Maker',
    detail:
      'The button sits at the top of your lesson. Then press Generate. There is nothing to upload and no script to write.',
    image: 'screen-lesson',
    alt: 'A lesson called Reply in a thread in Slack in ClassroomIO, with the Video Maker button at the top'
  },
  {
    title: 'Watch it, then shape it',
    detail: 'The studio shows every scene. Edit a line, move a scene, change the look or ask the assistant.',
    image: 'screen-studio',
    alt: 'The studio with its Look menu open: a picture of every look, and three variations of paper collage'
  },
  {
    title: 'Add it to the lesson',
    detail:
      'Press Add to lesson, then Publish. Your learners play it right there, with captions, speed and full screen.',
    image: 'screen-student',
    alt: 'The finished video playing inside the lesson, as a learner sees it'
  }
];

export const VIDEO_FAQ = [
  {
    question: 'Do I need to record my voice or my face?',
    answer:
      'No. The video is drawn for you and read by a studio voice, in English for now. You never need a camera or a microphone.',
    open: true
  },
  {
    question: 'Where does the video get its facts?',
    answer:
      'From the text of your lesson. The studio also checks the spoken lines against the lesson and marks the ones it cannot find there. It can miss something, so watch the video once before you publish it.'
  },
  {
    question: 'Can I change a video after it is made?',
    answer:
      'Yes. Edit any line yourself, move or delete scenes, or ask the assistant for a change. If the lesson has changed a lot, make a new video from it. The new one starts as a draft without your earlier edits, and uses AI credits.'
  },
  {
    question: 'Is it only for schools?',
    answer:
      'No. Use it to train customers, partners and your own team. Onboarding, how-tos, release notes and security basics all work, as long as the lesson explains something.'
  },
  {
    question: 'Can I choose how it looks?',
    answer: 'Yes. Pick a look, from paper collage to blueprint. You can switch it without making the video again.'
  },
  {
    question: 'What can learners do in the player?',
    answer: 'Play, pause, jump between scenes, change the speed, turn captions on or off and watch in full screen.'
  },
  {
    question: 'Can I download the video?',
    answer:
      'Yes. Download it as a WebM file with its narration. It carries the ClassroomIO watermark. This works best in Chrome. Some apps only take MP4, so you may need to convert the file first.'
  }
];
