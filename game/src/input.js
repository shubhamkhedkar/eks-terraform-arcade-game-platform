const BINDINGS = Object.freeze({
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'jump',
  KeyW: 'jump',
  Space: 'jump',
  KeyP: 'pause',
  Escape: 'pause',
  KeyR: 'restart',
  Enter: 'start',
});

const HELD = new Set(['left', 'right', 'jump']);

export function actionFor(code) {
  return Object.hasOwn(BINDINGS, code) ? BINDINGS[code] : null;
}

export function createInput() {
  return { left: false, right: false, jump: false, jumpPressed: false };
}

// Applies a key or touch-button transition and returns the action it maps to (or null).
// jumpPressed is an edge flag: set on the first press, cleared by endFrame().
export function applyAction(input, action, down) {
  if (!HELD.has(action)) return action;
  if (action === 'jump' && down && !input.jump) input.jumpPressed = true;
  input[action] = down;
  return action;
}

export function applyKey(input, code, down) {
  const action = actionFor(code);
  return action ? applyAction(input, action, down) : null;
}

export function endFrame(input) {
  input.jumpPressed = false;
}
