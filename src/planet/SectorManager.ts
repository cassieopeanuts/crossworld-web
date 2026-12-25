import { assetUrl } from '../utils/assetUrl';
import { PlanetManifest, PlanetSector, SectorChunkData, PlanetFace, RegionCrosswordChunk } from './types';
import { CONTINENTAL_REGIONS, ContinentalRegion } from './regionsData';

const PLANET_STORAGE_KEY = 'crossworld_planet_state_v1';

export interface PlanetPlayerState {
  unlockedSectorIds: string[];
  solvedSectorIds: string[];
  sectorStars: Record<string, 1 | 2 | 3>;
  activeSectorId: string;
  activeRegionId?: string;
  unlockedRegionIds?: string[];
  solvedRegionWords?: Record<string, string[]>;
  hasSeenPlanetReveal: boolean;
}

export class SectorManager {
  private static instance: SectorManager | null = null;
  private manifest: PlanetManifest | null = null;
  private sectors: Map<string, PlanetSector> = new Map();
  private regions: Map<string, ContinentalRegion> = new Map();
  private state: PlanetPlayerState = {
    unlockedSectorIds: ['EQUATOR_0_2_2'],
    solvedSectorIds: [],
    sectorStars: {},
    activeSectorId: 'EQUATOR_0_2_2',
    activeRegionId: 'region_africa_cradle',
    unlockedRegionIds: ['region_africa_cradle', 'region_africa_sahara', 'region_europe_mediterranean'],
    solvedRegionWords: {},
    hasSeenPlanetReveal: false,
  };
  private chunkCache: Map<string, SectorChunkData> = new Map();
  private regionChunkCache: Map<string, RegionCrosswordChunk> = new Map();

  public static getInstance(): SectorManager {
    if (!SectorManager.instance) {
      SectorManager.instance = new SectorManager();
    }
    return SectorManager.instance;
  }

  private constructor() {
    this.loadStateFromStorage();
    this.buildFallbackManifest();
  }

  public async initialize(providedManifest?: PlanetManifest): Promise<PlanetManifest> {
    if (this.manifest && this.manifest.totalSectors > 1) return this.manifest;

    try {
      let data: PlanetManifest;
      if (providedManifest) {
        data = providedManifest;
      } else {
        const response = await fetch(assetUrl('planet/manifest.json'));
        if (!response.ok) {
          throw new Error(`Failed to load manifest: ${response.statusText}`);
        }
        data = await response.json();
      }
      this.manifest = data;

      // Populate sectors map
      this.sectors.clear();
      for (const s of data.sectors) {
        const isUnlocked = this.state.unlockedSectorIds.includes(s.id) || s.isUnlockedInitially;
        const isSolved = this.state.solvedSectorIds.includes(s.id);
        const stars = this.state.sectorStars[s.id];

        const sector: PlanetSector = {
          ...s,
          isUnlocked,
          isSolved,
          stars,
        };
        this.sectors.set(s.id, sector);
      }

      // Ensure active sector is valid
      if (!this.sectors.has(this.state.activeSectorId)) {
        this.state.activeSectorId = 'EQUATOR_0_2_2';
      }

      return data;
    } catch (err) {
      console.warn('⚠️ [SectorManager] Failed to fetch manifest from network, building fallback:', err);
      return this.buildFallbackManifest();
    }
  }

  private buildFallbackManifest(): PlanetManifest {
    const fallback: PlanetManifest = {
      version: 1,
      name: 'Planet Crossworld',
      totalWords: 71454,
      totalSectors: 1,
      faces: {
        EQUATOR_0: { title: 'Континент Колыбели', description: 'Земли первых открытий.', themeColor: '#38bdf8' },
        EQUATOR_1: { title: 'Архипелаг Прогресса', description: 'Острова изобретений.', themeColor: '#a855f7' },
        EQUATOR_2: { title: 'Материк Истории', description: 'Древние царства.', themeColor: '#f59e0b' },
        EQUATOR_3: { title: 'Долина Биосферы', description: 'Океаны жизни.', themeColor: '#10b981' },
        NORTH: { title: 'Полярная Обсерватория', description: 'Ледяной купол тайн.', themeColor: '#06b6d4' },
        SOUTH: { title: 'Океаническая Бездна', description: 'Глубинные тайны.', themeColor: '#6366f1' },
      },
      sectors: [
        {
          id: 'EQUATOR_0_2_2',
          name: 'Колыбель: Долина Истоков',
          face: 'EQUATOR_0',
          gridX: 2,
          gridY: 2,
          spherePos: [0, 0, 1],
          biome: 'Cradle Plains',
          difficulty: 1,
          wordsCount: 20,
          starterLevel: 1,
          adjacentIds: [],
          isUnlockedInitially: true,
        },
      ],
    };
    this.manifest = fallback;
    const starter = fallback.sectors[0];
    this.sectors.set(starter.id, { ...starter, isUnlocked: true, isSolved: false });
    return fallback;
  }

  public getManifest(): PlanetManifest | null {
    return this.manifest;
  }

  public getAllSectors(): PlanetSector[] {
    return Array.from(this.sectors.values());
  }

  public getSector(id: string): PlanetSector | undefined {
    return this.sectors.get(id);
  }

  public getActiveSector(): PlanetSector {
    const active = this.sectors.get(this.state.activeSectorId);
    if (active) return active;
    return this.getAllSectors()[0] || {
      id: 'EQUATOR_0_2_2',
      name: 'Колыбель: Долина Истоков',
      face: 'EQUATOR_0',
      gridX: 2,
      gridY: 2,
      spherePos: [0, 0, 1],
      biome: 'Cradle Plains',
      difficulty: 1,
      wordsCount: 20,
      starterLevel: 1,
      adjacentIds: [],
      isUnlocked: true,
      isSolved: false,
    };
  }

  public setActiveSector(id: string): boolean {
    const sector = this.sectors.get(id);
    if (!sector) return false;
    this.state.activeSectorId = id;
    this.saveStateToStorage();
    return true;
  }

  public async loadSectorChunk(sectorId: string): Promise<SectorChunkData> {
    if (this.chunkCache.has(sectorId)) {
      return this.chunkCache.get(sectorId)!;
    }

    try {
      const res = await fetch(assetUrl(`planet/chunks/${sectorId}.json`));
      if (res.ok) {
        const data: SectorChunkData = await res.json();
        this.chunkCache.set(sectorId, data);
        return data;
      }
    } catch {
      // Chunk not pre-baked, synthesize procedurally below
    }

    // Procedural synthesis for unexplored sectors
    const sector = this.sectors.get(sectorId);
    const chunk = this.synthesizeSectorChunk(sectorId, sector?.difficulty || 1);
    this.chunkCache.set(sectorId, chunk);
    return chunk;
  }

  private synthesizeSectorChunk(sectorId: string, difficulty: number): SectorChunkData {
    // Deterministic organic words for this sector
    const words = [
      { id: `${sectorId}_w1`, answer: 'СФЕРА', clue: 'Геометрическое тело, поверхность которого равноудалена от центра.', startX: 0, startY: 0, direction: 'H' as const, category: 'science' },
      { id: `${sectorId}_w2`, answer: 'ФОКУС', clue: 'Точка пересечения преломленных лучей или центр внимания.', startX: 1, startY: -1, direction: 'V' as const, category: 'science' },
      { id: `${sectorId}_w3`, answer: 'КОСМОС', clue: 'Пространство за пределами атмосферы планет со звездами.', startX: -1, startY: 2, direction: 'H' as const, category: 'science' },
      { id: `${sectorId}_w4`, answer: 'ОРБИТА', clue: 'Траектория движения небесного тела вокруг другого объекта.', startX: 3, startY: 0, direction: 'V' as const, category: 'science' },
      { id: `${sectorId}_w5`, answer: 'АТЛАС', clue: 'Сборник географических, космических или анатомических карт.', startX: 2, startY: 3, direction: 'H' as const, category: 'geography' },
    ];

    return {
      sectorId,
      words,
      stats: {
        wordsCount: words.length,
        lettersCount: words.reduce((acc, w) => acc + w.answer.length, 0),
        intersectionsCount: 3,
      },
    };
  }

  // Terraforming mechanic: solving a sector lights it up and unlocks neighbors!
  public solveSector(sectorId: string, stars: 1 | 2 | 3 = 3): { newlyUnlocked: string[] } {
    const sector = this.sectors.get(sectorId);
    if (!sector) return { newlyUnlocked: [] };

    sector.isSolved = true;
    sector.stars = stars;
    if (!this.state.solvedSectorIds.includes(sectorId)) {
      this.state.solvedSectorIds.push(sectorId);
    }
    this.state.sectorStars[sectorId] = stars;

    // Unlock adjacent neighbors (Terraforming light propagation)
    const newlyUnlocked: string[] = [];
    for (const adjId of sector.adjacentIds) {
      const neighbor = this.sectors.get(adjId);
      if (neighbor && !neighbor.isUnlocked) {
        neighbor.isUnlocked = true;
        newlyUnlocked.push(adjId);
        if (!this.state.unlockedSectorIds.includes(adjId)) {
          this.state.unlockedSectorIds.push(adjId);
        }
      }
    }

    this.saveStateToStorage();
    return { newlyUnlocked };
  }

  public hasSeenReveal(): boolean {
    return this.state.hasSeenPlanetReveal;
  }

  public markRevealSeen(): void {
    this.state.hasSeenPlanetReveal = true;
    this.saveStateToStorage();
  }

  public getGlobalStats(): {
    totalSectors: number;
    unlockedCount: number;
    solvedCount: number;
    illuminationPct: number;
  } {
    const total = this.sectors.size || 216;
    let unlocked = 0;
    let solved = 0;
    for (const s of this.sectors.values()) {
      if (s.isUnlocked) unlocked++;
      if (s.isSolved) solved++;
    }
    const illuminationPct = Math.round((solved / total) * 100);
    return {
      totalSectors: total,
      unlockedCount: unlocked,
      solvedCount: solved,
      illuminationPct,
    };
  }

  // --- Continental Mega-Regions API ---
  public getContinentalRegions(): ContinentalRegion[] {
    return CONTINENTAL_REGIONS.map(reg => ({
      ...reg,
      unlockedByDefault: (this.state.unlockedRegionIds || []).includes(reg.id) || reg.unlockedByDefault,
    }));
  }

  public getActiveRegion(): ContinentalRegion {
    const regId = this.state.activeRegionId || 'region_africa_cradle';
    return CONTINENTAL_REGIONS.find(r => r.id === regId) || CONTINENTAL_REGIONS[0];
  }

  public setActiveRegion(regionId: string): boolean {
    const found = CONTINENTAL_REGIONS.find(r => r.id === regionId);
    if (!found) return false;
    this.state.activeRegionId = regionId;
    this.saveStateToStorage();
    return true;
  }

  public async loadRegionCrossword(regionId: string): Promise<RegionCrosswordChunk> {
    if (this.regionChunkCache.has(regionId)) {
      return this.regionChunkCache.get(regionId)!;
    }

    if (typeof window === 'undefined') {
      try {
        const fsMod = 'fs';
        const pathMod = 'path';
        const fs = await import(/* @vite-ignore */ fsMod);
        const path = await import(/* @vite-ignore */ pathMod);
        const filePath = path.resolve(process.cwd(), 'public', 'planet', 'regions', `${regionId}.json`);
        if (fs.existsSync(filePath)) {
          const data: RegionCrosswordChunk = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
          this.regionChunkCache.set(regionId, data);
          return data;
        }
      } catch {}
    }

    try {
      const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
      const cleanBase = base.endsWith('/') ? base.slice(0, -1) : base;
      const res = await fetch(`${cleanBase}/planet/regions/${regionId}.json`);
      if (res.ok) {
        const data: RegionCrosswordChunk = await res.json();
        this.regionChunkCache.set(regionId, data);
        return data;
      }
    } catch {
      // Fallback below
    }

    const reg = CONTINENTAL_REGIONS.find(r => r.id === regionId) || CONTINENTAL_REGIONS[0];
    const fallback: RegionCrosswordChunk = {
      regionId,
      regionName: reg.name,
      continentName: reg.continentName,
      difficulty: reg.difficulty,
      wordsCount: 5,
      lettersCount: 22,
      intersectionsCount: 3,
      boundingBox: { minX: -5, maxX: 10, minY: -5, maxY: 10 },
      words: [
        { id: `${regionId}_w1`, answer: 'ПЛАНЕТА', clue: 'Небесное тело, вращающееся вокруг звезды.', category: 'science', startX: 0, startY: 0, direction: 'H', tier: reg.difficulty },
        { id: `${regionId}_w2`, answer: 'МАТЕРИК', clue: 'Огромный участок суши, омываемый океанами.', category: 'geography', startX: 2, startY: -2, direction: 'V', tier: reg.difficulty },
        { id: `${regionId}_w3`, answer: 'КОНТИНЕНТ', clue: 'Крупный массив земной коры.', category: 'geography', startX: -2, startY: 2, direction: 'H', tier: reg.difficulty },
        { id: `${regionId}_w4`, answer: 'ОКЕАН', clue: 'Крупнейший водный объект гидросферы.', category: 'geography', startX: 3, startY: 1, direction: 'V', tier: reg.difficulty },
        { id: `${regionId}_w5`, answer: 'СЛОВО', clue: 'Единица языка, служащая для наименования понятий.', category: 'general', startX: 0, startY: 4, direction: 'H', tier: reg.difficulty },
      ],
    };
    this.regionChunkCache.set(regionId, fallback);
    return fallback;
  }

  public getRegionStats(regionId: string): { totalWords: number; solvedWords: number; percent: number } {
    const reg = CONTINENTAL_REGIONS.find(r => r.id === regionId);
    const totalWords = reg ? reg.wordsCount : 400;
    const solvedList = this.state.solvedRegionWords?.[regionId] || [];
    const solvedWords = solvedList.length;
    const percent = Math.min(100, Math.round((solvedWords / totalWords) * 100));
    return { totalWords, solvedWords, percent };
  }

  public getSolvedRegionWords(regionId: string): string[] {
    return this.state.solvedRegionWords?.[regionId] || [];
  }

  public solveRegionWord(regionId: string, wordId: string): void {
    if (!this.state.solvedRegionWords) {
      this.state.solvedRegionWords = {};
    }
    if (!this.state.solvedRegionWords[regionId]) {
      this.state.solvedRegionWords[regionId] = [];
    }
    if (!this.state.solvedRegionWords[regionId].includes(wordId)) {
      this.state.solvedRegionWords[regionId].push(wordId);
      this.saveStateToStorage();
    }
  }

  private saveStateToStorage(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(PLANET_STORAGE_KEY, JSON.stringify(this.state));
    } catch (e) {
      console.warn('Failed to save planet state to storage', e);
    }
  }

  private loadStateFromStorage(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(PLANET_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        this.state = {
          ...this.state,
          ...parsed,
        };
      }
    } catch {
      // Use defaults
    }
  }
}

export const sectorManager = SectorManager.getInstance();
