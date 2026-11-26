import { isSolid, tileAt } from './level.js';

// Conservative reachability lint for level design: a standing spot is an empty, non-spike
// tile with a solid tile directly below. From a spot the player can walk to a neighbour,
// jump up to `rise` tiles while drifting up to `reach` tiles sideways, or drop any distance
// while drifting a little further. It ignores ceilings, so it only proves "not obviously
// impossible"; the physics tests cover the real movement.
export function standable(level, tx, ty) {
  const here = tileAt(level, tx, ty);
  return (
    tx >= 0 &&
    tx < level.width &&
    ty >= 0 &&
    ty < level.height &&
    here === null &&
    isSolid(tileAt(level, tx, ty + 1))
  );
}

export function reachableSpots(level, start, { rise = 3, reach = 4 } = {}) {
  const key = (x, y) => `${x},${y}`;
  const seen = new Set([key(start.tx, start.ty)]);
  const queue = [[start.tx, start.ty]];
  while (queue.length > 0) {
    const [x, y] = queue.shift();
    for (let dy = -rise; dy <= level.height; dy += 1) {
      const drift = dy <= 0 ? reach - Math.max(0, -dy - 2) : reach + Math.min(2, Math.floor(dy / 2));
      for (let dx = -drift; dx <= drift; dx += 1) {
        const nx = x + dx;
        const ny = y + dy;
        if (seen.has(key(nx, ny)) || !standable(level, nx, ny)) continue;
        seen.add(key(nx, ny));
        queue.push([nx, ny]);
      }
    }
  }
  return seen;
}

export function goalReachable(level, options) {
  const toTile = (px, size) => Math.floor((px + size / 2) / 32);
  const start = {
    tx: toTile(level.spawn.x, 22),
    ty: Math.floor((level.spawn.y + 27) / 32),
  };
  const spots = reachableSpots(level, start, options);
  return spots.has(`${level.goal.tx},${level.goal.ty}`);
}
