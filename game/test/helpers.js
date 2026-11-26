import { STEP } from '../src/constants.js';
import { step } from '../src/game.js';

export const idle = () => ({ left: false, right: false, jump: false, jumpPressed: false });

// Runs the simulation for `seconds` with a fixed input (jumpPressed only on the first step).
export function run(state, input, seconds) {
  const frames = Math.round(seconds / STEP);
  const events = [];
  for (let i = 0; i < frames; i += 1) {
    step(state, { ...input, jumpPressed: i === 0 && Boolean(input.jumpPressed) }, STEP);
    events.push(...state.events);
    if (state.status !== 'playing') break;
  }
  return events;
}

export const flat = (extra = []) => ({
  name: 'test flat',
  par: 30,
  rows: [
    '....................',
    '....................',
    ...extra,
    '.P................G.',
    '####################',
  ],
});
