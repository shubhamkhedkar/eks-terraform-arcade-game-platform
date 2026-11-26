import { TILE, VIEW_HEIGHT, VIEW_WIDTH } from './constants.js';
import { cameraFor } from './game.js';

// Everything is drawn from primitives at runtime: no sprite sheets or external assets.
const PALETTE = {
  skyTop: '#0b1d3a',
  skyBottom: '#2b5d8c',
  cloud: 'rgba(255,255,255,0.10)',
  ground: '#1f6f5c',
  groundTop: '#5fd3a6',
  platform: '#7a5cff',
  platformTop: '#b6a6ff',
  spike: '#ff5d73',
  packet: '#ffd166',
  bug: '#ef476f',
  bugEye: '#ffffff',
  hopper: '#f8f9fa',
  visor: '#06d6a0',
  beaconPole: '#cfd8dc',
  beaconLight: '#ffd166',
};

function drawSky(ctx, camera, time) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
  g.addColorStop(0, PALETTE.skyTop);
  g.addColorStop(1, PALETTE.skyBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.fillStyle = PALETTE.cloud;
  for (let i = 0; i < 8; i += 1) {
    const x = ((i * 173 - camera.x * 0.3 + time * 8) % (VIEW_WIDTH + 200)) - 100;
    const y = 40 + ((i * 61) % 160);
    ctx.beginPath();
    ctx.ellipse(x, y, 60, 18, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 40, y - 8, 40, 16, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTiles(ctx, level, camera) {
  const x0 = Math.floor(camera.x / TILE);
  const x1 = Math.min(level.width - 1, Math.ceil((camera.x + VIEW_WIDTH) / TILE));
  for (let ty = 0; ty < level.height; ty += 1) {
    for (let tx = x0; tx <= x1; tx += 1) {
      const tile = level.tiles[ty][tx];
      if (!tile) continue;
      const x = tx * TILE - camera.x;
      const y = ty * TILE - camera.y;
      if (tile === 'spike') {
        ctx.fillStyle = PALETTE.spike;
        for (let i = 0; i < 4; i += 1) {
          ctx.beginPath();
          ctx.moveTo(x + i * 8, y + TILE);
          ctx.lineTo(x + i * 8 + 4, y + TILE / 2);
          ctx.lineTo(x + i * 8 + 8, y + TILE);
          ctx.fill();
        }
        continue;
      }
      const top = ty === 0 || !level.tiles[ty - 1][tx];
      ctx.fillStyle = tile === 'ground' ? PALETTE.ground : PALETTE.platform;
      ctx.fillRect(x, y, TILE, TILE);
      if (top) {
        ctx.fillStyle = tile === 'ground' ? PALETTE.groundTop : PALETTE.platformTop;
        ctx.fillRect(x, y, TILE, 6);
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.18)';
      ctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);
    }
  }
}

function drawPackets(ctx, level, camera, time) {
  ctx.fillStyle = PALETTE.packet;
  for (const p of level.packets) {
    if (p.taken) continue;
    const cx = p.x + p.w / 2 - camera.x;
    const cy = p.y + p.h / 2 - camera.y + Math.sin(time * 4 + p.x) * 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx + 7, cy);
    ctx.lineTo(cx, cy + 8);
    ctx.lineTo(cx - 7, cy);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBugs(ctx, level, camera, time) {
  for (const e of level.enemies) {
    if (!e.alive) continue;
    const x = e.x - camera.x;
    const y = e.y - camera.y;
    ctx.strokeStyle = PALETTE.bug;
    ctx.lineWidth = 2;
    const leg = Math.sin(time * 12 + e.x) * 2;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x + 6 + i * 7, y + e.h - 6);
      ctx.lineTo(x + 4 + i * 7 + leg, y + e.h);
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.bug;
    ctx.beginPath();
    ctx.ellipse(x + e.w / 2, y + e.h / 2, e.w / 2, e.h / 2 - 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.bugEye;
    const eyeX = e.vx < 0 ? x + 6 : x + e.w - 9;
    ctx.fillRect(eyeX, y + 5, 3, 3);
  }
  ctx.lineWidth = 1;
}

function drawBeacon(ctx, goal, camera, time) {
  const x = goal.x - camera.x;
  const y = goal.y - camera.y;
  ctx.fillStyle = PALETTE.beaconPole;
  ctx.fillRect(x + goal.w / 2 - 2, y + 10, 4, goal.h - 10);
  const pulse = 0.5 + 0.5 * Math.sin(time * 5);
  ctx.fillStyle = `rgba(255, 209, 102, ${0.35 + 0.65 * pulse})`;
  ctx.beginPath();
  ctx.arc(x + goal.w / 2, y + 8, 7, 0, Math.PI * 2);
  ctx.fill();
}

function drawHopper(ctx, player, camera, time) {
  if (player.shield > 0 && Math.floor(time * 20) % 2 === 0) return;
  const x = player.x - camera.x;
  const y = player.y - camera.y;
  ctx.fillStyle = PALETTE.hopper;
  ctx.beginPath();
  ctx.roundRect(x, y + 4, player.w, player.h - 4, 6);
  ctx.fill();
  ctx.fillStyle = PALETTE.visor;
  const visorX = player.facing > 0 ? x + 8 : x + 2;
  ctx.fillRect(visorX, y + 10, 12, 6);
  ctx.strokeStyle = PALETTE.hopper;
  ctx.beginPath();
  ctx.moveTo(x + player.w / 2, y + 4);
  ctx.lineTo(x + player.w / 2, y - 2);
  ctx.stroke();
}

export function render(ctx, state) {
  const camera = cameraFor(state);
  const { level, time } = state;
  drawSky(ctx, camera, time);
  drawTiles(ctx, level, camera);
  drawBeacon(ctx, level.goal, camera, time);
  drawPackets(ctx, level, camera, time);
  drawBugs(ctx, level, camera, time);
  drawHopper(ctx, state.player, camera, time);
}
