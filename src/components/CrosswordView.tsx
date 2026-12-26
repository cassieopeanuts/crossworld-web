import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { CrosswordEngine } from '../engine/crosswordEngine';
import { CrosswordWord } from '../types';
import { InfiniteCanvas } from './InfiniteCanvas';
import { ClueBanner } from './ClueBanner';
import { CyrillicKeyboard } from './CyrillicKeyboard';
import { HintSheet } from './HintSheet';
import { EnergySheet } from './EnergySheet';
import { LevelUpToast } from './LevelUpToast';
import { hintService, HintType } from '../progression/hintService';
import { energyService, ENERGY_CONFIG } from '../progression/energyService';
import { progressionService } from '../progression/progressionService';
import { engagementService } from '../progression/engagementService';
import type { LevelUpEvent } from '../progression/types';
import { platform } from '../services/platform';
import { adManager } from '../services/adManager';
import { sounds } from '../utils/sound';
import { storageService } from '../services/storageService';
import { sectorManager } from '../planet/SectorManager';
import { themeManager } from '../themes/themeManager';
import { ArrowLeft, Volume2, VolumeX, Flame, Zap } from 'lucide-react';
import { LensIcon } from './LensIcon';
import { PageCompleteModal } from './PageCompleteModal';
import { getPageInfo, completedPageAfterSolve, buildPages } from '../progression/journey';
import { pickInitialWord, pickNextSmartWord } from '../engine/wordNavigator';
import { DesignVariant } from '../types/variant';
import type { BiomeDef } from '../world/biomes';
import { BiomeFxLayer, type BiomeFxHandle } from './BiomeFxLayer';
import { biomeAudio } from '../world/biomeAudio';

function darkenHex(hex: string, amt: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const f = (c: number) => Math.max(0, Math.round(c * (1 - amt)));
  return `rgb(${f((n >> 16) & 255)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}

function hexToRgba(hex: string, a: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export interface CrosswordViewProps {
  regionId: string;
  onBackToMap: () => void;
  audioMuted: boolean;
  onToggleAudio: () => void;
  onWordSolved: (regionId: string, wordId: string) => void;
  variant?: DesignVariant;
  /** 3D journey mode: skin the board, effects and sound after this biome */
  biome?: BiomeDef | null;
}

export const PHYSICAL_KEY_TO_CYRILLIC: Record<string, string> = {
  Backquote: 'Е',
  KeyQ: 'Й',
  KeyW: 'Ц',
  KeyE: 'У',
  KeyR: 'К',
  KeyT: 'Е',
  KeyY: 'Н',
  KeyU: 'Г',
  KeyI: 'Ш',
  KeyO: 'Щ',
  KeyP: 'З',
  BracketLeft: 'Х',
  BracketRight: 'Ъ',
  KeyA: 'Ф',
  KeyS: 'Ы',
  KeyD: 'В',
  KeyF: 'А',
  KeyG: 'П',
  KeyH: 'Р',
  KeyJ: 'О',
  KeyK: 'Л',
  KeyL: 'Д',
  Semicolon: 'Ж',
  Quote: 'Э',
  KeyZ: 'Я',
  KeyX: 'Ч',
  KeyC: 'С',
  KeyV: 'М',
  KeyB: 'И',
  KeyN: 'Т',
  KeyM: 'Ь',
  Comma: 'Б',
  Period: 'Ю',
};

export function resolveCyrillicChar(e: KeyboardEvent): string | null {
  if (/^[а-яА-ЯёЁ]$/.test(e.key)) {
    return e.key.toUpperCase().replace(/Ё/g, 'Е');
  }
  if (e.code && PHYSICAL_KEY_TO_CYRILLIC[e.code]) {
    return PHYSICAL_KEY_TO_CYRILLIC[e.code];
  }
  return null;
}

/**
 * Finds the next editable (unsolved / non-hint-locked) cell index in `word`.
 * 1. Searches for an unsolved AND empty cell in [startFrom .. len-1], then wraps [0 .. startFrom-1].
 * 2. If all unsolved cells already have user-typed draft letters, searches for the next unsolved cell
 *    in [startFrom .. len-1], then [0 .. startFrom-1].
 */
export function findNextEditableCellIndex(
  engine: CrosswordEngine,
  word: CrosswordWord,
  typedLetters: Record<string, string>,
  startFrom: number = 0
): number {
  const dx = word.direction === 'H' ? 1 : 0;
  const dy = word.direction === 'V' ? 1 : 0;
  const len = word.answer.length;
  if (len === 0) return 0;

  const clampedStart = Math.max(0, Math.min(len - 1, startFrom));

  // Pass 1: first unsolved AND empty cell
  for (let offset = 0; offset < len; offset++) {
    const idx = (clampedStart + offset) % len;
    const cx = word.startX + idx * dx;
    const cy = word.startY + idx * dy;
    const cell = engine.getCell(cx, cy);
    if (!cell?.solved && !typedLetters[`${cx},${cy}`]) {
      return idx;
    }
  }

  // Pass 2: first unsolved cell (even if it has a user-typed draft letter)
  for (let offset = 0; offset < len; offset++) {
    const idx = (clampedStart + offset) % len;
    const cx = word.startX + idx * dx;
    const cy = word.startY + idx * dy;
    const cell = engine.getCell(cx, cy);
    if (!cell?.solved) {
      return idx;
    }
  }

  return 0;
}

export interface EchoRunState {
  wordId: string;
  targetIndex: number;
  nextEchoIndex: number;
}

/**
 * Finds the start index `s` of the contiguous run of solved/revealed cells `[s .. targetCellIndex - 1]`
 * immediately preceding `targetCellIndex`. Returns -1 if `targetCellIndex <= 0` or the cell
 * at `targetCellIndex - 1` is not solved.
 */
export function getPrecedingSolvedRunStart(
  engine: CrosswordEngine,
  word: CrosswordWord,
  targetCellIndex: number
): number {
  if (targetCellIndex <= 0) return -1;
  const dx = word.direction === 'H' ? 1 : 0;
  const dy = word.direction === 'V' ? 1 : 0;

  let s = targetCellIndex;
  while (s > 0) {
    const prevCell = engine.getCell(word.startX + (s - 1) * dx, word.startY + (s - 1) * dy);
    if (prevCell?.solved) {
      s--;
    } else {
      break;
    }
  }
  return s < targetCellIndex ? s : -1;
}

/**
 * Resolves the conflict between players who type the full word from the 1st letter (including
 * already-revealed hint/crossing letters) and players who continue typing from the 1st empty letter.
 *
 * When the cursor is at an empty cell `targetCellIndex` immediately following a contiguous run
 * of solved/revealed cells `[runStart .. targetCellIndex - 1]`:
 * - If the user starts typing from `answer[runStart]` (and `answer[runStart] !== answer[targetCellIndex]`),
 *   absorbs each echoed character of the solved run in sequence `[runStart .. targetCellIndex - 1]`
 *   so the subsequent letter lands cleanly on `targetCellIndex`.
 * - If the user starts typing directly from `answer[targetCellIndex]`, returns `absorb: false`
 *   so `char` is written immediately into `targetCellIndex`.
 */
export function shouldAbsorbEchoedSolvedChar(
  engine: CrosswordEngine,
  word: CrosswordWord,
  targetCellIndex: number,
  char: string,
  currentCellHasDraft: boolean,
  prevState: EchoRunState | null
): { absorb: boolean; nextState: EchoRunState | null } {
  if (currentCellHasDraft) {
    return { absorb: false, nextState: null };
  }

  const runStart = getPrecedingSolvedRunStart(engine, word, targetCellIndex);
  if (runStart === -1) {
    return { absorb: false, nextState: null };
  }

  const nextEchoIndex =
    prevState && prevState.wordId === word.id && prevState.targetIndex === targetCellIndex
      ? prevState.nextEchoIndex
      : runStart;

  if (nextEchoIndex >= targetCellIndex) {
    return { absorb: false, nextState: null };
  }

  if (nextEchoIndex === runStart) {
    // Only initiate echo-absorption if char matches the start of the solved run AND differs from the target cell's answer
    if (char === word.answer[runStart] && char !== word.answer[targetCellIndex]) {
      return {
        absorb: true,
        nextState: {
          wordId: word.id,
          targetIndex: targetCellIndex,
          nextEchoIndex: runStart + 1,
        },
      };
    }
    return { absorb: false, nextState: null };
  }

  // Already in the middle of echoing a multi-letter solved run [runStart .. targetCellIndex - 1]
  if (char === word.answer[nextEchoIndex]) {
    return {
      absorb: true,
      nextState: {
        wordId: word.id,
        targetIndex: targetCellIndex,
        nextEchoIndex: nextEchoIndex + 1,
      },
    };
  }

  return { absorb: false, nextState: null };
}

export const CrosswordView: React.FC<CrosswordViewProps> = ({
  regionId,
  onBackToMap,
  audioMuted,
  onToggleAudio,
  onWordSolved,
  biome = null,
}) => {
  const engine = useMemo(() => new CrosswordEngine(), []);
  const biomeFxRef = useRef<BiomeFxHandle | null>(null);
  // Biome trays are light-toned; in dark UI keep the default dark tray so clue text stays readable.
  const [isDarkUi, setIsDarkUi] = useState(() => {
    if (typeof window === 'undefined') return false;
    return document.documentElement.classList.contains('dark') || !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  });
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const on = () => setIsDarkUi(document.documentElement.classList.contains('dark') || mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  const [activeWord, setActiveWord] = useState<CrosswordWord | null>(null);
  const [activeCellIndex, setActiveCellIndex] = useState<number>(0);
  const [typedLetters, setTypedLetters] = useState<Record<string, string>>({});
  const [regionName, setRegionName] = useState<string>('');
  const [wordsCount, setWordsCount] = useState<number>(0);
  const [solvedCount, setSolvedCount] = useState<number>(0);
  const [regionWordIds, setRegionWordIds] = useState<string[]>([]);
  const [solvedWordIds, setSolvedWordIds] = useState<Set<string>>(() => new Set());
  const [completedPageModal, setCompletedPageModal] = useState<{
    pageNumber: number;
    totalPages: number;
  } | null>(null);

  const pageInfo = useMemo(() => {
    if (regionWordIds.length === 0) return null;
    return getPageInfo(regionWordIds, solvedWordIds);
  }, [regionWordIds, solvedWordIds]);

  const regionPages = useMemo(() => buildPages(regionWordIds), [regionWordIds]);
  const wordPageIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    regionPages.forEach((pIds, pIdx) => {
      pIds.forEach((id) => map.set(id, pIdx));
    });
    return map;
  }, [regionPages]);

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() => {
    if (typeof window !== 'undefined') return window.innerWidth <= 768;
    return false;
  });

  // Hint Economy State
  // Track skipped/visited words and real Back history so Next/Prev never loop tightly
  const visitedWordIdsRef = useRef<Set<string>>(new Set());
  const navHistoryRef = useRef<CrosswordWord[]>([]);

  const [hintWallet, setHintWallet] = useState(() => hintService.getWallet());
  const [energySnap, setEnergySnap] = useState(() => energyService.getSnapshot());
  const [isEnergySheetOpen, setIsEnergySheetOpen] = useState(false);
  const [isHintSheetOpen, setIsHintSheetOpen] = useState(false);
  const [isAdLoading, setIsAdLoading] = useState(false);
  const [isIdleHintActive, setIsIdleHintActive] = useState(false);
  const [levelUpToast, setLevelUpToast] = useState<LevelUpEvent | null>(null);
  const [sessionCombo, setSessionCombo] = useState<number>(() => engagementService.getState().currentCombo);
  const [sessionToast, setSessionToast] = useState<string | null>(null);
  const [pageBonusClaimed, setPageBonusClaimed] = useState(false);
  const wordsWithHintsUsedRef = useRef<Set<string>>(new Set());
  const echoRunStateRef = useRef<EchoRunState | null>(null);
  const sessionToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const [selectedInk, setSelectedInk] = useState(() => progressionService.getSelectedInk());

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      pendingTimersRef.current.delete(id);
      fn();
    }, ms);
    pendingTimersRef.current.add(id);
    return id;
  }, []);

  useEffect(() => {
    return () => {
      if (sessionToastTimerRef.current) {
        clearTimeout(sessionToastTimerRef.current);
        sessionToastTimerRef.current = null;
      }
      pendingTimersRef.current.forEach((id) => clearTimeout(id));
      pendingTimersRef.current.clear();
    };
  }, [regionId]);

  // Subscribe to hint wallet changes
  useEffect(() => {
    const unsub = hintService.subscribe((e) => {
      setHintWallet(e.wallet);
    });
    return unsub;
  }, []);

  // Subscribe to progression & level up
  useEffect(() => {
    const unsubProg = progressionService.subscribe(() => {
      setSelectedInk(progressionService.getSelectedInk());
    });
    const unsubLevel = progressionService.onLevelUp((evt) => {
      setLevelUpToast(evt);
    });
    return () => {
      unsubProg();
      unsubLevel();
    };
  }, []);

  // Idle timer: gentle pulse on hint button if stuck on the same unsolved word for 35s
  useEffect(() => {
    setIsIdleHintActive(false);
    if (!activeWord || activeWord.solved) return;

    const timer = setTimeout(() => {
      setIsIdleHintActive(true);
    }, 35000);

    return () => clearTimeout(timer);
  }, [activeWord?.id, activeWord?.solved]);

  const showQuickToast = useCallback((msg: string) => {
    setSessionToast(msg);
    if (sessionToastTimerRef.current) clearTimeout(sessionToastTimerRef.current);
    sessionToastTimerRef.current = setTimeout(() => setSessionToast(null), 2600);
  }, []);

  const activeTheme = useMemo(() => {
    const base = themeManager.getActiveTheme();
    const skin = biome?.skin;
    return {
      ...base,
      ...(skin ? { fixedPalette: true } : {}),
      canvas: {
        ...base.canvas,
        ...(skin
          ? {
              background: skin.background,
              cellUnsolvedBg: skin.cellUnsolvedBg,
              cellUnsolvedBorder: skin.cellUnsolvedBorder,
              cellSolvedBg: skin.cellSolvedBg,
              cellSolvedActiveBg: skin.cellSolvedBg,
              cellSolvedBorder: skin.cellSolvedBorder,
              cellSolvedActiveBorder: skin.cellSolvedBorder,
              cellLetterColor: skin.cellLetterColor,
              cellIntersectionGlow: skin.cellIntersectionGlow,
              celebrationSparkColors: skin.fxColors,
              tileBevel: darkenHex(skin.cellUnsolvedBorder, 0.45),
              tileBevelSolved: darkenHex(skin.cellSolvedBorder, 0.4),
              tileGlaze: hexToRgba(skin.cellSolvedBg, 0.35),
              biomeOrnament: biome!.id,
            }
          : {}),
        cellUnsolvedActiveBg: selectedInk.activeCellBg,
        cellUnsolvedActiveBorder: selectedInk.activeBorder,
        activeWordHalo: selectedInk.activeColor,
        activeWordBeamStroke: selectedInk.activeColor,
        cursorTrailColor: selectedInk.activeColor,
      },
    };
  }, [selectedInk, biome]);

  // Biome soundtrack + voices while solving (3D journey mode)
  useEffect(() => {
    if (!biome) return;
    biomeAudio.installCrosswordVoices(biome);
    biomeAudio.setMode('crossword');
    if (!audioMuted) biomeAudio.start(biome, 'crossword');
    return () => {
      biomeAudio.uninstallCrosswordVoices();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [biome]);

  // Adaptive music: more layers as the current page fills up
  useEffect(() => {
    if (!biome || !pageInfo) return;
    biomeAudio.setIntensity(0.3 + 0.7 * (pageInfo.solvedInPage / Math.max(1, pageInfo.pageSize)));
  }, [biome, pageInfo]);
  const cameraRef = useRef<any>({
    flyTo: () => {},
    flyToWordVisible: () => {},
    getCamera: () => ({ x: 0, y: 0, zoom: 0.85 }),
    setCamera: () => {},
    requestRender: () => {},
    triggerFireworks: () => {},
  });

  // Dynamic insets measured by ResizeObserver on top and bottom bars
  const insetsRef = useRef<{ top: number; bottom: number }>({ top: 72, bottom: 280 });
  const topBarRef = useRef<HTMLDivElement | null>(null);
  const bottomPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const updateInsets = () => {
      const topH = (topBarRef.current?.offsetHeight || 72) + 14;
      const bottomH = bottomPanelRef.current?.offsetHeight || (isMobileViewport ? 280 : 90);
      insetsRef.current = { top: topH, bottom: bottomH };
    };

    updateInsets();
    const ro = new ResizeObserver(updateInsets);
    if (topBarRef.current) ro.observe(topBarRef.current);
    if (bottomPanelRef.current) ro.observe(bottomPanelRef.current);

    return () => ro.disconnect();
  }, [isMobileViewport]);

  // Track viewport width for responsive mobile keyboard display
  useEffect(() => {
    const handleResize = () => {
      setIsMobileViewport(window.innerWidth <= 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Load region crossword chunk
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const chunk = await sectorManager.loadRegionCrossword(regionId);
        if (cancelled) return;
        const solvedIds = storageService.getSolvedWords(regionId);
        engine.loadRegionChunk(chunk, solvedIds);
        setRegionName(chunk.regionName);
        setWordsCount(chunk.wordsCount || chunk.words.length);
        setSolvedCount(solvedIds.length);
        const words = engine.getAllWords();
        const orderedIds = words.map((w) => w.id);
        setRegionWordIds(orderedIds);
        setSolvedWordIds(new Set(solvedIds));
        visitedWordIdsRef.current = new Set();
        navHistoryRef.current = [];
        if (words.length > 0) {
          const solvedSet = new Set(solvedIds);
          const pages = buildPages(orderedIds);
          const unlockedIds = new Set<string>();
          pages.forEach((pIds, pIdx) => {
            const hasSolved = pIds.some((id) => solvedSet.has(id));
            if (energyService.isPageUnlocked(regionId, pIdx, hasSolved)) {
              pIds.forEach((id) => unlockedIds.add(id));
            }
          });
          const initialWord = pickInitialWord(engine, unlockedIds) || words.find((w) => !w.solved) || words[0];
          visitedWordIdsRef.current.add(initialWord.id);
          echoRunStateRef.current = null;
          setActiveWord(initialWord);
          setActiveCellIndex(findNextEditableCellIndex(engine, initialWord, {}, 0));
          scheduleTimeout(() => {
            cameraRef.current.flyToWordVisible?.(initialWord, 1.05, 450);
          }, 80);
        }
      } catch (err) {
        console.error('[CrosswordView] Load failed:', err);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [regionId, engine]);

  useEffect(() => {
    const unsub = energyService.subscribe(setEnergySnap);
    return unsub;
  }, []);

  useEffect(() => {
    if (!isEnergySheetOpen) return;
    setEnergySnap(energyService.getSnapshot());
    const id = window.setInterval(() => {
      setEnergySnap(energyService.getSnapshot());
    }, 1000);
    return () => window.clearInterval(id);
  }, [isEnergySheetOpen]);

  // Handle word selection and auto-center camera (soft-gates new pages >= 1 with 1 energy)
  const handleSelectWord = useCallback(
    (word: CrosswordWord, cellIndex?: number) => {
      if (!word.solved && regionWordIds.length > 0) {
        const targetPageIdx = wordPageIndexMap.get(word.id) ?? -1;
        if (targetPageIdx >= 1) {
          const pageIds = regionPages[targetPageIdx] || [];
          const hasSolvedInPage = pageIds.some((id) => solvedWordIds.has(id));
          const { unlocked, spent, snapshot } = energyService.tryUnlockPage(
            regionId,
            targetPageIdx,
            hasSolvedInPage
          );
          setEnergySnap(snapshot);
          if (!unlocked) {
            setIsEnergySheetOpen(true);
            return;
          }
          if (spent) {
            showQuickToast(`⚡ Стр. ${targetPageIdx + 1} открыта (−${ENERGY_CONFIG.PAGE_COST} энергия)`);
          }
        }
      }

      if (activeWord && activeWord.id !== word.id) {
        navHistoryRef.current.push(activeWord);
        if (navHistoryRef.current.length > 80) navHistoryRef.current.shift();
      }
      visitedWordIdsRef.current.add(word.id);
      echoRunStateRef.current = null;
      setActiveWord(word);
      const dx = word.direction === 'H' ? 1 : 0;
      const dy = word.direction === 'V' ? 1 : 0;
      if (cellIndex !== undefined && cellIndex >= 0 && cellIndex < word.answer.length) {
        const tappedCell = engine.getCell(word.startX + cellIndex * dx, word.startY + cellIndex * dy);
        if (!tappedCell?.solved) {
          setActiveCellIndex(cellIndex);
        } else {
          setActiveCellIndex(findNextEditableCellIndex(engine, word, typedLetters, cellIndex));
        }
      } else {
        setActiveCellIndex(findNextEditableCellIndex(engine, word, typedLetters, 0));
      }
      cameraRef.current.flyToWordVisible?.(word);
    },
    [engine, typedLetters, activeWord, regionId, regionWordIds, regionPages, wordPageIndexMap, solvedWordIds, showQuickToast]
  );

  // Solve validation handler
  const checkWordSolved = useCallback(
    (word: CrosswordWord, currentLetters: Record<string, string>) => {
      const dx = word.direction === 'H' ? 1 : 0;
      const dy = word.direction === 'V' ? 1 : 0;
      let fullWord = '';

      for (let i = 0; i < word.answer.length; i++) {
        const cx = word.startX + i * dx;
        const cy = word.startY + i * dy;
        const key = `${cx},${cy}`;
        const cell = engine.getCell(cx, cy);
        const letter = cell && cell.solved ? cell.char : currentLetters[key] || '';
        fullWord += letter;
      }

      if (fullWord === word.answer) {
        engine.solveWord(word.id);
        sounds.playWordSolved();
        biomeFxRef.current?.burst();
        try {
          platform.hapticFeedback?.('success');
        } catch {}
        storageService.setWordSolved(regionId, word.id);
        setSolvedCount((c) => c + 1);

        const nextSolved = new Set(solvedWordIds);
        nextSolved.add(word.id);
        setSolvedWordIds(nextSolved);

        const completedPageIdx = completedPageAfterSolve(regionWordIds, nextSolved, word.id);
        if (completedPageIdx >= 0) {
          progressionService.recordPageComplete();
          setPageBonusClaimed(false);
          scheduleTimeout(() => {
            setCompletedPageModal({
              pageNumber: completedPageIdx + 1,
              totalPages: regionPages.length,
            });
          }, 550);
        }

        onWordSolved(regionId, word.id);

        // Record XP, progression, flow combo & daily quests
        const isClean = !wordsWithHintsUsedRef.current.has(word.id);
        progressionService.recordWordSolve(word.answer.length, isClean);
        hintService.onWordSolved();
        const engRes = engagementService.onWordSolved(word.answer.length, isClean);
        setSessionCombo(engRes.combo);
        if (engRes.combo >= 2) {
          sounds.playComboSolve(engRes.combo);
        }
        if (engRes.sparkLenses > 0) {
          showQuickToast(`✨ Серия ×${engRes.combo}! +1 лупа и +${engRes.bonusXP} XP`);
        } else if (engRes.newlyCompletedQuests.length > 0) {
          showQuickToast(`📜 Задание «${engRes.newlyCompletedQuests[0].title}» готово!`);
        } else if (engRes.comboLabel) {
          showQuickToast(`🔥 ${engRes.comboLabel} (+${engRes.bonusXP} XP)`);
        }

        try {
          cameraRef.current.triggerFireworks?.(word.startX, word.startY);
          cameraRef.current.requestRender?.();
        } catch {}

        // Auto-advance to next unsolved word
        const unlockedIds = new Set<string>();
        regionPages.forEach((pIds, pIdx) => {
          const hasSolved = pIds.some((id) => nextSolved.has(id));
          if (energyService.isPageUnlocked(regionId, pIdx, hasSolved)) {
            pIds.forEach((id) => unlockedIds.add(id));
          }
        });
        visitedWordIdsRef.current.add(word.id);
        const nextPick = pickNextSmartWord(engine, word, {
          visitedIds: visitedWordIdsRef.current,
          preferredIds: unlockedIds,
          onlyUnsolved: true,
        });
        const nextUnsolved = nextPick.word;
        if (nextPick.didResetVisited && nextUnsolved) {
          visitedWordIdsRef.current = new Set([word.id]);
        }
        if (nextUnsolved) {
          visitedWordIdsRef.current.add(nextUnsolved.id);
          scheduleTimeout(() => {
            echoRunStateRef.current = null;
            setActiveWord(nextUnsolved);
            setActiveCellIndex(findNextEditableCellIndex(engine, nextUnsolved, currentLetters, 0));
            cameraRef.current.flyToWordVisible?.(nextUnsolved, 1.05, 450);
          }, 450);
        } else {
          // Region complete: all words solved!
          try {
            hintService.onRegionCompleted();
          } catch {}
          scheduleTimeout(() => {
            const soundObj = sounds as any;
            if (typeof soundObj.playRegionComplete === 'function') {
              soundObj.playRegionComplete();
            } else if (typeof sounds.playVictoryFanfare === 'function') {
              sounds.playVictoryFanfare();
            }
          }, 400);
        }
      }
    },
    [engine, regionId, onWordSolved, regionWordIds, regionPages, solvedWordIds, scheduleTimeout, showQuickToast]
  );

  // Input char handler
  const handleInputChar = useCallback(
    (rawChar: string) => {
      if (!activeWord || activeWord.solved) return;
      const char = rawChar.toUpperCase().replace(/Ё/g, 'Е');
      if (!/^[А-Я]$/.test(char)) return;

      const dx = activeWord.direction === 'H' ? 1 : 0;
      const dy = activeWord.direction === 'V' ? 1 : 0;
      const len = activeWord.answer.length;

      // If cursor is currently sitting on a solved / hint-revealed cell, jump to the first editable cell before writing
      let targetCellIndex = activeCellIndex;
      const curCx = activeWord.startX + targetCellIndex * dx;
      const curCy = activeWord.startY + targetCellIndex * dy;
      if (engine.getCell(curCx, curCy)?.solved) {
        targetCellIndex = findNextEditableCellIndex(engine, activeWord, typedLetters, targetCellIndex);
      }

      const cx = activeWord.startX + targetCellIndex * dx;
      const cy = activeWord.startY + targetCellIndex * dy;
      const key = `${cx},${cy}`;

      // Smart Echo-Absorption: if the user types the already-revealed preceding letter(s) out of habit
      // (e.g. typing "ВОЛГА" from 'В' when 'В' is already revealed at index 0), absorb the echoed
      // letter so the following 'О' lands on index 1 without shifting or overwriting!
      const echoDecision = shouldAbsorbEchoedSolvedChar(
        engine,
        activeWord,
        targetCellIndex,
        char,
        Boolean(typedLetters[key]),
        echoRunStateRef.current
      );
      echoRunStateRef.current = echoDecision.nextState;
      if (echoDecision.absorb) {
        setActiveCellIndex(targetCellIndex);
        sounds.playKeyType();
        try {
          platform.hapticFeedback?.('light');
        } catch {}
        return;
      }

      const cell = engine.getCell(cx, cy);
      const nextTyped = { ...typedLetters };

      if (!cell?.solved) {
        nextTyped[key] = char;
        setTypedLetters(nextTyped);
        sounds.playKeyType();
        try {
          platform.hapticFeedback?.('light');
        } catch {}
      }

      // Advance cursor to next unsolved & empty cell (or next unsolved cell if all have draft letters)
      let nextIndex = -1;
      for (let i = targetCellIndex + 1; i < len; i++) {
        const checkX = activeWord.startX + i * dx;
        const checkY = activeWord.startY + i * dy;
        const c = engine.getCell(checkX, checkY);
        if (!c?.solved && !nextTyped[`${checkX},${checkY}`]) {
          nextIndex = i;
          break;
        }
      }
      if (nextIndex === -1) {
        for (let i = 0; i < targetCellIndex; i++) {
          const checkX = activeWord.startX + i * dx;
          const checkY = activeWord.startY + i * dy;
          const c = engine.getCell(checkX, checkY);
          if (!c?.solved && !nextTyped[`${checkX},${checkY}`]) {
            nextIndex = i;
            break;
          }
        }
      }
      if (nextIndex === -1) {
        // All unsolved cells have draft letters: advance to next unsolved cell after targetCellIndex, or stay on targetCellIndex
        for (let i = targetCellIndex + 1; i < len; i++) {
          const checkX = activeWord.startX + i * dx;
          const checkY = activeWord.startY + i * dy;
          if (!engine.getCell(checkX, checkY)?.solved) {
            nextIndex = i;
            break;
          }
        }
        if (nextIndex === -1) {
          nextIndex = targetCellIndex;
        }
      }
      setActiveCellIndex(nextIndex);

      checkWordSolved(activeWord, nextTyped);
    },
    [activeWord, activeCellIndex, engine, typedLetters, checkWordSolved]
  );

  // Backspace handler
  const handleBackspace = useCallback(() => {
    if (!activeWord || activeWord.solved) return;
    echoRunStateRef.current = null;
    const dx = activeWord.direction === 'H' ? 1 : 0;
    const dy = activeWord.direction === 'V' ? 1 : 0;
    const cx = activeWord.startX + activeCellIndex * dx;
    const cy = activeWord.startY + activeCellIndex * dy;
    const key = `${cx},${cy}`;

    const cell = engine.getCell(cx, cy);
    if (!cell?.solved && typedLetters[key]) {
      const nextTyped = { ...typedLetters };
      delete nextTyped[key];
      setTypedLetters(nextTyped);
      sounds.playKeyType();
    } else if (activeCellIndex > 0) {
      let prevIndex = activeCellIndex - 1;
      while (prevIndex >= 0) {
        const prevX = activeWord.startX + prevIndex * dx;
        const prevY = activeWord.startY + prevIndex * dy;
        const c = engine.getCell(prevX, prevY);
        if (!c?.solved) break;
        prevIndex--;
      }
      if (prevIndex >= 0) {
        setActiveCellIndex(prevIndex);
        const prevX = activeWord.startX + prevIndex * dx;
        const prevY = activeWord.startY + prevIndex * dy;
        const prevKey = `${prevX},${prevY}`;
        const nextTyped = { ...typedLetters };
        delete nextTyped[prevKey];
        setTypedLetters(nextTyped);
        sounds.playKeyType();
      }
    }
  }, [activeWord, activeCellIndex, engine, typedLetters]);

  // Toggle active word orientation
  const handleToggleOrientation = useCallback(() => {
    if (!activeWord) return;
    const dx = activeWord.direction === 'H' ? 1 : 0;
    const dy = activeWord.direction === 'V' ? 1 : 0;
    const currentX = activeWord.startX + activeCellIndex * dx;
    const currentY = activeWord.startY + activeCellIndex * dy;

    const cell = engine.getCell(currentX, currentY);
    if (cell && cell.wordIds.length > 1) {
      const otherWordId = cell.wordIds.find((id) => id !== activeWord.id);
      if (otherWordId) {
        const otherWord = engine.getWord(otherWordId);
        if (otherWord) {
          const newCellIdx =
            otherWord.direction === 'H'
              ? currentX - otherWord.startX
              : currentY - otherWord.startY;
          setActiveWord(otherWord);
          const targetCell = engine.getCell(currentX, currentY);
          if (!targetCell?.solved) {
            setActiveCellIndex(Math.max(0, newCellIdx));
          } else {
            setActiveCellIndex(findNextEditableCellIndex(engine, otherWord, typedLetters, Math.max(0, newCellIdx)));
          }
          cameraRef.current.flyToWordVisible?.(otherWord);
        }
      }
    }
  }, [activeWord, activeCellIndex, engine, typedLetters]);

  // Desktop physical keyboard listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        handleToggleOrientation();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (activeWord) {
          if (activeWord.direction === 'H') {
            setActiveCellIndex((idx) => Math.min(activeWord.answer.length - 1, idx + 1));
          } else {
            handleToggleOrientation();
          }
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (activeWord) {
          if (activeWord.direction === 'H') {
            setActiveCellIndex((idx) => Math.max(0, idx - 1));
          } else {
            handleToggleOrientation();
          }
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (activeWord) {
          if (activeWord.direction === 'V') {
            setActiveCellIndex((idx) => Math.min(activeWord.answer.length - 1, idx + 1));
          } else {
            handleToggleOrientation();
          }
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (activeWord) {
          if (activeWord.direction === 'V') {
            setActiveCellIndex((idx) => Math.max(0, idx - 1));
          } else {
            handleToggleOrientation();
          }
        }
      } else {
        const resolved = resolveCyrillicChar(e);
        if (resolved) {
          e.preventDefault();
          handleInputChar(resolved);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeWord, handleBackspace, handleInputChar, handleToggleOrientation]);

  // Use hint handler (called from HintSheet)
  const handleUseHint = useCallback(
    (type: HintType) => {
      if (!activeWord || activeWord.solved) return;
      echoRunStateRef.current = null;
      const dx = activeWord.direction === 'H' ? 1 : 0;
      const dy = activeWord.direction === 'V' ? 1 : 0;
      const len = activeWord.answer.length;

      if (type === 'check') {
        // Free: clear erroneous user-typed letters
        let removedCount = 0;
        const nextTyped = { ...typedLetters };
        for (let i = 0; i < len; i++) {
          const cx = activeWord.startX + i * dx;
          const cy = activeWord.startY + i * dy;
          const key = `${cx},${cy}`;
          const cell = engine.getCell(cx, cy);
          if (!cell?.solved && nextTyped[key] && nextTyped[key] !== activeWord.answer[i]) {
            delete nextTyped[key];
            removedCount++;
          }
        }
        if (removedCount > 0) {
          wordsWithHintsUsedRef.current.add(activeWord.id);
          setTypedLetters(nextTyped);
          setActiveCellIndex(findNextEditableCellIndex(engine, activeWord, nextTyped, activeCellIndex));
          sounds.playKeyType();
          try {
            platform.hapticFeedback?.('medium');
          } catch {}
        }
        setIsHintSheetOpen(false);
        return;
      }

      if (type === 'letter') {
        // Find unrevealed indices (checking cursor position first if eligible)
        const unrevealedIndices: number[] = [];
        for (let i = 0; i < len; i++) {
          const cx = activeWord.startX + i * dx;
          const cy = activeWord.startY + i * dy;
          const cell = engine.getCell(cx, cy);
          const key = `${cx},${cy}`;
          if (!cell?.solved && typedLetters[key] !== activeWord.answer[i]) {
            unrevealedIndices.push(i);
          }
        }

        if (unrevealedIndices.length === 0) {
          setIsHintSheetOpen(false);
          return;
        }

        if (!hintService.trySpend('letter')) {
          // Cannot afford, sheet remains open to offer ad
          return;
        }

        wordsWithHintsUsedRef.current.add(activeWord.id);

        // Prefer active cursor cell if eligible, else first eligible
        const pickIdx = unrevealedIndices.includes(activeCellIndex)
          ? activeCellIndex
          : unrevealedIndices[0];

        const pickX = activeWord.startX + pickIdx * dx;
        const pickY = activeWord.startY + pickIdx * dy;
        const key = `${pickX},${pickY}`;
        const revealedChar = activeWord.answer[pickIdx];

        // Lock the revealed cell in the engine so subsequent typing/backspace cannot overwrite it
        const targetCell = engine.getCell(pickX, pickY);
        if (targetCell) {
          targetCell.solved = true;
          targetCell.char = revealedChar;
        }

        const nextTyped = { ...typedLetters, [key]: revealedChar };
        setTypedLetters(nextTyped);

        // Advance cursor to the next editable (unsolved & empty) cell after pickIdx
        const nextCursorIdx = findNextEditableCellIndex(
          engine,
          activeWord,
          nextTyped,
          (pickIdx + 1) % len
        );
        setActiveCellIndex(nextCursorIdx);

        sounds.playLetterCorrect();
        try {
          platform.hapticFeedback?.('medium');
          cameraRef.current.requestRender?.();
        } catch {}
        checkWordSolved(activeWord, nextTyped);
        setIsHintSheetOpen(false);
        return;
      }

      if (type === 'word') {
        if (!hintService.trySpend('word')) {
          return;
        }

        wordsWithHintsUsedRef.current.add(activeWord.id);

        const nextTyped = { ...typedLetters };
        for (let i = 0; i < len; i++) {
          const cx = activeWord.startX + i * dx;
          const cy = activeWord.startY + i * dy;
          nextTyped[`${cx},${cy}`] = activeWord.answer[i];
        }
        setTypedLetters(nextTyped);
        sounds.playWordSolved();
        try {
          platform.hapticFeedback?.('success');
        } catch {}
        checkWordSolved(activeWord, nextTyped);
        setIsHintSheetOpen(false);
        return;
      }
    },
    [activeWord, activeCellIndex, engine, typedLetters, checkWordSolved]
  );

  // Rewarded Ad Watch Handler (Hint Refill)
  const handleWatchAd = useCallback(async () => {
    setIsAdLoading(true);
    try {
      const outcome = await hintService.watchAdForHints(async () => {
        const res = await adManager.showRewarded('hint_refill');
        if (res.error) throw new Error('ad_sdk_error');
        return res.rewarded;
      });
      if (outcome.status === 'rewarded' || outcome.status === 'pity') {
        sounds.playWordSolved();
        try {
          platform.hapticFeedback?.('success');
        } catch {}
      }
    } catch (err) {
      console.warn('[CrosswordView] Ad watch failed:', err);
    } finally {
      setIsAdLoading(false);
    }
  }, []);

  // Rewarded Ad Watch Handler (Energy Refill +3)
  const handleWatchEnergyAd = useCallback(async () => {
    setIsAdLoading(true);
    try {
      const res = await adManager.showRewarded('energy_refill');
      if (res.rewarded) {
        const nextSnap = energyService.grantAdRefill(ENERGY_CONFIG.AD_REFILL);
        setEnergySnap(nextSnap);
        sounds.playWordSolved();
        try {
          platform.hapticFeedback?.('success');
        } catch {}
        showQuickToast(`⚡ +${ENERGY_CONFIG.AD_REFILL} энергии восстановлено`);
        setIsEnergySheetOpen(false);
      }
    } finally {
      setIsAdLoading(false);
    }
  }, [showQuickToast]);

  // One-tap Rewarded Ad -> Reveal letter immediately (+1 lens left in wallet)
  const handleWatchAdAndRevealLetter = useCallback(async () => {
    setIsAdLoading(true);
    try {
      const outcome = await hintService.watchAdForHints(async () => {
        const res = await adManager.showRewarded('instant_letter');
        if (res.error) throw new Error('ad_sdk_error');
        return res.rewarded;
      });
      if (outcome.status === 'rewarded' || outcome.status === 'pity') {
        handleUseHint('letter');
      }
    } catch (err) {
      console.warn('[CrosswordView] Instant letter ad failed:', err);
    } finally {
      setIsAdLoading(false);
    }
  }, [handleUseHint]);

  // Optional Video Bonus on Page Completion (Rewarded Video Only — zero interstitials)
  const handleWatchPageBonusAd = useCallback(async () => {
    if (pageBonusClaimed) return;
    setIsAdLoading(true);
    try {
      const { rewarded } = await adManager.showRewarded('page_bonus_3x');
      if (rewarded) {
        hintService.grantBonus(2, 'ad_bonus');
        progressionService.grantBonusXP(120);
        setPageBonusClaimed(true);
        sounds.playVictoryFanfare();
        try {
          platform.hapticFeedback?.('success');
        } catch {}
      }
    } finally {
      setIsAdLoading(false);
    }
  }, [pageBonusClaimed]);

  const handleClosePageModal = useCallback(() => {
    setCompletedPageModal(null);
  }, []);

  // Primary hint button tap handler
  const handleHintButtonClick = useCallback(() => {
    if (!activeWord || activeWord.solved) return;
    setIsHintSheetOpen(true);
  }, [activeWord]);

  // Build set of words inside currently unlocked pages so Next glides smoothly without hitting locks
  const getUnlockedWordIds = useCallback((): Set<string> => {
    const unlockedIds = new Set<string>();
    regionPages.forEach((pIds, pIdx) => {
      const hasSolved = pIds.some((id) => solvedWordIds.has(id));
      if (energyService.isPageUnlocked(regionId, pIdx, hasSolved)) {
        pIds.forEach((id) => unlockedIds.add(id));
      }
    });
    return unlockedIds;
  }, [regionId, regionPages, solvedWordIds]);

  // Prev Word: true Back through navigation history (no jarring raw-index wrap)
  const handlePrevWord = useCallback(() => {
    while (navHistoryRef.current.length > 0) {
      const prev = navHistoryRef.current.pop()!;
      if (activeWord && prev.id === activeWord.id) continue;
      echoRunStateRef.current = null;
      setActiveWord(prev);
      setActiveCellIndex(findNextEditableCellIndex(engine, prev, typedLetters, 0));
      cameraRef.current.flyToWordVisible?.(prev);
      return;
    }

    // History empty: fall back to a smart neighbor without repeating current word
    const nextPick = pickNextSmartWord(engine, activeWord, {
      visitedIds: visitedWordIdsRef.current,
      preferredIds: getUnlockedWordIds(),
      onlyUnsolved: true,
    });
    if (nextPick.word) {
      handleSelectWord(nextPick.word);
    }
  }, [engine, activeWord, typedLetters, getUnlockedWordIds, handleSelectWord]);

  // Next Word: smart proximity + intersection walk with anti-loop visited tracking
  const handleNextWord = useCallback(() => {
    if (!activeWord) return;
    visitedWordIdsRef.current.add(activeWord.id);
    const unlockedIds = getUnlockedWordIds();
    const pick = pickNextSmartWord(engine, activeWord, {
      visitedIds: visitedWordIdsRef.current,
      preferredIds: unlockedIds,
      onlyUnsolved: true,
    });
    if (pick.didResetVisited) {
      visitedWordIdsRef.current = new Set([activeWord.id]);
    }
    if (pick.word) {
      handleSelectWord(pick.word);
    }
  }, [engine, activeWord, getUnlockedWordIds, handleSelectWord]);

  const pct = wordsCount > 0 ? Math.min(100, Math.round((solvedCount / wordsCount) * 100)) : 0;

  return (
    <div
      data-testid="crossword-view"
      className="relative w-full h-[100dvh] max-h-[100dvh] overflow-hidden bg-[#E2D3B8] dark:bg-[#16120E] font-sans select-none touch-none"
      style={biome ? { backgroundColor: biome.skin.background } : undefined}
    >
      {/* ===================================================================== */}
      {/* Top Header Bar with Warm Desk Shadow Backdrop                         */}
      {/* ===================================================================== */}
      <div
        ref={topBarRef}
        className="absolute top-0 inset-x-0 z-30 pointer-events-none pb-6 bg-gradient-to-b from-[#24160C]/28 via-[#24160C]/08 dark:from-[#0C0906]/75 dark:via-[#0C0906]/25 to-transparent"
        style={{ paddingTop: 'calc(0.95rem + env(safe-area-inset-top, 0px))' }}
      >
        <div className="flex items-center justify-between px-4 max-w-4xl mx-auto w-full pointer-events-auto">
          {/* Back to Map Button */}
          <button
            type="button"
            data-testid="back-button"
            data-ui-control="crossword-control"
            onClick={onBackToMap}
            aria-label="Назад к карте"
            className="cw-spring-btn cw-journal-card relative flex items-center gap-1.5 px-3.5 h-11 rounded-full text-[#1E140C] dark:text-[#F2E9DC] text-xs font-serif font-bold cursor-pointer min-w-[44px]"
          >
            <span data-testid="back-to-map-button" className="absolute inset-0 pointer-events-none" />
            <ArrowLeft className="w-4 h-4 text-[#B84020] dark:text-[#E2A053]" />
            <span>Карта</span>
          </button>

          {/* Center Progress Pill (tap to inspect/refill energy; stays non-button for minimal chrome test) */}
          <div
            onClick={() => setIsEnergySheetOpen(true)}
            title="Открыть энергию экспедиции"
            className="cw-journal-card flex flex-col items-center justify-center px-3 sm:px-4 py-1.5 rounded-full text-[#1E140C] dark:text-[#F2E9DC] min-w-[136px] max-w-[48vw] sm:max-w-[260px] cursor-pointer"
          >
            {regionName && (
              <span className="font-serif font-bold text-[11.5px] sm:text-[12.5px] leading-tight truncate max-w-full tracking-tight">
                {regionName.replace(/\s+Колыбели$/i, '')}
              </span>
            )}
            <div className="flex items-center gap-1.5 text-[11px] leading-tight mt-0.5">
              {pageInfo ? (
                <>
                  <span className="font-serif font-semibold text-[#5C4430] dark:text-[#A69B8D]">
                    Стр. {pageInfo.pageIndex + 1}/{pageInfo.totalPages}
                  </span>
                  <span className="text-[#5C4430] dark:text-[#A69B8D]">·</span>
                  <span className="tabular-nums text-[#1E462E] dark:text-[#9BC4A3] font-bold">
                    {pageInfo.solvedInPage}/{pageInfo.pageSize}
                  </span>
                </>
              ) : (
                <>
                  <span className="tabular-nums text-[#1E462E] dark:text-[#9BC4A3] font-bold">
                    {solvedCount}
                  </span>
                  <span className="text-[#5C4430] dark:text-[#A69B8D]">из {wordsCount}</span>
                </>
              )}
              <span className="text-[#5C4430] dark:text-[#A69B8D]">·</span>
              <span
                data-testid="energy-pill-value"
                className="inline-flex items-center gap-0.5 tabular-nums font-bold text-[#9E381B] dark:text-[#E2B777]"
              >
                <Zap className="w-3 h-3 fill-current" />
                {energySnap.current}
              </span>
            </div>
            <div className="w-full h-1.5 bg-[#C8B292] dark:bg-[#2F241C] border border-[#6E5036]/40 rounded-full overflow-hidden mt-1">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: pageInfo
                    ? `${(pageInfo.solvedInPage / Math.max(1, pageInfo.pageSize)) * 100}%`
                    : `${pct}%`,
                  backgroundColor:
                    pageInfo && pageInfo.solvedInPage >= pageInfo.pageSize
                      ? '#2E6444'
                      : '#B84020',
                }}
              />
            </div>
          </div>

          {/* Right Controls: Combo Pill, Hint & Sound Toggle */}
          <div className="flex items-center gap-2">
            {sessionCombo >= 2 && (
              <div
                data-testid="combo-pill"
                className="hidden sm:flex items-center gap-1 px-2.5 h-9 rounded-full bg-[#FDF1ED] dark:bg-[#35211B] border border-[#BD6346]/40 text-[#B84020] dark:text-[#E2A053] text-xs font-bold shadow-xs"
                title="Серия слов без подсказок"
              >
                <Flame className="w-3.5 h-3.5 fill-current" />
                <span>×{sessionCombo}</span>
              </div>
            )}
            {/* Hint Button with Live Balance Badge */}
            <button
              type="button"
              data-testid="hint-button"
              data-ui-control="crossword-control"
              onClick={handleHintButtonClick}
              disabled={!activeWord || activeWord.solved}
              aria-label="Подсказка"
              title={`Подсказка (в наличии: ${hintWallet.balance})`}
              className={`cw-spring-btn cw-journal-card relative flex items-center justify-center gap-1.5 px-3 h-11 rounded-full text-[#1E140C] dark:text-[#F2E9DC] disabled:opacity-40 cursor-pointer min-w-[44px] ${
                isIdleHintActive ? 'ring-2 ring-[#B84020] animate-pulse' : ''
              }`}
            >
              <LensIcon size={20} />
              <span className="hidden sm:inline text-xs font-serif font-bold">Подсказка</span>
              <span className="inline-flex items-center gap-0.5 text-[13px] font-bold tabular-nums text-[#9E381B] dark:text-[#E2B777]">
                {hintWallet.balance}
              </span>
            </button>

            {/* Sound Toggle */}
            <button
              type="button"
              data-testid="sound-toggle"
              data-ui-control="crossword-control"
              onClick={onToggleAudio}
              aria-label="Звук и музыка"
              className="cw-spring-btn cw-journal-card flex items-center justify-center w-11 h-11 rounded-full text-[#1E140C] dark:text-[#F2E9DC] cursor-pointer"
            >
              {audioMuted ? (
                <VolumeX className="w-4.5 h-4.5 text-[#6E5540] dark:text-[#A69B8D]" />
              ) : (
                <Volume2 className="w-4.5 h-4.5 text-[#2E6444] dark:text-[#E2A053]" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* Crossword 2D Grid Canvas (InfiniteCanvas)                             */}
      {/* ===================================================================== */}
      <InfiniteCanvas
        engine={engine}
        activeWord={activeWord}
        onSelectWord={handleSelectWord}
        cameraRef={cameraRef}
        typedLetters={typedLetters}
        activeCellIndex={activeCellIndex}
        theme={activeTheme}
        insetsRef={insetsRef}
      />

      {biome && <BiomeFxLayer ref={biomeFxRef} biome={biome} bottomInset={isMobileViewport ? 300 : 90} />}

      {/* ===================================================================== */}
      {/* Bottom Solid Solving Panel: ClueBanner & CyrillicKeyboard             */}
      {/* (Carved Mahogany & Aged Vellum Bookbinding Tray)                      */}
      {/* ===================================================================== */}
      <div
        ref={bottomPanelRef}
        className="absolute inset-x-0 bottom-0 z-20 flex flex-col items-center bg-gradient-to-b from-[#EDE0C6] to-[#DFCCAA] dark:from-[#241D17] dark:to-[#1B1510] border-t-[3px] border-[#382516] dark:border-[#46382C] shadow-[0_-12px_32px_rgba(28,16,8,0.28),inset_0_1.5px_0_rgba(244,236,220,0.82)] dark:shadow-[0_-10px_30px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(242,228,204,0.08)]"
        style={{
          paddingBottom: 'calc(0.4rem + env(safe-area-inset-bottom, 0px))',
          ...(biome && !isDarkUi
            ? {
                backgroundImage: `linear-gradient(180deg, ${biome.skin.trayFrom}, ${biome.skin.trayTo})`,
                borderTopColor: biome.skin.trayBorder,
              }
            : {}),
        }}
      >
        {/* Burnished Brass & Mahogany Bookbinding Rule */}
        <div className="w-full h-[2.5px] bg-gradient-to-r from-[#382516] via-[#C88A32] to-[#382516] opacity-80" />
        {/* Clue Banner */}
        <div className="w-full px-2 pt-1.5 pb-0.5">
          <ClueBanner
            word={activeWord}
            onPrevWord={handlePrevWord}
            onNextWord={handleNextWord}
          />
        </div>

        {/* On-Screen Cyrillic Keyboard (on mobile / touch viewports <= 768px) */}
        {isMobileViewport && (
          <div className="w-full">
            <CyrillicKeyboard
              onKeyPress={handleInputChar}
              onBackspace={handleBackspace}
            />
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* Cozy Hint Bottom Sheet                                                */}
      {/* ===================================================================== */}
      {/* Cozy Hint Bottom Sheet */}
      <HintSheet
        isOpen={isHintSheetOpen}
        onClose={() => setIsHintSheetOpen(false)}
        wallet={hintWallet}
        totalSolved={storageService.getTotalSolvedCount()}
        canUseHints={Boolean(activeWord && !activeWord.solved)}
        onUseHint={handleUseHint}
        onWatchAd={handleWatchAd}
        onWatchAdAndRevealLetter={handleWatchAdAndRevealLetter}
        isAdLoading={isAdLoading}
        adsLeftToday={hintService.adsLeftToday()}
      />

      {/* Soft Energy Bottom Sheet */}
      <EnergySheet
        isOpen={isEnergySheetOpen}
        onClose={() => setIsEnergySheetOpen(false)}
        snapshot={energySnap}
        onWatchAd={handleWatchEnergyAd}
        isAdLoading={isAdLoading}
      />

      {/* Quick Combo / Quest Toast */}
      {sessionToast && (
        <div
          data-testid="session-engagement-toast"
          className="fixed left-1/2 -translate-x-1/2 z-40 pointer-events-none px-4 py-2 rounded-full bg-[#26180E]/92 text-[#F7ECDA] font-serif font-bold text-[13px] shadow-lg border border-[#C88A32]/50 whitespace-nowrap"
          style={{ top: 'calc(4.6rem + env(safe-area-inset-top, 0px))' }}
        >
          {sessionToast}
        </div>
      )}

      {/* Cozy Level-Up Toast */}
      <LevelUpToast
        event={levelUpToast}
        onDismiss={() => setLevelUpToast(null)}
      />

      {/* Page Milestone Complete Modal */}
      {completedPageModal && (
        <PageCompleteModal
          isOpen={true}
          pageNumber={completedPageModal.pageNumber}
          totalPages={completedPageModal.totalPages}
          regionName={regionName}
          onContinue={handleClosePageModal}
          onWatchBonusAd={handleWatchPageBonusAd}
          bonusClaimed={pageBonusClaimed}
          isAdLoading={isAdLoading}
          streakCount={sessionCombo}
          xpToNextLevel={Math.max(
            0,
            progressionService.getProgress().nextLevelXP - progressionService.getProgress().currentLevelXP
          )}
        />
      )}
    </div>
  );
};
