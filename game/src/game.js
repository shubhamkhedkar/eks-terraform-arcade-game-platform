import {
  COYOTE_TIME,
  ENEMY_SPEED,
  GRAVITY,
  JUMP_BUFFER,
  JUMP_CUT_VELOCITY,
  JUMP_VELOCITY,
  MAX_FALL_SPEED,
  MOVE_SPEED,
  PLAYER_SIZE,
  RESPAWN_SHIELD,
  SCORE,
  START_LIVES,
  STOMP_BOUNCE,
  TILE,
  VIEW_HEIGHT,
  VIEW_WIDTH,
} from './constants.js';
import { isSolid, parseLevel, tileAt, tilesOverlapping } from './level.js';
import { moveAndCollide, overlaps, spikeHitbox } from './physics.js';

function spawnPlayer(level) {
  return {
    x: level.spawn.x,
    y: level.spawn.y,
    w: PLAYER_SIZE.w,
    h: PLAYER_SIZE.h,
    vx: 0,
    vy: 0,
    onGround: false,
    coyote: 0,
    jumpBuffer: 0,
    facing: 1,
    shield: 0,
  };
}

function loadLevel(state, index) {
  state.levelIndex = index;
  state.level = parseLevel(state.levelDefs[index]);
  state.player = spawnPlayer(state.level);
  state.levelTime = 0;
}

export function createGame(levelDefs, { startLevel = 0, lives = START_LIVES } = {}) {
  if (!Array.isArray(levelDefs) || levelDefs.length === 0) {
    throw new Error('createGame needs at least one level');
  }
  const state = {
    levelDefs,
    levelIndex: 0,
    level: null,
    player: null,
    score: 0,
    lives,
    status: 'ready',
    time: 0,
    levelTime: 0,
    events: [],
  };
  loadLevel(state, startLevel);
  return state;
}

export function start(state) {
  if (state.status === 'ready') state.status = 'playing';
  return state;
}

export function togglePause(state) {
  if (state.status === 'playing') state.status = 'paused';
  else if (state.status === 'paused') state.status = 'playing';
  return state;
}

function loseLife(state, cause) {
  state.lives -= 1;
  state.events.push({ type: 'hurt', cause });
  if (state.lives <= 0) {
    state.lives = 0;
    state.status = 'gameover';
    state.events.push({ type: 'gameover' });
    return;
  }
  state.player = spawnPlayer(state.level);
  state.player.shield = RESPAWN_SHIELD;
}

function completeLevel(state) {
  const timeBonus = Math.max(0, Math.round(state.level.par - state.levelTime)) * SCORE.timeBonusPerSecond;
  state.score += SCORE.levelClear + timeBonus;
  state.events.push({ type: 'clear', level: state.level.name, timeBonus });
  if (state.levelIndex + 1 >= state.levelDefs.length) {
    state.status = 'won';
    state.events.push({ type: 'won' });
    return;
  }
  loadLevel(state, state.levelIndex + 1);
}

// Bugs walk until they meet a wall or a ledge, then turn around.
export function updateEnemies(level, dt) {
  for (const e of level.enemies) {
    if (!e.alive) continue;
    const nx = e.x + e.vx * dt;
    const lead = e.vx < 0 ? nx : nx + e.w;
    const tx = Math.floor(lead / TILE);
    const midTy = Math.floor((e.y + e.h / 2) / TILE);
    const footTy = Math.floor((e.y + e.h + 1) / TILE);
    if (isSolid(tileAt(level, tx, midTy)) || !isSolid(tileAt(level, tx, footTy))) {
      e.vx = e.vx < 0 ? ENEMY_SPEED : -ENEMY_SPEED;
    } else {
      e.x = nx;
    }
  }
}

function touchingSpike(level, player) {
  return tilesOverlapping(player).some(
    ([tx, ty]) => tileAt(level, tx, ty) === 'spike' && overlaps(player, spikeHitbox(tx, ty)),
  );
}

// Advances the simulation by dt seconds. input = { left, right, jump, jumpPressed }.
export function step(state, input, dt) {
  state.events = [];
  if (state.status !== 'playing') return state;
  state.time += dt;
  state.levelTime += dt;

  const { level } = state;
  const p = state.player;
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  p.vx = dir * MOVE_SPEED;
  if (dir !== 0) p.facing = dir;

  p.jumpBuffer = input.jumpPressed ? JUMP_BUFFER : Math.max(0, p.jumpBuffer - dt);
  p.coyote = p.onGround ? COYOTE_TIME : Math.max(0, p.coyote - dt);
  if (p.jumpBuffer > 0 && p.coyote > 0) {
    p.vy = -JUMP_VELOCITY;
    p.jumpBuffer = 0;
    p.coyote = 0;
    state.events.push({ type: 'jump' });
  }
  // Releasing the jump key early gives a shorter hop.
  if (!input.jump && p.vy < -JUMP_CUT_VELOCITY) p.vy = -JUMP_CUT_VELOCITY;

  p.vy = Math.min(p.vy + GRAVITY * dt, MAX_FALL_SPEED);
  const prevBottom = p.y + p.h;
  const hit = moveAndCollide(level, p, p.vx * dt, p.vy * dt);
  if (hit.onGround || hit.hitCeiling) p.vy = 0;
  p.onGround = hit.onGround;
  p.shield = Math.max(0, p.shield - dt);

  updateEnemies(level, dt);

  for (const packet of level.packets) {
    if (!packet.taken && overlaps(p, packet)) {
      packet.taken = true;
      state.score += SCORE.packet;
      state.events.push({ type: 'packet' });
    }
  }

  for (const e of level.enemies) {
    if (!e.alive || !overlaps(p, e)) continue;
    if (prevBottom <= e.y + 6) {
      e.alive = false;
      p.vy = -STOMP_BOUNCE;
      p.onGround = false;
      state.score += SCORE.stomp;
      state.events.push({ type: 'stomp' });
    } else if (p.shield === 0) {
      loseLife(state, 'bug');
      return state;
    }
  }

  if (touchingSpike(level, p)) {
    loseLife(state, 'spike');
    return state;
  }
  if (p.y > level.pixelHeight) {
    loseLife(state, 'fall');
    return state;
  }
  if (overlaps(p, level.goal)) completeLevel(state);
  return state;
}

// Horizontal follow camera, clamped to the level so the edges never show void.
export function cameraFor(state, viewWidth = VIEW_WIDTH, viewHeight = VIEW_HEIGHT) {
  const { level, player } = state;
  const maxX = Math.max(0, level.pixelWidth - viewWidth);
  const maxY = Math.max(0, level.pixelHeight - viewHeight);
  const x = Math.min(maxX, Math.max(0, player.x + player.w / 2 - viewWidth / 2));
  return { x: Math.round(x), y: maxY };
}
