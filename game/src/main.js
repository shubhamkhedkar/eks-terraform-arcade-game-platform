import { STEP } from './constants.js';
import { createGame, start, step, togglePause } from './game.js';
import { hudModel } from './hud.js';
import { applyAction, applyKey, createInput, endFrame } from './input.js';
import { LEVELS } from './levels.js';
import { render } from './render.js';
import { loadBest, saveBest } from './storage.js';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const hud = {
  score: document.getElementById('hud-score'),
  best: document.getElementById('hud-best'),
  lives: document.getElementById('hud-lives'),
  stage: document.getElementById('hud-stage'),
  packets: document.getElementById('hud-packets'),
  message: document.getElementById('hud-message'),
};

let storage = null;
try {
  storage = window.localStorage;
} catch {
  storage = null;
}

let state = createGame(LEVELS);
let best = loadBest(storage);
const input = createInput();

function handleAction(action) {
  if (action === 'start') start(state);
  if (action === 'pause') togglePause(state);
  if (action === 'restart') {
    state = createGame(LEVELS);
    start(state);
  }
}

window.addEventListener('keydown', (event) => {
  const action = applyKey(input, event.code, true);
  if (action) event.preventDefault();
  if (!event.repeat) handleAction(action);
});
window.addEventListener('keyup', (event) => {
  if (applyKey(input, event.code, false)) event.preventDefault();
});
window.addEventListener('blur', () => {
  input.left = false;
  input.right = false;
  input.jump = false;
});

for (const button of document.querySelectorAll('[data-action]')) {
  const { action } = button.dataset;
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    handleAction(applyAction(input, action, true));
  });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel']) {
    button.addEventListener(type, () => applyAction(input, action, false));
  }
}

function updateHud() {
  const model = hudModel(state, best);
  for (const [key, el] of Object.entries(hud)) {
    const text = String(model[key]);
    if (el && el.textContent !== text) el.textContent = text;
  }
}

let last = performance.now();
let acc = 0;
function frame(now) {
  acc += Math.min(0.25, (now - last) / 1000);
  last = now;
  while (acc >= STEP) {
    step(state, input, STEP);
    endFrame(input);
    if (state.events.some((e) => e.type === 'gameover' || e.type === 'won')) {
      best = saveBest(storage, state.score);
    }
    acc -= STEP;
  }
  render(ctx, state);
  updateHud();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

fetch('version.json', { cache: 'no-store' })
  .then((res) => (res.ok ? res.json() : null))
  .then((info) => {
    const el = document.getElementById('build-info');
    if (info && el) el.textContent = `build ${info.version} (${info.commit.slice(0, 7)})`;
  })
  .catch(() => {});
