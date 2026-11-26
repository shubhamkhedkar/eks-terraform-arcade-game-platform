import { describe, expect, it } from 'vitest';
import { TILE } from '../src/constants.js';
import { isSolid, parseLevel, tileAt, tilesOverlapping } from '../src/level.js';
import { LEVELS } from '../src/levels.js';
import { goalReachable, standable } from '../src/reach.js';

describe('parseLevel', () => {
  it('extracts tiles, entities, spawn and goal', () => {
    const level = parseLevel({
      name: 'mini',
      par: 20,
      rows: ['..o..', 'P.b^G', '#=###'],
    });
    expect(level.width).toBe(5);
    expect(level.height).toBe(3);
    expect(level.pixelWidth).toBe(5 * TILE);
    expect(level.par).toBe(20);
    expect(level.tiles[2]).toEqual(['ground', 'platform', 'ground', 'ground', 'ground']);
    expect(level.tiles[1][3]).toBe('spike');
    expect(level.packets).toHaveLength(1);
    expect(level.enemies).toHaveLength(1);
    expect(level.enemies[0].alive).toBe(true);
    expect(level.spawn.y + 28).toBe(2 * TILE);
    expect(level.goal).toMatchObject({ tx: 4, ty: 1 });
  });

  it('defaults the par time', () => {
    expect(parseLevel({ rows: ['PG', '##'] }).par).toBe(60);
  });

  it.each([
    [{ name: 'empty', rows: [] }, /no rows/],
    [undefined, /no rows/],
    [{ name: 'ragged', rows: ['P.G', '##'] }, /row 1 is 2 wide/],
    [{ name: 'nospawn', rows: ['..G', '###'] }, /no spawn/],
    [{ name: 'nogoal', rows: ['P..', '###'] }, /no goal/],
    [{ name: 'twospawn', rows: ['PPG', '###'] }, /more than one spawn/],
    [{ name: 'twogoal', rows: ['PGG', '###'] }, /more than one goal/],
    [{ name: 'junk', rows: ['P?G', '###'] }, /unknown tile "\?"/],
  ])('rejects invalid level %#', (def, message) => {
    expect(() => parseLevel(def)).toThrow(message);
  });
});

describe('tile helpers', () => {
  const level = parseLevel({ rows: ['P.G', '#.#'] });

  it('treats side edges as walls and top/bottom as open', () => {
    expect(tileAt(level, -1, 0)).toBe('ground');
    expect(tileAt(level, 3, 0)).toBe('ground');
    expect(tileAt(level, 0, -1)).toBeNull();
    expect(tileAt(level, 0, 2)).toBeNull();
    expect(tileAt(level, 1, 1)).toBeNull();
  });

  it('classifies solids', () => {
    expect(isSolid('ground')).toBe(true);
    expect(isSolid('platform')).toBe(true);
    expect(isSolid('spike')).toBe(false);
    expect(isSolid(null)).toBe(false);
  });

  it('lists overlapped tiles', () => {
    expect(tilesOverlapping({ x: 0, y: 0, w: TILE, h: TILE })).toEqual([[0, 0]]);
    expect(tilesOverlapping({ x: 20, y: 20, w: 20, h: 20 })).toHaveLength(4);
  });
});

describe('shipped levels', () => {
  it.each(LEVELS.map((def) => [def.name, def]))('%s is valid and completable', (_name, def) => {
    const level = parseLevel(def);
    expect(level.height).toBe(15);
    expect(level.packets.length).toBeGreaterThan(5);
    expect(level.enemies.length).toBeGreaterThan(0);
    expect(standable(level, level.goal.tx, level.goal.ty)).toBe(true);
    for (const e of level.enemies) {
      expect(isSolid(tileAt(level, Math.floor((e.x + e.w / 2) / TILE), Math.floor((e.y + e.h) / TILE)))).toBe(true);
    }
    expect(goalReachable(level)).toBe(true);
  });

  it('flags an unreachable goal', () => {
    const level = parseLevel({ rows: ['.........G', 'P........#', '##.......#'] });
    expect(goalReachable(level)).toBe(false);
  });

  it('only treats in-bounds empty tiles above solids as standable', () => {
    const level = parseLevel({ rows: ['P^G', '###'] });
    expect(standable(level, 0, 0)).toBe(true);
    expect(standable(level, 1, 0)).toBe(false);
    expect(standable(level, -1, 0)).toBe(false);
    expect(standable(level, 0, 1)).toBe(false);
  });
});
