// Tuning values for Cloudhopper. Units are pixels and seconds.
export const TILE = 32;
export const VIEW_WIDTH = 960;
export const VIEW_HEIGHT = 480;

export const GRAVITY = 1800;
export const MOVE_SPEED = 220;
export const JUMP_VELOCITY = 640;
export const JUMP_CUT_VELOCITY = JUMP_VELOCITY * 0.45;
export const STOMP_BOUNCE = JUMP_VELOCITY * 0.6;
export const MAX_FALL_SPEED = 900;
export const COYOTE_TIME = 0.1;
export const JUMP_BUFFER = 0.12;
export const RESPAWN_SHIELD = 1.5;

export const ENEMY_SPEED = 60;
export const START_LIVES = 3;

export const PLAYER_SIZE = Object.freeze({ w: 22, h: 28 });
export const ENEMY_SIZE = Object.freeze({ w: 26, h: 20 });
export const PACKET_SIZE = 16;

export const SCORE = Object.freeze({
  packet: 100,
  stomp: 250,
  levelClear: 1000,
  timeBonusPerSecond: 10,
});

// Fixed simulation step: small enough that nothing moves more than a tile per step.
export const STEP = 1 / 120;
