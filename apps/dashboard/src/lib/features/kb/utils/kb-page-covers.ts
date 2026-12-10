export type KbPageCover = {
  id: string;
  label: string;
  category: 'nature' | 'mountains' | 'sky' | 'coast';
};

export const KB_PAGE_COVER_CATEGORIES = ['nature', 'mountains', 'sky', 'coast'] as const;

export const KB_PAGE_COVERS: KbPageCover[] = [
  { id: '1441974231531-c6227db76b6e', label: 'Sunlit forest', category: 'nature' },
  { id: '1433086966358-54859d0ed716', label: 'Waterfall bridge', category: 'nature' },
  { id: '1472214103451-9374bd1c798e', label: 'Green valley', category: 'nature' },
  { id: '1501785888041-af3ef285b470', label: 'Turquoise lake', category: 'nature' },
  { id: '1506905925346-21bda4d32df4', label: 'Peaks above the clouds', category: 'mountains' },
  { id: '1470071459604-3b5ec3a7fe05', label: 'Misty highlands', category: 'mountains' },
  { id: '1477346611705-65d1883cee1e', label: 'Red ridge', category: 'mountains' },
  { id: '1500534314209-a25ddb2bd429', label: 'Soft hills', category: 'mountains' },
  { id: '1469474968028-56623f02e42e', label: 'Lookout', category: 'mountains' },
  { id: '1519681393784-d120267933ba', label: 'Milky Way', category: 'sky' },
  { id: '1446776811953-b23d57bd21aa', label: 'Earth from orbit', category: 'sky' },
  { id: '1507525428034-b723cf961d3e', label: 'Sunrise beach', category: 'coast' }
];

export function kbPageCoverUrl(photoId: string, width = 2000) {
  return `https://images.unsplash.com/photo-${photoId}?auto=format&fit=crop&w=${width}&h=${Math.round(width / 4)}&q=75`;
}

export function pickDefaultKbPageCover(kbPageId: string) {
  const hash = [...kbPageId].reduce((sum, char) => sum + char.charCodeAt(0), 0);

  return KB_PAGE_COVERS[hash % KB_PAGE_COVERS.length];
}
