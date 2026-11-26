import { TILE, PLAYER_SIZE, ENEMY_SIZE, ENEMY_SPEED, PACKET_SIZE } from './constants.js';

// Map legend:
//   #  ground block        =  floating platform     ^  spike strip
//   o  data packet (score) b  bug (patrolling enemy)
//   P  player spawn        G  deploy beacon (level goal)
//   .  empty air
const SOLID_TILES = { '#': 'ground', '=': 'platform' };

export function isSolid(tile) {
  return tile === 'ground' || tile === 'platform';
}

export function parseLevel(def) {
  const { name = 'unnamed', rows, par = 60 } = def ?? {};
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error(`Level "${name}" has no rows`);
  }
  const width = rows[0].length;
  const tiles = [];
  const packets = [];
  const enemies = [];
  let spawn = null;
  let goal = null;

  rows.forEach((row, y) => {
    if (row.length !== width) {
      throw new Error(`Level "${name}" row ${y} is ${row.length} wide, expected ${width}`);
    }
    const line = [];
    [...row].forEach((ch, x) => {
      const px = x * TILE;
      const py = y * TILE;
      let tile = null;
      switch (ch) {
        case '#':
        case '=':
          tile = SOLID_TILES[ch];
          break;
        case '^':
          tile = 'spike';
          break;
        case 'o':
          packets.push({
            x: px + (TILE - PACKET_SIZE) / 2,
            y: py + (TILE - PACKET_SIZE) / 2,
            w: PACKET_SIZE,
            h: PACKET_SIZE,
            taken: false,
          });
          break;
        case 'b':
          enemies.push({
            x: px + (TILE - ENEMY_SIZE.w) / 2,
            y: py + TILE - ENEMY_SIZE.h,
            w: ENEMY_SIZE.w,
            h: ENEMY_SIZE.h,
            vx: -ENEMY_SPEED,
            alive: true,
          });
          break;
        case 'P':
          if (spawn) throw new Error(`Level "${name}" has more than one spawn`);
          spawn = { x: px + (TILE - PLAYER_SIZE.w) / 2, y: py + TILE - PLAYER_SIZE.h };
          break;
        case 'G':
          if (goal) throw new Error(`Level "${name}" has more than one goal`);
          goal = { x: px + 6, y: py - TILE, w: TILE - 12, h: TILE * 2, tx: x, ty: y };
          break;
        case '.':
          break;
        default:
          throw new Error(`Level "${name}" has unknown tile "${ch}" at ${x},${y}`);
      }
      line.push(tile);
    });
    tiles.push(line);
  });

  if (!spawn) throw new Error(`Level "${name}" has no spawn (P)`);
  if (!goal) throw new Error(`Level "${name}" has no goal (G)`);

  return {
    name,
    par,
    width,
    height: rows.length,
    pixelWidth: width * TILE,
    pixelHeight: rows.length * TILE,
    tiles,
    packets,
    enemies,
    spawn,
    goal,
  };
}

// Outside the map: the left/right edges act as walls, above and below are open
// (falling off the bottom costs a life).
export function tileAt(level, tx, ty) {
  if (tx < 0 || tx >= level.width) return 'ground';
  if (ty < 0 || ty >= level.height) return null;
  return level.tiles[ty][tx];
}

// Every tile coordinate a box overlaps.
export function tilesOverlapping(box) {
  const x0 = Math.floor(box.x / TILE);
  const x1 = Math.floor((box.x + box.w - 0.001) / TILE);
  const y0 = Math.floor(box.y / TILE);
  const y1 = Math.floor((box.y + box.h - 0.001) / TILE);
  const out = [];
  for (let ty = y0; ty <= y1; ty += 1) {
    for (let tx = x0; tx <= x1; tx += 1) out.push([tx, ty]);
  }
  return out;
}
