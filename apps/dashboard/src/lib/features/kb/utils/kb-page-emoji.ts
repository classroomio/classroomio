export type KbPageEmoji = { emoji: string; name: string };

export type KbPageEmojiGroup = { id: string; label: string; emojis: KbPageEmoji[] };

const e = (emoji: string, name: string): KbPageEmoji => ({ emoji, name });

export const KB_PAGE_EMOJI_GROUPS: KbPageEmojiGroup[] = [
  {
    id: 'popular',
    label: 'Popular',
    emojis: [
      e('📚', 'books library'),
      e('📖', 'open book reading'),
      e('📝', 'memo note write'),
      e('💡', 'idea light bulb'),
      e('🚀', 'rocket launch'),
      e('🎯', 'target goal'),
      e('✨', 'sparkles magic'),
      e('🔥', 'fire hot'),
      e('⭐', 'star favorite'),
      e('🧭', 'compass guide'),
      e('🗺️', 'map roadmap'),
      e('🧠', 'brain knowledge'),
      e('🎓', 'graduation cap course'),
      e('🏆', 'trophy win'),
      e('📌', 'pin important'),
      e('✅', 'check done')
    ]
  },
  {
    id: 'work',
    label: 'Work & learning',
    emojis: [
      e('💼', 'briefcase work'),
      e('📊', 'chart bar analytics'),
      e('📈', 'growth chart up'),
      e('🗂️', 'folders organize'),
      e('📁', 'folder files'),
      e('🗓️', 'calendar schedule'),
      e('⏰', 'alarm clock time'),
      e('✏️', 'pencil write'),
      e('🖊️', 'pen sign'),
      e('📎', 'paperclip attachment'),
      e('🔍', 'search magnifier'),
      e('🧪', 'experiment test lab'),
      e('🔬', 'microscope science'),
      e('🧩', 'puzzle piece'),
      e('🛠️', 'tools build'),
      e('⚙️', 'settings gear'),
      e('💻', 'laptop computer code'),
      e('🖥️', 'desktop screen'),
      e('📱', 'phone mobile'),
      e('🔐', 'lock security'),
      e('🧑‍🏫', 'teacher instructor'),
      e('🧑‍🎓', 'student learner'),
      e('👥', 'team people'),
      e('🤝', 'handshake partner')
    ]
  },
  {
    id: 'nature',
    label: 'Nature',
    emojis: [
      e('🌱', 'seedling grow'),
      e('🌿', 'herb leaf'),
      e('🌳', 'tree'),
      e('🌲', 'evergreen pine'),
      e('🌸', 'blossom flower'),
      e('🌻', 'sunflower'),
      e('🍀', 'clover luck'),
      e('🍁', 'maple leaf autumn'),
      e('🌊', 'wave ocean'),
      e('🏔️', 'mountain snow'),
      e('⛰️', 'mountain'),
      e('🌋', 'volcano'),
      e('🌅', 'sunrise'),
      e('🌙', 'moon night'),
      e('☀️', 'sun'),
      e('🌈', 'rainbow'),
      e('⚡', 'lightning energy'),
      e('❄️', 'snowflake'),
      e('🪐', 'planet saturn'),
      e('🌍', 'earth globe world'),
      e('🦋', 'butterfly'),
      e('🐝', 'bee'),
      e('🦉', 'owl wise'),
      e('🐙', 'octopus')
    ]
  },
  {
    id: 'food',
    label: 'Food & drink',
    emojis: [
      e('☕', 'coffee'),
      e('🍵', 'tea'),
      e('🍎', 'apple teacher'),
      e('🍕', 'pizza'),
      e('🍔', 'burger'),
      e('🍜', 'noodles ramen'),
      e('🍣', 'sushi'),
      e('🥗', 'salad'),
      e('🍰', 'cake'),
      e('🍪', 'cookie'),
      e('🍩', 'donut'),
      e('🍓', 'strawberry'),
      e('🥑', 'avocado'),
      e('🌮', 'taco'),
      e('🧁', 'cupcake'),
      e('🍷', 'wine')
    ]
  },
  {
    id: 'activities',
    label: 'Activities & travel',
    emojis: [
      e('🎨', 'art palette design'),
      e('🎬', 'clapper film video'),
      e('🎧', 'headphones audio'),
      e('🎵', 'music note'),
      e('🎮', 'game controller'),
      e('⚽', 'soccer football'),
      e('🏀', 'basketball'),
      e('🏃', 'running exercise'),
      e('🧘', 'yoga calm'),
      e('✈️', 'airplane travel'),
      e('🚗', 'car drive'),
      e('🚲', 'bicycle'),
      e('⛵', 'sailboat'),
      e('🏠', 'house home'),
      e('🏢', 'office building'),
      e('🎉', 'party celebrate')
    ]
  },
  {
    id: 'symbols',
    label: 'Symbols',
    emojis: [
      e('❤️', 'heart love'),
      e('💙', 'blue heart'),
      e('💚', 'green heart'),
      e('💜', 'purple heart'),
      e('🧡', 'orange heart'),
      e('💎', 'gem diamond'),
      e('🔔', 'bell notification'),
      e('🔑', 'key access'),
      e('🚩', 'flag'),
      e('⚠️', 'warning caution'),
      e('❓', 'question help'),
      e('❗', 'exclamation alert'),
      e('♻️', 'recycle'),
      e('🔗', 'link chain'),
      e('📣', 'megaphone announce'),
      e('🏷️', 'tag label')
    ]
  }
];

const ALL_EMOJIS = KB_PAGE_EMOJI_GROUPS.flatMap((group) => group.emojis);

export function searchKbPageEmojis(query: string) {
  const needle = query.trim().toLowerCase();

  if (!needle) return [];

  return ALL_EMOJIS.filter((item) => item.name.includes(needle));
}

export function pickDefaultKbPageEmoji(kbPageId: string) {
  const hash = [...kbPageId].reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const popular = KB_PAGE_EMOJI_GROUPS[0].emojis;

  return popular[hash % popular.length].emoji;
}
