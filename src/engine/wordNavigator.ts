/**
 * src/engine/wordNavigator.ts
 *
 * Smart spatial word navigation for large crosswords (500+ words):
 *  - Avoids always snapping back to word[0] ("ЧЕЛОВЕК") after skips or solves.
 *  - Tracks a visited set so pressing "Next" visits every unsolved word once
 *    before wrapping around (zero frustrating short loops).
 *  - Scores candidates by: direct intersection with current word, presence of
 *    revealed crossing letters, spatial proximity on the grid, and cozy length.
 */

import { CrosswordEngine } from './crosswordEngine';
import { CrosswordWord } from '../types';

function wordCenter(word: CrosswordWord): { x: number; y: number } {
  const len = Math.max(1, word.answer.length);
  const dx = word.direction === 'H' ? 1 : 0;
  const dy = word.direction === 'V' ? 1 : 0;
  return {
    x: word.startX + ((len - 1) * dx) / 2,
    y: word.startY + ((len - 1) * dy) / 2,
  };
}

function getWordCellKeys(word: CrosswordWord): Set<string> {
  const keys = new Set<string>();
  const dx = word.direction === 'H' ? 1 : 0;
  const dy = word.direction === 'V' ? 1 : 0;
  for (let i = 0; i < word.answer.length; i++) {
    keys.add(`${word.startX + i * dx},${word.startY + i * dy}`);
  }
  return keys;
}

function countRevealedCells(engine: CrosswordEngine, word: CrosswordWord): number {
  const dx = word.direction === 'H' ? 1 : 0;
  const dy = word.direction === 'V' ? 1 : 0;
  let count = 0;
  for (let i = 0; i < word.answer.length; i++) {
    if (engine.getCell(word.startX + i * dx, word.startY + i * dy)?.solved) {
      count++;
    }
  }
  return count;
}

function hasIntersection(aKeys: Set<string>, word: CrosswordWord): boolean {
  const dx = word.direction === 'H' ? 1 : 0;
  const dy = word.direction === 'V' ? 1 : 0;
  for (let i = 0; i < word.answer.length; i++) {
    if (aKeys.has(`${word.startX + i * dx},${word.startY + i * dy}`)) {
      return true;
    }
  }
  return false;
}

/**
 * Picks a friendly starting word inside `preferredPool` (e.g. unlocked page 0).
 * - If progress already exists, picks an unsolved word with the most revealed letters.
 * - On a brand-new board, picks among cozy 4–6 letter words instead of always word[0].
 */
export function pickInitialWord(
  engine: CrosswordEngine,
  preferredIds?: Set<string>,
  rng: () => number = Math.random
): CrosswordWord | null {
  const all = engine.getAllWords();
  if (all.length === 0) return null;

  const unsolved = all.filter((w) => !w.solved);
  if (unsolved.length === 0) return all[0];

  const pool =
    preferredIds && preferredIds.size > 0
      ? unsolved.filter((w) => preferredIds.has(w.id))
      : unsolved;
  const effectivePool = pool.length > 0 ? pool : unsolved;

  // Prefer words that already have revealed crossing letters (resuming play)
  const withHints = effectivePool
    .map((word) => ({ word, revealed: countRevealedCells(engine, word) }))
    .filter((entry) => entry.revealed > 0);

  if (withHints.length > 0) {
    withHints.sort((a, b) => {
      if (b.revealed !== a.revealed) return b.revealed - a.revealed;
      return a.word.answer.length - b.word.answer.length;
    });
    return withHints[0].word;
  }

  // Fresh game: pick a pleasant 4–6 letter word inside the starting page
  const cozy = effectivePool.filter((w) => w.answer.length >= 4 && w.answer.length <= 6);
  const pickFrom = cozy.length > 0 ? cozy : effectivePool;
  const idx = Math.min(pickFrom.length - 1, Math.floor(rng() * pickFrom.length));
  return pickFrom[idx];
}

export interface PickNextOptions {
  /** Word IDs already shown in this skip cycle (excluded until all unsolved are visited) */
  visitedIds: Set<string>;
  /** Restrict to these IDs first (e.g. currently unlocked pages) before spilling over */
  preferredIds?: Set<string>;
  /** Require at least 1 unrevealed letter (always true for unsolved words) */
  onlyUnsolved?: boolean;
}

export interface PickNextResult {
  word: CrosswordWord | null;
  /** True when every unsolved candidate in the active pool was visited and the cycle wrapped */
  didResetVisited: boolean;
}

/**
 * Selects the best next word relative to `currentWord` without looping back to
 * already-visited words until the active pool is exhausted.
 *
 * Scoring (lower = better):
 *  - Strong bonus for direct intersection with `currentWord`
 *  - Bonus for having >= 1 revealed letter from crossing solved words
 *  - Linear Euclidean distance on the grid (smooth camera flight)
 *  - Mild preference for medium cozy word lengths (3–7 letters)
 */
export function pickNextSmartWord(
  engine: CrosswordEngine,
  currentWord: CrosswordWord | null,
  options: PickNextOptions
): PickNextResult {
  const all = engine.getAllWords();
  if (all.length === 0) return { word: null, didResetVisited: false };

  const onlyUnsolved = options.onlyUnsolved ?? true;
  const currentId = currentWord?.id ?? null;

  let baseCandidates = all.filter(
    (w) => w.id !== currentId && (!onlyUnsolved || !w.solved)
  );
  if (baseCandidates.length === 0) {
    return { word: null, didResetVisited: false };
  }

  // Prefer unlocked pages if any unsolved words remain there
  if (options.preferredIds && options.preferredIds.size > 0) {
    const inPreferred = baseCandidates.filter((w) => options.preferredIds!.has(w.id));
    if (inPreferred.length > 0) {
      baseCandidates = inPreferred;
    }
  }

  // Exclude already-visited words to eliminate short repetitive loops
  let unvisited = baseCandidates.filter((w) => !options.visitedIds.has(w.id));
  let didResetVisited = false;
  if (unvisited.length === 0) {
    unvisited = baseCandidates;
    didResetVisited = true;
  }

  if (!currentWord) {
    return { word: unvisited[0], didResetVisited };
  }

  const origin = wordCenter(currentWord);
  const originKeys = getWordCellKeys(currentWord);

  let bestWord = unvisited[0];
  let bestScore = Infinity;

  for (const cand of unvisited) {
    const cCenter = wordCenter(cand);
    const dist = Math.hypot(cCenter.x - origin.x, cCenter.y - origin.y);
    const intersects = hasIntersection(originKeys, cand);
    const revealed = countRevealedCells(engine, cand);
    const lengthPenalty = cand.answer.length > 8 ? (cand.answer.length - 8) * 1.4 : 0;

    // Lower score wins
    const score =
      dist -
      (intersects ? 14 : 0) -
      Math.min(3, revealed) * 4 +
      lengthPenalty;

    if (score < bestScore) {
      bestScore = score;
      bestWord = cand;
    }
  }

  return { word: bestWord, didResetVisited };
}
