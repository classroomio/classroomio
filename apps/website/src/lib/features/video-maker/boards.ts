import narration from './narration.json';
import type { Board, Look, LookOption, NarrationLine, SceneType } from './types';

/**
 * Every board on /video is listed in this file, by the place it is shown. To replace one, put the new mp4 and
 * webp still in static/video-maker and change its file name and label here. A board with a voice also needs its
 * spoken lines in narration.json. To add a look, add its key to `Look`, an entry to `LOOKS` and its clips,
 * named `<clip>-<look>`. Gallery scenes need a still only in the default look and on the hero wall.
 * The other versions of a look have only the Slack clip, named `slack-<look>-<version>`.
 */
function board(file: string, label: string, lines?: NarrationLine[]): Board {
  return { video: `/video-maker/${file}.mp4`, still: `/video-maker/${file}.webp`, label, narration: lines };
}

function voiced(lesson: keyof typeof narration, look: Look, label: string): Board {
  return board(`${lesson}-${look}`, label, narration[lesson] as NarrationLine[]);
}

/** The looks shown on this page, in the order and with the names of the studio's Look menu. The first version is the default. */
export const LOOKS: LookOption[] = [
  {
    key: 'paper',
    name: 'Paper collage',
    versions: [
      { key: 'cobalt', name: 'Cobalt' },
      { key: 'garden', name: 'Garden' },
      { key: 'market', name: 'Night market' }
    ]
  },
  {
    key: 'product',
    name: 'Product',
    versions: [
      { key: 'fern', name: 'Fern' },
      { key: 'dusk', name: 'Dusk' },
      { key: 'coral', name: 'Coral' }
    ]
  },
  {
    key: 'blocks',
    name: 'Building blocks',
    versions: [
      { key: 'toybox', name: 'Toy box' },
      { key: 'candy', name: 'Candy' },
      { key: 'studio', name: 'Studio' }
    ]
  },
  {
    key: 'magazine',
    name: 'Magazine',
    versions: [
      { key: 'lilac', name: 'Lilac' },
      { key: 'news', name: 'Newsstand' },
      { key: 'mint', name: 'Mint' }
    ]
  },
  {
    key: 'poster',
    name: 'Poster',
    versions: [
      { key: 'signal', name: 'Signal' },
      { key: 'pool', name: 'Pool' },
      { key: 'field', name: 'Field' }
    ]
  },
  {
    key: 'blueprint',
    name: 'Blueprint',
    versions: [
      { key: 'cyan', name: 'Cyanotype' },
      { key: 'slate', name: 'Graphite' },
      { key: 'draft', name: 'Drafting paper' }
    ]
  },
  {
    key: 'points',
    name: 'Points of light',
    versions: [
      { key: 'night', name: 'Night sky' },
      { key: 'ember', name: 'Ember' },
      { key: 'aurora', name: 'Aurora' }
    ]
  }
];

export const DEFAULT_LOOK: Look = 'paper';

export function heroBoard(look: Look, version = 0): Board {
  const versionKey = LOOKS.find((option) => option.key === look)?.versions[version]?.key;
  const file = version === 0 ? `slack-${look}` : `slack-${look}-${versionKey}`;
  const clip = board(
    file,
    'How to reply in a thread in Slack, drawn and read aloud',
    narration.slack as NarrationLine[]
  );

  return look === DEFAULT_LOOK && version === 0 ? clip : { ...clip, still: undefined };
}

const SCENE_LABELS: Record<SceneType, string> = {
  screen: 'Setting an out of office in Google Calendar, step by step in an app window',
  steps: 'Publishing a course in three steps',
  compare: 'What not to do beside what to do with a phishing email',
  timeline: 'A first month with a new customer on a timeline',
  list: 'Four signs of a phishing email',
  table: 'Four triage keys in Linear in a table'
};

function wallScene(scene: SceneType, look: Look): Board {
  return board(`scene-${scene}-${look}`, SCENE_LABELS[scene]);
}

export function sceneBoard(scene: SceneType, look: Look): Board {
  const clip = wallScene(scene, look);

  return look === DEFAULT_LOOK ? clip : { ...clip, still: undefined };
}

export const RELEASE_BOARD = voiced('release', 'paper', 'What is new in the Slack message field, drawn and read aloud');

export const SAMPLE_BOARDS = {
  product: voiced('linear', 'paper', 'How to triage issues in Linear, drawn and read aloud'),
  howTo: voiced('calendar', 'paper', 'How to show you are out of office in Google Calendar, drawn and read aloud'),
  security: voiced('phishing', 'paper', 'How to spot a phishing email, drawn and read aloud'),
  science: voiced('blood', 'paper', 'Arteries, veins and capillaries in a table, drawn and read aloud')
};

export const EDIT_BOARDS = {
  before: voiced('editBefore', 'paper', 'The scene Publish your course, before the change'),
  shorter: voiced('editShorter', 'paper', 'The scene Publish your course, made shorter'),
  simpler: voiced('editSimpler', 'paper', 'The scene Publish your course, explained more simply'),
  friendlier: voiced('editFriendly', 'paper', 'The scene Publish your course, in a friendlier tone')
};

export const CHAT_BOARD = SAMPLE_BOARDS.security;
export const REUSE_BOARD = SAMPLE_BOARDS.howTo;

const HISTORY_BOARD = board('ghana-paper', 'Three moments in the history of Ghana on a timeline');

export const WALL_BOARDS: Board[][] = [
  [wallScene('steps', 'blocks'), wallScene('list', 'paper'), wallScene('timeline', 'magazine')],
  [wallScene('table', 'paper'), wallScene('timeline', 'points'), wallScene('compare', 'poster')],
  [wallScene('timeline', 'paper'), wallScene('screen', 'product'), wallScene('steps', 'blueprint')],
  [wallScene('compare', 'paper'), HISTORY_BOARD, SAMPLE_BOARDS.science]
];
