export type PlanetFace = 
  | 'EQUATOR_0' // Cradle / Main Campaign (Starters)
  | 'EQUATOR_1' // Science & Technology
  | 'EQUATOR_2' // History & Arts
  | 'EQUATOR_3' // Nature & Geography
  | 'NORTH'     // Polar Aurora (High Erudition)
  | 'SOUTH';    // Oceanic Abyss (Mystery & Enigma)

export interface PlanetSector {
  id: string;              // e.g. "EQUATOR_0_2_2"
  name: string;            // e.g. "Колыбель: Долина Истоков 3-3"
  face: PlanetFace;
  gridX: number;           // 0..5
  gridY: number;           // 0..5
  spherePos: [number, number, number]; // Normalized [x, y, z] on unit sphere
  biome: string;
  difficulty: number;      // 1..5
  wordsCount: number;
  starterLevel?: number;   // Maps to campaign level (e.g. 1..50)
  adjacentIds: string[];   // Connected sectors
  isUnlocked: boolean;
  isSolved: boolean;
  stars?: 1 | 2 | 3;
}

export interface PlanetManifest {
  version: number;
  name: string;
  totalWords: number;
  totalSectors: number;
  faces: Record<PlanetFace, {
    title: string;
    description: string;
    themeColor: string;
  }>;
  sectors: Array<{
    id: string;
    name: string;
    face: PlanetFace;
    gridX: number;
    gridY: number;
    spherePos: [number, number, number];
    biome: string;
    difficulty: number;
    wordsCount: number;
    starterLevel?: number;
    adjacentIds: string[];
    isUnlockedInitially: boolean;
  }>;
}

export interface SectorChunkData {
  sectorId: string;
  words: Array<{
    id: string;
    clue: string;
    answer: string;
    startX: number;
    startY: number;
    direction: 'H' | 'V';
    category: string;
  }>;
  stats: {
    wordsCount: number;
    lettersCount: number;
    intersectionsCount: number;
  };
}

export interface RegionCrosswordChunk {
  regionId: string;
  regionName: string;
  continentName: string;
  difficulty: number;
  wordsCount: number;
  lettersCount: number;
  intersectionsCount: number;
  boundingBox: {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  };
  words: Array<{
    id: string;
    answer: string;
    clue: string;
    category: string;
    startX: number;
    startY: number;
    direction: 'H' | 'V';
    tier?: number;
  }>;
}

export type PlanetViewportMode = 'orbit' | 'surface' | 'transitioning';
