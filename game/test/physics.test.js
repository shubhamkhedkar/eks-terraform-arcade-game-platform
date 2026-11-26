import { describe, expect, it } from 'vitest';
import { TILE } from '../src/constants.js';
import { parseLevel } from '../src/level.js';
import { moveAndCollide, overlaps, spikeHitbox } from '../src/physics.js';

const level = parseLevel({
  rows: ['.....', '..#..', 'P...G', '#####'],
});
const body = (x, y) => ({ x, y, w: 20, h: 20 });

describe('overlaps', () => {
  it('detects intersection and treats touching edges as separate', () => {
    expect(overlaps(body(0, 0), body(10, 10))).toBe(true);
    expect(overlaps(body(0, 0), body(20, 0))).toBe(false);
    expect(overlaps(body(0, 0), body(0, 20))).toBe(false);
  });
});

describe('moveAndCollide', () => {
  it('lands on the floor', () => {
    const b = body(4, 2 * TILE + 10);
    const hit = moveAndCollide(level, b, 0, 5);
    expect(hit.onGround).toBe(true);
    expect(b.y).toBe(3 * TILE - 20);
  });

  it('falls freely through air', () => {
    const b = body(4, 0);
    const hit = moveAndCollide(level, b, 0, 5);
    expect(hit).toEqual({ onGround: false, hitWall: false, hitCeiling: false });
    expect(b.y).toBe(5);
  });

  it('bumps the ceiling', () => {
    const b = body(2 * TILE + 4, 2 * TILE + 2);
    const hit = moveAndCollide(level, b, 0, -6);
    expect(hit.hitCeiling).toBe(true);
    expect(b.y).toBe(2 * TILE);
  });

  it('stops against walls moving right and left', () => {
    const right = body(2 * TILE - 22, TILE + 4);
    expect(moveAndCollide(level, right, 5, 0).hitWall).toBe(true);
    expect(right.x).toBe(2 * TILE - 20);

    const left = body(3 * TILE + 2, TILE + 4);
    expect(moveAndCollide(level, left, -5, 0).hitWall).toBe(true);
    expect(left.x).toBe(3 * TILE);
  });

  it('treats the map edge as a wall', () => {
    const b = body(1, 2 * TILE);
    moveAndCollide(level, b, -4, 0);
    expect(b.x).toBe(0);
  });
});

describe('spikeHitbox', () => {
  it('covers only the lower half of the tile', () => {
    expect(spikeHitbox(1, 2)).toEqual({ x: TILE + 4, y: 2 * TILE + TILE / 2, w: TILE - 8, h: TILE / 2 });
  });
});
