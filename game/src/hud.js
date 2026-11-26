const MESSAGES = Object.freeze({
  ready: 'Press Enter (or tap Start) to launch',
  paused: 'Paused - press P to resume',
  gameover: 'Out of lives - press R to redeploy',
  won: 'All stages shipped! Press R to play again',
});

export function hudModel(state, best) {
  return {
    score: String(state.score).padStart(6, '0'),
    best: String(Math.max(best, state.score)).padStart(6, '0'),
    lives: state.lives,
    stage: `${state.levelIndex + 1}/${state.levelDefs.length} ${state.level.name}`,
    packets: `${state.level.packets.filter((p) => p.taken).length}/${state.level.packets.length}`,
    message: MESSAGES[state.status] ?? '',
  };
}
