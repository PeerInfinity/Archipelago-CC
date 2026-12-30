/**
 * What the Loops panel says while Loop mode is off, when something went with it (`LoopState.leftBehind`); '' for nothing.
 * @param {{entries: number, recording: boolean}} [left]
 */
export function leftBehindText({ entries = 0, recording = false } = {}) {
  if (!entries && !recording) return '';
  const gone = [];
  if (entries) gone.push(entries === 1 ? "1 queue entry that wasn't done is gone." : `${entries} queue entries that weren't done are gone.`);
  if (recording) gone.push('The recording that was running is gone.');
  return `Loop mode is off. ${gone.join(' ')} Your saved recordings and custom queues are still there.`;
}
