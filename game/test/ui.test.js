import { describe, expect, it } from 'vitest';
import { createGame, start } from '../src/game.js';
import { hudModel } from '../src/hud.js';
import { actionFor, applyAction, applyKey, createInput, endFrame } from '../src/input.js';
import { LEVELS } from '../src/levels.js';
import { BEST_SCORE_KEY, loadBest, saveBest } from '../src/storage.js';

class MemoryStorage {
  constructor(initial = {}) {
    this.data = new Map(Object.entries(initial));
  }
  getItem(key) {
    return this.data.has(key) ? this.data.get(key) : null;
  }
  setItem(key, value) {
    this.data.set(key, String(value));
  }
}

const broken = {
  getItem() {
    throw new Error('denied');
  },
  setItem() {
    throw new Error('denied');
  },
};

describe('input', () => {
  it('maps keys to actions', () => {
    expect(actionFor('ArrowLeft')).toBe('left');
    expect(actionFor('KeyD')).toBe('right');
    expect(actionFor('Space')).toBe('jump');
    expect(actionFor('KeyP')).toBe('pause');
    expect(actionFor('KeyR')).toBe('restart');
    expect(actionFor('Enter')).toBe('start');
    expect(actionFor('KeyZ')).toBeNull();
    expect(actionFor('toString')).toBeNull();
  });

  it('tracks held keys and the jump edge', () => {
    const input = createInput();
    expect(applyKey(input, 'ArrowRight', true)).toBe('right');
    expect(input.right).toBe(true);
    applyKey(input, 'Space', true);
    expect(input.jump && input.jumpPressed).toBe(true);
    endFrame(input);
    applyKey(input, 'Space', true);
    expect(input.jumpPressed).toBe(false);
    applyKey(input, 'Space', false);
    expect(input.jump).toBe(false);
    expect(applyKey(input, 'KeyQ', true)).toBeNull();
  });

  it('passes one-shot actions through untouched', () => {
    const input = createInput();
    expect(applyAction(input, 'pause', true)).toBe('pause');
    expect(input).toEqual(createInput());
  });
});

describe('best score storage', () => {
  it('loads zero when empty, invalid or unavailable', () => {
    expect(loadBest(new MemoryStorage())).toBe(0);
    expect(loadBest(new MemoryStorage({ [BEST_SCORE_KEY]: 'abc' }))).toBe(0);
    expect(loadBest(new MemoryStorage({ [BEST_SCORE_KEY]: '-5' }))).toBe(0);
    expect(loadBest(null)).toBe(0);
    expect(loadBest(broken)).toBe(0);
  });

  it('saves only improvements', () => {
    const storage = new MemoryStorage({ [BEST_SCORE_KEY]: '500' });
    expect(saveBest(storage, 300)).toBe(500);
    expect(saveBest(storage, 1200.7)).toBe(1200);
    expect(storage.getItem(BEST_SCORE_KEY)).toBe('1200');
    expect(saveBest(storage, Number.NaN)).toBe(1200);
  });

  it('survives storage that throws', () => {
    expect(saveBest(broken, 900)).toBe(900);
  });
});

describe('hud', () => {
  it('formats score, lives, stage and status message', () => {
    const state = createGame(LEVELS);
    let model = hudModel(state, 42);
    expect(model.score).toBe('000000');
    expect(model.best).toBe('000042');
    expect(model.lives).toBe(3);
    expect(model.stage).toBe(`1/3 ${LEVELS[0].name}`);
    expect(model.packets).toMatch(/^0\/\d+$/);
    expect(model.message).toMatch(/Enter/);
    start(state);
    state.score = 100;
    model = hudModel(state, 0);
    expect(model.message).toBe('');
    expect(model.best).toBe('000100');
    state.status = 'won';
    expect(hudModel(state, 0).message).toMatch(/shipped/);
  });
});
