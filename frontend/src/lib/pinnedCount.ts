export function countPinned(participants: { hasLocation: boolean }[]): number {
  return participants.filter((participant) => participant.hasLocation).length;
}
