/**
 * What the Loops panel says while Loop mode is off, when queue entries went with it (`LoopState.leftBehind`); '' for none.
 * @param {number} [entries]
 */
export function leftBehindText(entries = 0) {
  if (!entries) return '';
  const gone = entries === 1 ? "1 queue entry that wasn't done is gone." : `${entries} queue entries that weren't done are gone.`;
  return `Loop mode is off. ${gone} Your recordings and custom queues are still there.`;
}
