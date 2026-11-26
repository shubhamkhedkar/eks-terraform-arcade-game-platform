export const BEST_SCORE_KEY = 'cloudhopper.best-score';

// localStorage can be missing or throw (private browsing, disabled storage); never crash the game.
export function loadBest(storage) {
  try {
    const value = Number.parseInt(storage?.getItem(BEST_SCORE_KEY) ?? '0', 10);
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

export function saveBest(storage, score) {
  const best = loadBest(storage);
  if (!Number.isFinite(score) || score <= best) return best;
  try {
    storage?.setItem(BEST_SCORE_KEY, String(Math.floor(score)));
  } catch {
    // Keep the in-memory best when storage is unavailable.
  }
  return Math.floor(score);
}
