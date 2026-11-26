import { TILE } from './constants.js';
import { isSolid, tileAt } from './level.js';

const EPS = 0.001;

export function overlaps(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function span(start, size) {
  return [Math.floor(start / TILE), Math.floor((start + size - EPS) / TILE)];
}

// Axis-separated movement against solid tiles. Mutates body.x/body.y and reports contacts.
// Callers must keep |dx| and |dy| below one tile per call (the fixed step guarantees it).
export function moveAndCollide(level, body, dx, dy) {
  const result = { onGround: false, hitWall: false, hitCeiling: false };

  if (dx !== 0) {
    body.x += dx;
    const [ty0, ty1] = span(body.y, body.h);
    const tx = dx > 0 ? Math.floor((body.x + body.w - EPS) / TILE) : Math.floor(body.x / TILE);
    for (let ty = ty0; ty <= ty1; ty += 1) {
      if (isSolid(tileAt(level, tx, ty))) {
        body.x = dx > 0 ? tx * TILE - body.w : (tx + 1) * TILE;
        result.hitWall = true;
        break;
      }
    }
  }

  if (dy !== 0) {
    body.y += dy;
    const [tx0, tx1] = span(body.x, body.w);
    const ty = dy > 0 ? Math.floor((body.y + body.h - EPS) / TILE) : Math.floor(body.y / TILE);
    for (let tx = tx0; tx <= tx1; tx += 1) {
      if (isSolid(tileAt(level, tx, ty))) {
        if (dy > 0) {
          body.y = ty * TILE - body.h;
          result.onGround = true;
        } else {
          body.y = (ty + 1) * TILE;
          result.hitCeiling = true;
        }
        break;
      }
    }
  }

  return result;
}

// Spikes only hurt in the lower half of their tile, which feels fair at speed.
export function spikeHitbox(tx, ty) {
  return { x: tx * TILE + 4, y: ty * TILE + TILE / 2, w: TILE - 8, h: TILE / 2 };
}
