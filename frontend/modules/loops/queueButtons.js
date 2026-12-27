/**
 * queueButtons.js — Start/Pause/Resume and Step: what the two buttons say, when they are grey and what a press does.
 * One source for the Loops panel and for row 2 of the Mana line, which works without a Loops panel.
 */
const PAUSE_TEXT = { idle: 'Start', running: 'Pause', pausing: 'Pausing…', paused: 'Resume', completed: 'Restart', waiting: 'Waiting' };
const PAUSE_TITLE = {
  idle: 'Start running the queue',
  running: 'Pause the queue',
  pausing: 'The player stops after this step',
  paused: 'Resume running the queue',
  completed: 'Restart the queue from the beginning, refill mana, and run',
  waiting: 'Auto-resume is on; the queue will resume when an action is added',
};

/** At the end of the queue Step is Reset. */
const atEnd = (state, length, index) => (state === 'completed' || state === 'waiting') && length <= index;

/** @param {{loopMode: boolean, state: string, length: number, index: number, pool: string}} now */
export function queueButtons({ loopMode, state, length, index, pool }) {
  const reset = loopMode && length > 0 && atEnd(state, length, index);
  return {
    pause: { text: PAUSE_TEXT[state] ?? 'Start', title: PAUSE_TITLE[state] ?? PAUSE_TITLE.idle, disabled: !loopMode || state === 'waiting' || state === 'pausing' },
    step: {
      text: reset ? 'Reset' : 'Step',
      title: reset ? `Return to the start of the queue, refill ${pool}, and stay paused` : 'Run the next queued action, then pause',
      disabled: !loopMode || length === 0 || state === 'running' || state === 'pausing',
    },
  };
}

const factsOf = (loopState) => ({
  state: loopState.getProcessingState(), length: loopState.getActionQueue?.()?.length ?? 0, index: loopState.currentActionIndex ?? 0,
});

export const queueButtonsNow = (loopState, loopMode, pool) => queueButtons({ loopMode, pool, ...factsOf(loopState) });

export function pressPause(loopState) {
  loopState.setPaused(loopState.getProcessingState() === 'running');
}

export function pressStep(loopState) {
  const { state, length, index } = factsOf(loopState);
  if (atEnd(state, length, index)) loopState.restartFromStart({ autoStart: false });
  else loopState.step();
}
