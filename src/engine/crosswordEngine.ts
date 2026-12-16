import { CrosswordWord, GridCell, CrosswordStats, Direction, Category, WordTier } from '../types';
import type { RawQuestion } from '../data/bootstrapQuestions';
import { STARTER_WORDS } from '../progression/starterWords';
import { LevelRecipe, OrganicLevelResult, getLevelRecipe } from './organicRecipes';
import { RegionCrosswordChunk } from '../planet/types';

export type { LevelRecipe, OrganicLevelResult };

export interface GenesisSeed {
  answer: string;
  clue: string;
  category: Category;
  author: string;
}

export const GENESIS_SEEDS: Record<WordTier, GenesisSeed> = {
  1: {
    answer: 'МИР',
    clue: 'Согласие, покой, отсутствие вражды и войны, или вселенная и планета.',
    category: 'general',
    author: 'Русская_Энциклопедия',
  },
  2: {
    answer: 'ГОРОД',
    clue: 'Крупный населенный пункт с административным центром.',
    category: 'geography',
    author: 'Русская_Энциклопедия',
  },
  3: {
    answer: 'ПЛАНЕТА',
    clue: 'Небесное тело, вращающееся вокруг звезды по орбите.',
    category: 'science',
    author: 'Русская_Энциклопедия',
  },
  4: {
    answer: 'АТМОСФЕРА',
    clue: 'Газовая оболочка, окружающая небесное тело.',
    category: 'science',
    author: 'Русская_Энциклопедия',
  },
  5: {
    answer: 'ФИЛОСОФИЯ',
    clue: 'Наука о всеобщих законах развития природы, человека и мышления.',
    category: 'science',
    author: 'Русская_Энциклопедия',
  },
  6: {
    answer: 'ВСЕЛЕННАЯ',
    clue: 'Глобальная взаимосвязанная система небесных тел и галактик.',
    category: 'science',
    author: 'Русская_Энциклопедия',
  },
};

export class CrosswordEngine {
  public cells: Map<string, GridCell> = new Map();
  public cellsList: GridCell[] = [];
  public words: Map<string, CrosswordWord> = new Map();
  
  // Ghost Universe Layer: wordId -> Set<peerId> tracking remote peer solves without altering local player grid
  private peerSolvedWords: Map<string, Set<string>> = new Map();

  // Quick index: maps char -> list of cell coords {x, y, wordId, direction}
  private charIndex: Map<string, Array<{ x: number; y: number; wordId: string; direction: Direction }>> = new Map();

  // Bounds
  public minX: number = 0;
  public maxX: number = 0;
  public minY: number = 0;
  public maxY: number = 0;

  // Active difficulty tier & tier-segregated pools
  public activeTier: WordTier = 1;
  public questionPoolByTier: Map<WordTier, RawQuestion[]> = new Map();

  // Unplaced pool of questions (backwards compatibility)
  public questionPool: RawQuestion[] = [];

  constructor(initialTier: WordTier = 1) {
    this.activeTier = initialTier;
    this.initPools();
  }

  public static inferTierFromLength(len: number): WordTier {
    if (len <= 4) return 1;
    if (len === 5) return 2;
    if (len <= 7) return 3;
    if (len <= 9) return 4;
    if (len <= 11) return 5;
    return 6;
  }

  public setTier(tier: WordTier): void {
    this.activeTier = tier;
  }

  public getActiveTier(): WordTier {
    return this.activeTier;
  }

  public initPools(questions?: RawQuestion[]): void {
    for (let t = 1; t <= 6; t++) {
      this.questionPoolByTier.set(t as WordTier, []);
    }
    if (questions && questions.length > 0) {
      this.questionPool = [...questions];
      for (const q of questions) {
        const t = q.tier ?? CrosswordEngine.inferTierFromLength(q.answer.length);
        this.questionPoolByTier.get(t)?.push({ ...q, tier: t });
      }
    }
  }

  private cellKey(x: number, y: number): string {
    return `${x},${y}`;
  }

  public getCell(x: number, y: number): GridCell | undefined {
    return this.cells.get(this.cellKey(x, y));
  }

  public getWord(id: string): CrosswordWord | undefined {
    return this.words.get(id);
  }

  public getAllWords(): CrosswordWord[] {
    return Array.from(this.words.values());
  }

  public getStats(): CrosswordStats {
    let totalLetters = this.cellsList.length;
    let uniqueIntersections = 0;

    for (let i = 0; i < this.cellsList.length; i++) {
      if (this.cellsList[i].wordIds.length > 1) {
        uniqueIntersections++;
      }
    }

    const solvedWords = Array.from(this.words.values()).filter(w => w.solved).length;

    return {
      totalWords: this.words.size,
      solvedWords,
      totalLetters,
      uniqueIntersections,
      minX: this.minX,
      maxX: this.maxX,
      minY: this.minY,
      maxY: this.maxY,
    };
  }

  // Check which letters of a word are already revealed by intersecting solved words
  public getWordRevealedLetters(word: CrosswordWord): string[] {
    const result: string[] = [];
    const dx = word.direction === 'H' ? 1 : 0;
    const dy = word.direction === 'V' ? 1 : 0;

    for (let i = 0; i < word.answer.length; i++) {
      const cx = word.startX + i * dx;
      const cy = word.startY + i * dy;
      const cell = this.cells.get(this.cellKey(cx, cy));
      if (cell && cell.solved) {
        result.push(cell.char);
      } else {
        result.push('');
      }
    }
    return result;
  }

  // Sanitize Russian word (uppercase, letters only, Ё -> Е)
  public static cleanWord(word: string): string {
    return word
      .toUpperCase()
      .replace(/Ё/g, 'Е')
      .replace(/[^А-Я]/g, '');
  }

  // Check if placing word at (startX, startY, dir) is strictly valid
  private canPlaceWord(
    answer: string,
    startX: number,
    startY: number,
    dir: Direction
  ): { valid: boolean; intersections: number } {
    const len = answer.length;
    let intersections = 0;

    const dx = dir === 'H' ? 1 : 0;
    const dy = dir === 'V' ? 1 : 0;
    const px = dir === 'H' ? 0 : 1; // Perpendicular direction
    const py = dir === 'H' ? 1 : 0;

    // Check boundary cells immediately before start and after end
    const beforeKey = this.cellKey(startX - dx, startY - dy);
    if (this.cells.has(beforeKey)) return { valid: false, intersections: 0 };

    const afterKey = this.cellKey(startX + len * dx, startY + len * dy);
    if (this.cells.has(afterKey)) return { valid: false, intersections: 0 };

    for (let i = 0; i < len; i++) {
      const x = startX + i * dx;
      const y = startY + i * dy;
      const key = this.cellKey(x, y);
      const existing = this.cells.get(key);

      if (existing) {
        if (existing.char !== answer[i]) {
          return { valid: false, intersections: 0 };
        }
        intersections++;
      } else {
        const neighbor1 = this.cells.get(this.cellKey(x + px, y + py));
        const neighbor2 = this.cells.get(this.cellKey(x - px, y - py));
        if (neighbor1 || neighbor2) {
          return { valid: false, intersections: 0 };
        }
      }
    }

    return { valid: true, intersections };
  }

  // Add word to grid
  public placeWord(
    clue: string,
    rawAnswer: string,
    category: Category,
    author: string,
    isPersonal: boolean = false,
    forceCoord?: { x: number; y: number; dir: Direction },
    tier?: WordTier,
    level?: number
  ): CrosswordWord | null {
    const answer = CrosswordEngine.cleanWord(rawAnswer);
    if (answer.length < 2) return null;

    let targetX = 0;
    let targetY = 0;
    let targetDir: Direction = 'H';

    if (forceCoord) {
      targetX = forceCoord.x;
      targetY = forceCoord.y;
      targetDir = forceCoord.dir;
    } else if (this.words.size === 0) {
      targetX = -Math.floor(answer.length / 2);
      targetY = 0;
      targetDir = 'H';
    } else {
      type Candidate = { x: number; y: number; dir: Direction; intersections: number; distToCenter: number };
      const candidates: Candidate[] = [];

      for (let i = 0; i < answer.length; i++) {
        const char = answer[i];
        const matchingAnchors = this.charIndex.get(char);
        if (!matchingAnchors) continue;

        for (const anchor of matchingAnchors) {
          const candidateDir: Direction = anchor.direction === 'H' ? 'V' : 'H';
          const candidateX = candidateDir === 'H' ? anchor.x - i : anchor.x;
          const candidateY = candidateDir === 'H' ? anchor.y : anchor.y - i;

          const check = this.canPlaceWord(answer, candidateX, candidateY, candidateDir);
          if (check.valid && check.intersections >= 1) {
            const dist = Math.hypot(candidateX, candidateY);
            candidates.push({
              x: candidateX,
              y: candidateY,
              dir: candidateDir,
              intersections: check.intersections,
              distToCenter: dist,
            });
          }
        }
      }

      if (candidates.length === 0) {
        return null;
      }

      candidates.sort((a, b) => {
        if (b.intersections !== a.intersections) {
          return b.intersections - a.intersections;
        }
        return a.distToCenter - b.distToCenter;
      });

      const topCandidates = candidates.slice(0, Math.min(3, candidates.length));
      const picked = topCandidates[Math.floor(Math.random() * topCandidates.length)];

      targetX = picked.x;
      targetY = picked.y;
      targetDir = picked.dir;
    }

    const wordTier: WordTier = tier ?? this.activeTier;
    const wordId = `word_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
    const newWord: CrosswordWord = {
      id: wordId,
      clue,
      answer,
      category,
      author,
      startX: targetX,
      startY: targetY,
      direction: targetDir,
      solved: false,
      solvedCount: 0,
      createdAt: Date.now(),
      isPersonal,
      tier: wordTier,
      level,
    };

    Object.defineProperty(newWord, 'isSolved', {
      get: function() { return this.solved; },
      set: function(val: boolean) { this.solved = val; },
      configurable: true,
      enumerable: true,
    });
    Object.defineProperty(newWord, 'length', {
      get: function() { return this.answer.length; },
      configurable: true,
      enumerable: true,
    });

    const dx = targetDir === 'H' ? 1 : 0;
    const dy = targetDir === 'V' ? 1 : 0;

    for (let i = 0; i < answer.length; i++) {
      const cx = targetX + i * dx;
      const cy = targetY + i * dy;
      const key = this.cellKey(cx, cy);
      const existing = this.cells.get(key);

      if (existing) {
        existing.wordIds.push(wordId);
      } else {
        const newCell: GridCell = {
          x: cx,
          y: cy,
          char: answer[i],
          wordIds: [wordId],
          solved: false,
        };
        this.cells.set(key, newCell);
        this.cellsList.push(newCell);
      }

      let charList = this.charIndex.get(answer[i]);
      if (!charList) {
        charList = [];
        this.charIndex.set(answer[i], charList);
      }
      charList.push({ x: cx, y: cy, wordId, direction: targetDir });

      if (this.words.size === 0 && i === 0) {
        this.minX = this.maxX = cx;
        this.minY = this.maxY = cy;
      } else {
        this.minX = Math.min(this.minX, cx);
        this.maxX = Math.max(this.maxX, cx);
        this.minY = Math.min(this.minY, cy);
        this.maxY = Math.max(this.maxY, cy);
      }
    }

    this.words.set(wordId, newWord);
    return newWord;
  }

  // Solves a word and reveals its letters
  public solveWord(wordId: string): boolean {
    const word = this.words.get(wordId);
    if (!word) return false;

    word.solved = true;
    (word as any).isSolved = true;
    word.solvedCount++;

    const dx = word.direction === 'H' ? 1 : 0;
    const dy = word.direction === 'V' ? 1 : 0;

    for (let i = 0; i < word.answer.length; i++) {
      const cx = word.startX + i * dx;
      const cy = word.startY + i * dy;
      const cell = this.cells.get(this.cellKey(cx, cy));
      if (cell) {
        cell.solved = true;
      }
    }

    return true;
  }

  /**
   * Records a solve event from a remote peer in the Ghost Universe layer.
   * Leaves word.solved = false and cell.solved = false for the local player.
   */
  public recordPeerSolvedWord(wordId: string, peerId: string): boolean {
    const word = this.words.get(wordId);
    if (!word) return false;

    const normalizedPeerId = peerId || 'anonymous_peer';
    let peers = this.peerSolvedWords.get(wordId);
    if (!peers) {
      peers = new Set<string>();
      this.peerSolvedWords.set(wordId, peers);
    }

    const isNewPeer = !peers.has(normalizedPeerId);
    peers.add(normalizedPeerId);

    if (isNewPeer) {
      word.solvedCount++;
    }

    return true;
  }

  /**
   * Returns count of distinct peers who have solved this word in the Ghost Universe.
   */
  public getPeerSolvedCount(wordId: string): number {
    return this.peerSolvedWords.get(wordId)?.size ?? 0;
  }

  /**
   * Returns true if at least one peer has solved this word in the Ghost Universe.
   */
  public isPeerSolved(wordId: string): boolean {
    return (this.peerSolvedWords.get(wordId)?.size ?? 0) > 0;
  }

  /**
   * Semantic alias for isPeerSolved for canvas badges and UI renderers.
   */
  public isWordSolvedByPeer(wordId: string): boolean {
    return this.isPeerSolved(wordId);
  }

  /**
   * Returns list of peer IDs who have solved this word.
   */
  public getPeerSolvedPeers(wordId: string): string[] {
    const peers = this.peerSolvedWords.get(wordId);
    return peers ? Array.from(peers) : [];
  }

  /**
   * Clears peer solves (useful on shard switch or grid reset).
   */
  public clearPeerSolves(): void {
    this.peerSolvedWords.clear();
  }

  // Pop a random unplaced question from the pool (tier-aware)
  public popNextQuestion(tier?: WordTier): RawQuestion | null {
    const targetTier = tier ?? this.activeTier;
    let pool = this.questionPoolByTier.get(targetTier);

    if (!pool || pool.length === 0) {
      // Fallback: refill from questionPool matching targetTier
      const matching = this.questionPool.filter(
        q => (q.tier ?? CrosswordEngine.inferTierFromLength(q.answer.length)) === targetTier
      );
      if (matching.length > 0) {
        pool = [...matching];
      } else {
        pool = [...this.questionPool];
      }
      this.questionPoolByTier.set(targetTier, pool);
    }

    if (!pool || pool.length === 0) return null;
    const idx = Math.floor(Math.random() * pool.length);
    const [q] = pool.splice(idx, 1);
    return q;
  }

  // Ingest external questions array (from chunks or SQLite export)
  public addQuestionsToPool(questions: RawQuestion[], tier?: WordTier): void {
    this.questionPool.push(...questions);
    for (const q of questions) {
      const targetTier = tier ?? q.tier ?? CrosswordEngine.inferTierFromLength(q.answer.length);
      let pool = this.questionPoolByTier.get(targetTier);
      if (!pool) {
        pool = [];
        this.questionPoolByTier.set(targetTier, pool);
      }
      pool.push({ ...q, tier: targetTier });
    }
  }

  // Automatically expands the crossword universe by weaving N new words into the frontier!
  public expandUniverse(targetAddCount: number = 8, tier?: WordTier): CrosswordWord[] {
    const activeTier = tier ?? this.activeTier;
    const newlyAdded: CrosswordWord[] = [];
    let attempts = 0;
    const maxAttempts = targetAddCount * 30;

    while (newlyAdded.length < targetAddCount && attempts < maxAttempts) {
      attempts++;
      const nextQ = this.popNextQuestion(activeTier);
      if (!nextQ) break;

      const placed = this.placeWord(
        nextQ.clue,
        nextQ.answer,
        nextQ.category,
        nextQ.author || 'Русская_Энциклопедия',
        nextQ.isPersonal,
        undefined,
        activeTier
      );

      if (placed) {
        newlyAdded.push(placed);
      } else {
        const pool = this.questionPoolByTier.get(activeTier);
        if (pool) {
          pool.push(nextQ);
        }
      }
    }

    return newlyAdded;
  }

  // Initialize Genesis Crossword for a specific tier
  public buildGenesisGrid(targetWordCount: number = 85, tier: WordTier = 1): void {
    this.activeTier = tier;
    this.peerSolvedWords.clear();
    const seed = GENESIS_SEEDS[tier] || GENESIS_SEEDS[1];
    this.placeWord(
      seed.clue,
      seed.answer,
      seed.category,
      seed.author,
      false,
      undefined,
      tier
    );

    let placedWordsCount = 1;
    // For Tier 1 Genesis, prioritize starter words in first 5-8 cells before opening random pool
    if (tier === 1) {
      const candidates = STARTER_WORDS.filter(w => w.answer !== seed.answer);
      const targetStarterCount = Math.min(8, Math.max(5, targetWordCount - 1));

      for (const sw of candidates) {
        if (placedWordsCount >= targetStarterCount + 1) break;
        const placed = this.placeWord(
          sw.clue,
          sw.answer,
          (sw.category as Category) || 'general',
          sw.author || 'Русская_Энциклопедия',
          false,
          undefined,
          1
        );
        if (placed) {
          placedWordsCount++;
        }
      }
    }

    const remainingCount = Math.max(0, targetWordCount - placedWordsCount);
    if (remainingCount > 0) {
      this.expandUniverse(remainingCount, tier);
    }
  }

  // ============================================================================
  // ORGANIC CROSSWORDS & PROGRESSIVE LEVEL CAMPAIGN (Milestone 1)
  // ============================================================================

  /**
   * Completely removes a word and unlinks all its cells and index entries.
   */
  public removeWord(wordId: string): boolean {
    const word = this.words.get(wordId);
    if (!word) return false;

    this.words.delete(wordId);
    this.peerSolvedWords.delete(wordId);

    const dx = word.direction === 'H' ? 1 : 0;
    const dy = word.direction === 'V' ? 1 : 0;

    for (let i = 0; i < word.answer.length; i++) {
      const cx = word.startX + i * dx;
      const cy = word.startY + i * dy;
      const key = this.cellKey(cx, cy);
      const cell = this.cells.get(key);
      if (cell) {
        cell.wordIds = cell.wordIds.filter(id => id !== wordId);
        if (cell.wordIds.length === 0) {
          this.cells.delete(key);
          const idx = this.cellsList.indexOf(cell);
          if (idx !== -1) {
            this.cellsList.splice(idx, 1);
          }
        }
      }

      // Remove from charIndex
      const char = word.answer[i];
      const charList = this.charIndex.get(char);
      if (charList) {
        const filtered = charList.filter(item => item.wordId !== wordId);
        if (filtered.length === 0) {
          this.charIndex.delete(char);
        } else {
          this.charIndex.set(char, filtered);
        }
      }
    }

    this.recalculateBounds();
    return true;
  }

  /**
   * Recalculates canvas bounding coordinates based on all active cells.
   */
  public recalculateBounds(): void {
    if (this.cellsList.length === 0) {
      this.minX = 0;
      this.maxX = 0;
      this.minY = 0;
      this.maxY = 0;
      return;
    }

    this.minX = Infinity;
    this.maxX = -Infinity;
    this.minY = Infinity;
    this.maxY = -Infinity;

    for (const cell of this.cellsList) {
      this.minX = Math.min(this.minX, cell.x);
      this.maxX = Math.max(this.maxX, cell.x);
      this.minY = Math.min(this.minY, cell.y);
      this.maxY = Math.max(this.maxY, cell.y);
    }
  }

  /**
   * Clears the entire crossword grid and all index structures.
   */
  public clearGrid(): void {
    this.cells.clear();
    this.cellsList = [];
    this.words.clear();
    this.charIndex.clear();
    this.peerSolvedWords.clear();
    this.minX = 0;
    this.maxX = 0;
    this.minY = 0;
    this.maxY = 0;
  }

  /**
   * Loads a massive continental region crossword chunk (e.g. 300+ pre-baked words)
   * into the engine, resetting existing grid and rebuilding cell maps and bounds.
   */
  public loadRegionChunk(chunk: RegionCrosswordChunk, solvedWordIds?: string[]): CrosswordWord[] {
    this.clearGrid();
    const solvedSet = new Set(solvedWordIds || []);
    const loadedWords: CrosswordWord[] = [];

    for (const w of chunk.words) {
      const isSolved = solvedSet.has(w.id);
      const answer = CrosswordEngine.cleanWord(w.answer);
      const category = (w.category as Category) || 'general';
      const wordTier = (w.tier as WordTier) || (chunk.difficulty as WordTier) || 1;

      const newWord: CrosswordWord = {
        id: w.id,
        clue: w.clue,
        answer,
        category,
        author: chunk.continentName || 'Континент',
        startX: w.startX,
        startY: w.startY,
        direction: w.direction,
        solved: isSolved,
        solvedCount: isSolved ? 1 : 0,
        createdAt: Date.now(),
        isPersonal: false,
        tier: wordTier,
        level: undefined,
      };
      (newWord as any).isSolved = isSolved;
      (newWord as any).length = answer.length;

      const dx = w.direction === 'H' ? 1 : 0;
      const dy = w.direction === 'V' ? 1 : 0;

      for (let i = 0; i < answer.length; i++) {
        const cx = w.startX + i * dx;
        const cy = w.startY + i * dy;
        const key = this.cellKey(cx, cy);
        const existing = this.cells.get(key);

        if (existing) {
          if (!existing.wordIds.includes(w.id)) {
            existing.wordIds.push(w.id);
          }
          if (isSolved) {
            existing.solved = true;
          }
        } else {
          const newCell: GridCell = {
            x: cx,
            y: cy,
            char: answer[i],
            wordIds: [w.id],
            solved: isSolved,
          };
          this.cells.set(key, newCell);
          this.cellsList.push(newCell);
        }

        let charList = this.charIndex.get(answer[i]);
        if (!charList) {
          charList = [];
          this.charIndex.set(answer[i], charList);
        }
        charList.push({ x: cx, y: cy, wordId: w.id, direction: w.direction });
      }

      this.words.set(w.id, newWord);
      loadedWords.push(newWord);
    }

    this.recalculateBounds();
    return loadedWords;
  }

  /**
   * Finds the best valid candidate placement for an answer intersecting any word in levelWords.
   */
  private findPlacementInLevel(
    answer: string,
    levelWords: CrosswordWord[],
    originX: number,
    originY: number
  ): { x: number; y: number; dir: Direction; intersections: number; score: number } | null {
    type Candidate = { x: number; y: number; dir: Direction; intersections: number; score: number };
    const candidates: Candidate[] = [];
    const seen = new Set<string>();

    for (let i = 0; i < answer.length; i++) {
      const char = answer[i];
      for (const hostWord of levelWords) {
        const hdx = hostWord.direction === 'H' ? 1 : 0;
        const hdy = hostWord.direction === 'V' ? 1 : 0;

        for (let j = 0; j < hostWord.answer.length; j++) {
          if (hostWord.answer[j] === char) {
            const ix = hostWord.startX + j * hdx;
            const iy = hostWord.startY + j * hdy;

            const candDir: Direction = hostWord.direction === 'H' ? 'V' : 'H';
            const candX = candDir === 'H' ? ix - i : ix;
            const candY = candDir === 'H' ? iy : iy - i;

            const coordKey = `${candX},${candY},${candDir}`;
            if (seen.has(coordKey)) continue;
            seen.add(coordKey);

            const check = this.canPlaceWord(answer, candX, candY, candDir);
            if (check.valid && check.intersections >= 1) {
              // Ensure parallel adjacent word clearance (no parallel words touching on adjacent lines)
              let parallelConflict = false;
              for (const lw of levelWords) {
                if (lw.direction === candDir) {
                  if (candDir === 'H') {
                    if (Math.abs(lw.startY - candY) === 1) {
                      const overlap = Math.max(lw.startX, candX) <= Math.min(lw.startX + lw.answer.length - 1, candX + answer.length - 1);
                      if (overlap) {
                        parallelConflict = true;
                        break;
                      }
                    }
                  } else {
                    if (Math.abs(lw.startX - candX) === 1) {
                      const overlap = Math.max(lw.startY, candY) <= Math.min(lw.startY + lw.answer.length - 1, candY + answer.length - 1);
                      if (overlap) {
                        parallelConflict = true;
                        break;
                      }
                    }
                  }
                }
              }
              if (parallelConflict) continue;

              const candCenterX = candX + (candDir === 'H' ? answer.length / 2 : 0);
              const candCenterY = candY + (candDir === 'V' ? answer.length / 2 : 0);
              const dist = Math.hypot(candCenterX - originX, candCenterY - originY);
              const score = check.intersections * 100 - dist * 2;
              candidates.push({
                x: candX,
                y: candY,
                dir: candDir,
                intersections: check.intersections,
                score,
              });
            }
          }
        }
      }
    }

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.score - a.score);
    const topN = candidates.slice(0, Math.min(3, candidates.length));
    return topN[Math.floor(Math.random() * topN.length)];
  }

  /**
   * Computes center point and bounding box for a set of level words.
   */
  private computeLevelResult(level: number, levelWords: CrosswordWord[]): OrganicLevelResult {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const w of levelWords) {
      const dx = w.direction === 'H' ? 1 : 0;
      const dy = w.direction === 'V' ? 1 : 0;
      const endX = w.startX + (w.answer.length - 1) * dx;
      const endY = w.startY + (w.answer.length - 1) * dy;
      minX = Math.min(minX, w.startX, endX);
      maxX = Math.max(maxX, w.startX, endX);
      minY = Math.min(minY, w.startY, endY);
      maxY = Math.max(maxY, w.startY, endY);
    }

    if (levelWords.length === 0) {
      minX = maxX = minY = maxY = 0;
    }

    const center = {
      x: Math.round((minX + maxX) / 2),
      y: Math.round((minY + maxY) / 2),
    };

    return {
      level,
      words: levelWords,
      center,
      boundingBox: { minX, maxX, minY, maxY },
    };
  }

  /**
   * Generates an authentic organic crossword level combining short anchors (3-4 letters),
   * medium words (5-6 letters), and long words (7+ letters) with verified Russian intersections.
   */
  public generateOrganicLevel(
    recipe: LevelRecipe,
    originX: number,
    originY: number
  ): OrganicLevelResult {
    const maxLevelAttempts = 15;

    for (let attempt = 0; attempt < maxLevelAttempts; attempt++) {
      const levelWords: CrosswordWord[] = [];
      const usedAnswersInEngine = new Set<string>();
      for (const w of this.words.values()) {
        usedAnswersInEngine.add(w.answer);
      }

      // Gather candidate pools excluding words already on grid
      const allQuestions = this.questionPool;
      const anchorsPool: RawQuestion[] = [];
      const mediumPool: RawQuestion[] = [];
      const longPool: RawQuestion[] = [];

      for (const q of allQuestions) {
        const clean = CrosswordEngine.cleanWord(q.answer);
        if (usedAnswersInEngine.has(clean)) continue;
        if (clean.length >= 3 && clean.length <= 4) {
          anchorsPool.push(q);
        } else if (clean.length >= 5 && clean.length <= 6) {
          mediumPool.push(q);
        } else if (clean.length >= 7) {
          longPool.push(q);
        }
      }

      // Shuffle pools
      const shuffle = <T>(arr: T[]): T[] => {
        const c = [...arr];
        for (let i = c.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [c[i], c[j]] = [c[j], c[i]];
        }
        return c;
      };

      const shuffledAnchors = shuffle(anchorsPool);
      const shuffledMedium = shuffle(mediumPool);
      const shuffledLong = shuffle(longPool);

      let neededAnchors = recipe.anchorCount;
      let neededMedium = recipe.mediumCount;
      let neededLong = recipe.longCount;

      // 1. Pick and place seed word (horizontal, centered at origin)
      let seedQuestion: RawQuestion | undefined;

      if (neededLong > 0 && shuffledLong.length > 0) {
        seedQuestion = shuffledLong.pop();
        neededLong--;
      } else if (neededMedium > 0 && shuffledMedium.length > 0) {
        seedQuestion = shuffledMedium.pop();
        neededMedium--;
      } else if (shuffledAnchors.length > 0) {
        seedQuestion = shuffledAnchors.pop();
        neededAnchors--;
      }

      if (!seedQuestion) {
        const fallbackSeed = GENESIS_SEEDS[1];
        seedQuestion = {
          clue: fallbackSeed.clue,
          answer: fallbackSeed.answer,
          category: fallbackSeed.category,
          author: fallbackSeed.author,
          tier: 1,
        };
      }

      const seedAnswer = CrosswordEngine.cleanWord(seedQuestion.answer);
      const seedStartX = originX - Math.floor(seedAnswer.length / 2);
      const seedStartY = originY;

      const placedSeed = this.placeWord(
        seedQuestion.clue,
        seedQuestion.answer,
        seedQuestion.category,
        seedQuestion.author || 'Русская_Энциклопедия',
        false,
        { x: seedStartX, y: seedStartY, dir: 'H' },
        seedQuestion.tier ?? CrosswordEngine.inferTierFromLength(seedAnswer.length),
        recipe.level
      );

      if (!placedSeed) {
        continue;
      }

      levelWords.push(placedSeed);
      usedAnswersInEngine.add(seedAnswer);

      // Helper to try placing words from a pool
      const tryPlaceFromPool = (pool: RawQuestion[]): boolean => {
        for (let i = 0; i < pool.length; i++) {
          const cand = pool[i];
          const candAns = CrosswordEngine.cleanWord(cand.answer);
          if (usedAnswersInEngine.has(candAns)) continue;

          const placement = this.findPlacementInLevel(candAns, levelWords, originX, originY);
          if (placement) {
            const placed = this.placeWord(
              cand.clue,
              cand.answer,
              cand.category,
              cand.author || 'Русская_Энциклопедия',
              false,
              { x: placement.x, y: placement.y, dir: placement.dir },
              cand.tier ?? CrosswordEngine.inferTierFromLength(candAns.length),
              recipe.level
            );
            if (placed) {
              levelWords.push(placed);
              usedAnswersInEngine.add(candAns);
              pool.splice(i, 1);
              return true;
            }
          }
        }
        return false;
      };

      // 2. Weave short anchor words perpendicular to seed/existing words
      while (neededAnchors > 0) {
        const placed = tryPlaceFromPool(shuffledAnchors);
        if (!placed) break;
        neededAnchors--;
      }

      // 3. Weave remaining medium words
      while (neededMedium > 0) {
        const placed = tryPlaceFromPool(shuffledMedium);
        if (!placed) break;
        neededMedium--;
      }

      // 4. Weave remaining long words
      while (neededLong > 0) {
        const placed = tryPlaceFromPool(shuffledLong);
        if (!placed) break;
        neededLong--;
      }

      // 5. If some words couldn't place in first pass, try a catch-up pass
      if (neededAnchors > 0) {
        while (neededAnchors > 0) {
          if (!tryPlaceFromPool(shuffledAnchors)) break;
          neededAnchors--;
        }
      }
      if (neededMedium > 0) {
        while (neededMedium > 0) {
          if (!tryPlaceFromPool(shuffledMedium)) break;
          neededMedium--;
        }
      }
      if (neededLong > 0) {
        while (neededLong > 0) {
          if (!tryPlaceFromPool(shuffledLong)) break;
          neededLong--;
        }
      }

      // Verify that every word in levelWords has at least 1 intersection
      const allWordsHaveIntersections = levelWords.every(w => {
        let count = 0;
        const dx = w.direction === 'H' ? 1 : 0;
        const dy = w.direction === 'V' ? 1 : 0;
        for (let i = 0; i < w.answer.length; i++) {
          const cell = this.cells.get(this.cellKey(w.startX + i * dx, w.startY + i * dy));
          if (cell && cell.wordIds.length > 1) count++;
        }
        return count >= 1;
      });

      if (levelWords.length >= recipe.wordCount && allWordsHaveIntersections) {
        return this.computeLevelResult(recipe.level, levelWords);
      }

      // Rollback on incomplete attempt
      for (const w of levelWords) {
        this.removeWord(w.id);
      }
    }

    // Ultimate fallback if maximum exact attempts reached
    return this.generateRelaxedLevel(recipe, originX, originY);
  }

  /**
   * Relaxed fallback level generator ensuring at least minimum connected words.
   */
  private generateRelaxedLevel(
    recipe: LevelRecipe,
    originX: number,
    originY: number
  ): OrganicLevelResult {
    const levelWords: CrosswordWord[] = [];
    const usedAnswers = new Set<string>();
    for (const w of this.words.values()) {
      usedAnswers.add(w.answer);
    }

    const allQuestions = this.questionPool;
    
    // Seed word
    const seedCandidates = allQuestions.filter(q => {
      const a = CrosswordEngine.cleanWord(q.answer);
      return !usedAnswers.has(a) && (recipe.longCount > 0 ? a.length >= 7 : a.length >= 5);
    });

    const seedQ = seedCandidates.length > 0 ? seedCandidates[0] : allQuestions[0];
    const seedAns = CrosswordEngine.cleanWord(seedQ.answer);
    const seedX = originX - Math.floor(seedAns.length / 2);
    const seedY = originY;

    const seedWord = this.placeWord(
      seedQ.clue,
      seedQ.answer,
      seedQ.category,
      seedQ.author || 'Русская_Энциклопедия',
      false,
      { x: seedX, y: seedY, dir: 'H' },
      seedQ.tier ?? CrosswordEngine.inferTierFromLength(seedAns.length),
      recipe.level
    );

    if (seedWord) {
      levelWords.push(seedWord);
      usedAnswers.add(seedAns);
    }

    for (const q of allQuestions) {
      if (levelWords.length >= recipe.wordCount) break;
      const ans = CrosswordEngine.cleanWord(q.answer);
      if (usedAnswers.has(ans)) continue;

      const placement = this.findPlacementInLevel(ans, levelWords, originX, originY);
      if (placement) {
        const placed = this.placeWord(
          q.clue,
          q.answer,
          q.category,
          q.author || 'Русская_Энциклопедия',
          false,
          { x: placement.x, y: placement.y, dir: placement.dir },
          q.tier ?? CrosswordEngine.inferTierFromLength(ans.length),
          recipe.level
        );
        if (placed) {
          levelWords.push(placed);
          usedAnswers.add(ans);
        }
      }
    }

    return this.computeLevelResult(recipe.level, levelWords);
  }

  /**
   * Generates connected campaign levels along a cosmic path separated by >= 25 grid cells,
   * ensuring clusters never collide.
   */
  public buildOrganicCampaignGrid(levelCount: number = 10): OrganicLevelResult[] {
    this.clearGrid();
    const results: OrganicLevelResult[] = [];

    for (let l = 1; l <= levelCount; l++) {
      const recipe = getLevelRecipe(l);
      // Cosmic path formula: origins separated by >= 25 grid cells
      // Distance between (l-1)*28 and l*28 is 28 in X alone (>= 25)
      // Alternating Y creates a beautiful cosmic constellation flow
      const originX = (l - 1) * 28;
      const originY = (l % 2 === 0 ? 8 : -4);
      const res = this.generateOrganicLevel(recipe, originX, originY);
      results.push(res);
    }

    return results;
  }

  /**
   * Returns all words belonging to a specific campaign level.
   */
  public getLevelWords(level: number): CrosswordWord[] {
    return Array.from(this.words.values()).filter(w => w.level === level);
  }

  /**
   * Returns true if all words belonging to the specified level have been solved.
   */
  public isLevelCompleted(level: number): boolean {
    const levelWords = this.getLevelWords(level);
    if (levelWords.length === 0) return false;
    return levelWords.every(w => w.solved);
  }

  /**
   * Returns completion statistics for a campaign level.
   */
  public getLevelStats(level: number): { total: number; solved: number; completed: boolean; percent: number } {
    const levelWords = this.getLevelWords(level);
    const total = levelWords.length;
    const solved = levelWords.filter(w => w.solved).length;
    const completed = total > 0 && solved === total;
    const percent = total > 0 ? Math.round((solved / total) * 100) : 0;
    return { total, solved, completed, percent };
  }

  /**
   * Returns sorted list of distinct campaign level IDs present in the engine.
   */
  public getCampaignLevels(): number[] {
    const levels = new Set<number>();
    for (const w of this.words.values()) {
      if (w.level !== undefined) {
        levels.add(w.level);
      }
    }
    return Array.from(levels).sort((a, b) => a - b);
  }

  /**
   * Computes the deterministic world coordinates for a campaign level origin.
   * Spatially arrays level clusters with >= 40 cells spacing (> 25 requirement).
   */
  public static getLevelOrigin(level: number): { x: number; y: number } {
    const index = Math.max(0, level - 1);
    const x = index * 45;
    const y = (index % 2 === 0 ? 0 : 35) + Math.floor(index / 2) * 15;
    return { x, y };
  }

  /**
   * Solves a word locally and returns the revealed coordinate keys.
   */
  public solveWordLocally(wordId: string): { newlySolved: boolean; revealedCells: string[] } {
    const word = this.words.get(wordId);
    if (!word) return { newlySolved: false, revealedCells: [] };
    const wasSolved = word.solved;
    this.solveWord(wordId);
    const revealed: string[] = [];
    const dx = word.direction === 'H' ? 1 : 0;
    const dy = word.direction === 'V' ? 1 : 0;
    for (let i = 0; i < word.answer.length; i++) {
      const cx = word.startX + i * dx;
      const cy = word.startY + i * dy;
      revealed.push(`${cx},${cy}`);
    }
    return { newlySolved: !wasSolved, revealedCells: revealed };
  }
}
