/**
 * Fixed member colours, picked to stay apart from the venue markers
 * (grey candidates, red selected, green confirmed).
 */
export const MEMBER_PALETTE = [
  '#2563eb', // blue
  '#ea580c', // orange
  '#9333ea', // purple
  '#0891b2', // cyan
  '#db2777', // pink
  '#ca8a04', // amber
  '#4f46e5', // indigo
  '#0d9488', // teal
] as const;

/** userId -> colour, by participant order (leader first, then join order), so it is stable. */
export function assignMemberColors(participants: { userId: number }[]): Map<number, string> {
  const colors = new Map<number, string>();
  participants.forEach((participant, index) => {
    colors.set(participant.userId, MEMBER_PALETTE[index % MEMBER_PALETTE.length] ?? MEMBER_PALETTE[0]);
  });
  return colors;
}

/** Shown for anyone missing from the map, which should not happen in practice. */
export const FALLBACK_MEMBER_COLOR = '#6b7280';
