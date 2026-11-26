import { describe, expect, it } from 'vitest';
import { JUMP_VELOCITY, SCORE, START_LIVES, STEP, TILE } from '../src/constants.js';
import { cameraFor, createGame, start, step, togglePause, updateEnemies } from '../src/game.js';
import { parseLevel } from '../src/level.js';
import { LEVELS } from '../src/levels.js';
import { flat, idle, run } from './helpers.js';

const playing = (defs, opts) => start(createGame(defs, opts));

describe('lifecycle', () => {
  it('starts ready and only simulates while playing', () => {
    const state = createGame([flat()]);
    expect(state.status).toBe('ready');
    expect(state.lives).toBe(START_LIVES);
    const y = state.player.y;
    step(state, idle(), STEP);
    expect(state.player.y).toBe(y);
    start(state);
    expect(state.status).toBe('playing');
    start(state);
    expect(state.status).toBe('playing');
  });

  it('toggles pause only from playing or paused', () => {
    const state = createGame([flat()]);
    togglePause(state);
    expect(state.status).toBe('ready');
    start(state);
    togglePause(state);
    expect(state.status).toBe('paused');
    togglePause(state);
    expect(state.status).toBe('playing');
  });

  it('requires levels', () => {
    expect(() => createGame([])).toThrow(/at least one level/);
    expect(() => createGame(null)).toThrow(/at least one level/);
  });

  it('can start at a later level', () => {
    expect(createGame(LEVELS, { startLevel: 2 }).level.name).toBe(LEVELS[2].name);
  });
});

describe('movement', () => {
  it('settles on the ground and walks right', () => {
    const state = playing([flat()]);
    run(state, idle(), 0.2);
    expect(state.player.onGround).toBe(true);
    const x = state.player.x;
    run(state, { ...idle(), right: true }, 0.5);
    expect(state.player.x).toBeGreaterThan(x + 100);
    expect(state.player.facing).toBe(1);
    run(state, { ...idle(), left: true }, 0.1);
    expect(state.player.facing).toBe(-1);
  });

  it('jumps about three tiles high when the key is held', () => {
    const state = playing([flat()]);
    run(state, idle(), 0.2);
    const groundY = state.player.y;
    let peak = groundY;
    const events = [];
    for (let i = 0; i < 60; i += 1) {
      step(state, { ...idle(), jump: true, jumpPressed: i === 0 }, STEP);
      events.push(...state.events);
      peak = Math.min(peak, state.player.y);
    }
    expect(events.some((e) => e.type === 'jump')).toBe(true);
    expect(groundY - peak).toBeGreaterThan(3 * TILE);
    expect(groundY - peak).toBeLessThan(4 * TILE);
  });

  it('cuts the jump short when released', () => {
    const state = playing([flat()]);
    run(state, idle(), 0.2);
    step(state, { ...idle(), jump: true, jumpPressed: true }, STEP);
    expect(state.player.vy).toBeCloseTo(-JUMP_VELOCITY + 1800 * STEP, 5);
    step(state, idle(), STEP);
    expect(state.player.vy).toBeGreaterThan(-JUMP_VELOCITY * 0.5);
  });

  it('honours a buffered jump pressed just before landing', () => {
    const state = playing([flat()]);
    state.player.y -= 6;
    state.player.vy = 300;
    step(state, { ...idle(), jump: true, jumpPressed: true }, STEP);
    const events = run(state, { ...idle(), jump: true }, 0.08);
    expect(events.some((e) => e.type === 'jump')).toBe(true);
  });

  it('does not jump in mid air once coyote time has passed', () => {
    const state = playing([flat()]);
    state.player.y -= 64;
    run(state, idle(), 0.15);
    step(state, { ...idle(), jump: true, jumpPressed: true }, STEP);
    expect(state.events.some((e) => e.type === 'jump')).toBe(false);
  });
});

describe('scoring and hazards', () => {
  it('collects packets once', () => {
    const state = playing([{ name: 'p', rows: ['......', '.Po..G', '######'] }]);
    const events = run(state, { ...idle(), right: true }, 0.25);
    expect(events.filter((e) => e.type === 'packet')).toHaveLength(1);
    expect(state.score).toBe(SCORE.packet);
    run(state, idle(), 0.1);
    expect(state.score).toBe(SCORE.packet);
  });

  it('stomps a bug from above', () => {
    const state = playing([{ name: 's', rows: ['.P.......', '.........', '..b.....G', '#########'] }]);
    state.level.enemies[0].vx = 0;
    state.player.x = state.level.enemies[0].x;
    const events = run(state, idle(), 0.4);
    expect(events.some((e) => e.type === 'stomp')).toBe(true);
    expect(state.level.enemies[0].alive).toBe(false);
    expect(state.score).toBe(SCORE.stomp);
    expect(state.lives).toBe(START_LIVES);
  });

  it('loses a life walking into a bug, then respawns shielded', () => {
    const state = playing([{ name: 'b', rows: ['.........', '.P.b....G', '#########'] }]);
    const events = run(state, { ...idle(), right: true }, 1);
    expect(events).toContainEqual({ type: 'hurt', cause: 'bug' });
    expect(state.lives).toBe(START_LIVES - 1);
    expect(state.player.shield).toBeGreaterThan(0);
  });

  it('ignores bug contact while shielded', () => {
    const state = playing([{ name: 'b', rows: ['.........', '.Pb.....G', '#########'] }]);
    state.player.shield = 5;
    state.level.enemies[0].vx = 0;
    run(state, idle(), 0.2);
    expect(state.lives).toBe(START_LIVES);
  });

  it('loses a life on spikes', () => {
    const state = playing([{ name: 'k', rows: ['........', '.P.^^..G', '###..###', '########'] }]);
    const events = run(state, { ...idle(), right: true }, 1);
    expect(events).toContainEqual({ type: 'hurt', cause: 'spike' });
  });

  it('loses a life falling out of the world and ends the game at zero lives', () => {
    const state = playing([{ name: 'f', rows: ['.......', '.P....G', '#.....#'] }], { lives: 2 });
    let events = run(state, idle(), 0.4);
    expect(events).toContainEqual({ type: 'hurt', cause: 'fall' });
    expect(state.lives).toBe(1);
    expect(state.status).toBe('playing');
    events = run(state, idle(), 1);
    expect(events).toContainEqual({ type: 'gameover' });
    expect(state.status).toBe('gameover');
    expect(state.lives).toBe(0);
  });
});

describe('level flow', () => {
  const two = [
    { name: 'one', par: 30, rows: ['....', 'P.G.', '####'] },
    { name: 'two', par: 30, rows: ['....', 'PG..', '####'] },
  ];

  it('advances to the next level with a time bonus', () => {
    const state = playing(two);
    const events = run(state, { ...idle(), right: true }, 0.5);
    const clear = events.find((e) => e.type === 'clear');
    expect(clear.level).toBe('one');
    expect(clear.timeBonus).toBeGreaterThan(0);
    expect(state.levelIndex).toBe(1);
    expect(state.levelTime).toBeLessThan(0.5);
  });

  it('wins after the last level', () => {
    const state = playing(two, { startLevel: 1 });
    const events = run(state, { ...idle(), right: true }, 0.5);
    expect(events).toContainEqual({ type: 'won' });
    expect(state.status).toBe('won');
  });

  it('gives no time bonus past par', () => {
    const state = playing([{ name: 'slow', par: 1, rows: ['....', 'P.G.', '####'] }]);
    state.levelTime = 10;
    const events = run(state, { ...idle(), right: true }, 0.5);
    expect(events.find((e) => e.type === 'clear').timeBonus).toBe(0);
    expect(state.score).toBe(SCORE.levelClear);
  });
});

describe('enemies', () => {
  it('turn around at walls and ledges', () => {
    const level = parseLevel({ rows: ['P.....G', '#b..b.#', '###..##', '#######'] });
    const [wallBug, ledgeBug] = level.enemies;
    let flips = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < 600; i += 1) {
      const before = wallBug.vx;
      updateEnemies(level, STEP);
      if (wallBug.vx !== before) flips += 1;
      minX = Math.min(minX, wallBug.x);
      maxX = Math.max(maxX, wallBug.x);
    }
    expect(flips).toBeGreaterThanOrEqual(2);
    expect(minX).toBeGreaterThanOrEqual(TILE);
    expect(maxX + wallBug.w).toBeLessThanOrEqual(3 * TILE);
    expect(ledgeBug.x).toBeGreaterThan(3 * TILE);
    expect(ledgeBug.x + ledgeBug.w).toBeLessThanOrEqual(6 * TILE);
    ledgeBug.alive = false;
    const x = ledgeBug.x;
    updateEnemies(level, STEP);
    expect(ledgeBug.x).toBe(x);
  });

  it('patrol both ways on open ground', () => {
    const level = parseLevel({ rows: ['P......G', '...b....', '########'] });
    const bug = level.enemies[0];
    bug.vx = 60;
    for (let i = 0; i < 1200; i += 1) updateEnemies(level, STEP);
    expect(bug.x).toBeGreaterThan(0);
    expect(bug.x).toBeLessThan(level.pixelWidth);
  });
});

describe('camera', () => {
  it('follows the player and clamps to the level', () => {
    const state = createGame(LEVELS);
    expect(cameraFor(state).x).toBe(0);
    state.player.x = 30 * TILE;
    expect(cameraFor(state).x).toBe(Math.round(30 * TILE + 11 - 480));
    state.player.x = state.level.pixelWidth;
    expect(cameraFor(state).x).toBe(state.level.pixelWidth - 960);
    expect(cameraFor(state, 100000).x).toBe(0);
  });
});
