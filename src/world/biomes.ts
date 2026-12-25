/**
 * Biome registry — the single source of truth for the 3D "Тропа Слов" journey.
 *
 * Each biome maps 1:1 to an existing crossword region (progression / save data are untouched)
 * and describes how that region looks on the diorama, how its crossword is skinned,
 * and how it sounds. Order = order along the spiral path (bottom coast → icy summit).
 */

export type BiomeId =
  | 'savanna'
  | 'mediterranean'
  | 'sahara'
  | 'silkroad'
  | 'orient'
  | 'amazon'
  | 'cape'
  | 'outback'
  | 'pacific'
  | 'boreal'
  | 'andes'
  | 'antarctica';

export type TerrainFeature =
  | 'gentle'
  | 'terraces'
  | 'dunes'
  | 'steppe'
  | 'rice'
  | 'jungle'
  | 'cliffs'
  | 'mesa'
  | 'forest'
  | 'taiga'
  | 'peaks'
  | 'glacier';

export type AmbientParticle =
  | 'dust'
  | 'petals'
  | 'sand'
  | 'pollen'
  | 'mist'
  | 'fireflies'
  | 'spray'
  | 'stars'
  | 'steam'
  | 'needles'
  | 'clouds'
  | 'snow';

/** Burst effect played over the crossword when a word is solved. */
export type SolveBurst =
  | 'birds'
  | 'mosaic'
  | 'sand'
  | 'silk'
  | 'ink'
  | 'butterflies'
  | 'beam'
  | 'dots'
  | 'steam'
  | 'aurora'
  | 'condor'
  | 'frost';

export type LeadVoice = 'kalimba' | 'mandolin' | 'oud' | 'dombra' | 'guzheng' | 'marimba' | 'guitar' | 'didgeridoo' | 'piano' | 'kantele' | 'kena' | 'glass';
export type Ambience = 'savanna' | 'cicadas' | 'desertWind' | 'steppeWind' | 'stream' | 'rain' | 'surf' | 'nightCicadas' | 'forest' | 'campfire' | 'highWind' | 'ice';
export type Percussion = 'shaker' | 'none' | 'frame' | 'bells' | 'wood' | 'clap' | 'sticks';

export interface BiomeAudioProfile {
  /** MIDI root note of the key */
  root: number;
  /** Scale intervals in semitones */
  scale: number[];
  lead: LeadVoice;
  percussion: Percussion;
  ambience: Ambience;
  bpm: number;
  /** 0..1 reverb send */
  space: number;
  /** Low drone under the pad (didgeridoo / throat / organ-like) */
  drone?: boolean;
  /** Filter brightness of the pad 0..1 */
  brightness: number;
}

export interface CrosswordSkin {
  background: string;
  cellUnsolvedBg: string;
  cellUnsolvedBorder: string;
  cellSolvedBg: string;
  cellSolvedBorder: string;
  cellLetterColor: string;
  cellIntersectionGlow: string;
  /** Edge vignette tint over the board (rgba) */
  vignette: string;
  /** Colors used by ambient particles + solve bursts */
  fxColors: string[];
  particle: AmbientParticle;
  burst: SolveBurst;
  /** Bottom tray gradient */
  trayFrom: string;
  trayTo: string;
  trayBorder: string;
}

export interface BiomeAtmosphere {
  skyTop: string;
  skyBottom: string;
  fog: string;
  sun: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  particle: AmbientParticle;
  particleColor: string;
}

export interface BiomePalette {
  ground: string;
  ground2: string;
  rock: string;
  path: string;
  foliage: string;
  accent: string;
}

export interface BiomeDef {
  id: BiomeId;
  regionId: string;
  order: number;
  name: string;
  tagline: string;
  feature: TerrainFeature;
  /** Extra terrain roughness amplitude */
  roughness: number;
  palette: BiomePalette;
  atmosphere: BiomeAtmosphere;
  skin: CrosswordSkin;
  audio: BiomeAudioProfile;
}

// Scales
const MAJOR_PENT = [0, 2, 4, 7, 9];
const MINOR_PENT = [0, 3, 5, 7, 10];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const HIJAZ = [0, 1, 4, 5, 7, 8, 10];
const MIXOLYDIAN = [0, 2, 4, 5, 7, 9, 10];
const IONIAN = [0, 2, 4, 5, 7, 9, 11];
const AEOLIAN = [0, 2, 3, 5, 7, 8, 10];
const LYDIAN_PENT = [0, 4, 6, 7, 11];

export const BIOMES: BiomeDef[] = [
  {
    id: 'savanna',
    regionId: 'region_africa_cradle',
    order: 0,
    name: 'Саванна-Колыбель',
    tagline: 'Акации, водопой и золотая трава на закате',
    feature: 'gentle',
    roughness: 0.6,
    palette: { ground: '#C9A45A', ground2: '#A8873F', rock: '#8A6A4A', path: '#8A5434', foliage: '#6F7F2E', accent: '#E0A040' },
    atmosphere: {
      skyTop: '#F2B36B', skyBottom: '#FBE3B4', fog: '#F3D4A0', sun: '#FFD39A', sunIntensity: 2.6,
      hemiSky: '#FFE2B0', hemiGround: '#6B4A2A', particle: 'dust', particleColor: '#FFE3A8',
    },
    skin: {
      background: '#EBD6AC', cellUnsolvedBg: '#F6E7CB', cellUnsolvedBorder: '#8E5530', cellSolvedBg: '#E8B985',
      cellSolvedBorder: '#7A3E1E', cellLetterColor: '#3A2214', cellIntersectionGlow: '#D0782E',
      vignette: 'rgba(168, 98, 34, 0.30)', fxColors: ['#3A2A1C', '#C9862E', '#F2C46A'], particle: 'dust', burst: 'birds',
      trayFrom: '#F1DDB4', trayTo: '#D9B47C', trayBorder: '#6B3E1E',
    },
    audio: { root: 62, scale: MAJOR_PENT, lead: 'kalimba', percussion: 'shaker', ambience: 'savanna', bpm: 78, space: 0.4, brightness: 0.42 },
  },
  {
    id: 'mediterranean',
    regionId: 'region_europe_mediterranean',
    order: 1,
    name: 'Средиземноморье',
    tagline: 'Оливковые террасы, белые домики и бирюзовая бухта',
    feature: 'terraces',
    roughness: 0.8,
    palette: { ground: '#9C9A5C', ground2: '#B8A578', rock: '#C9BBA0', path: '#E2D6BC', foliage: '#6E7F4E', accent: '#2E7DB5' },
    atmosphere: {
      skyTop: '#7FB8E0', skyBottom: '#EAF2F2', fog: '#D7E7EC', sun: '#FFF1D6', sunIntensity: 3.0,
      hemiSky: '#D9ECFF', hemiGround: '#7A6A4A', particle: 'petals', particleColor: '#F28DB2',
    },
    skin: {
      background: '#EEF1EE', cellUnsolvedBg: '#FCFBF7', cellUnsolvedBorder: '#2E6E9E', cellSolvedBg: '#D3E6F2',
      cellSolvedBorder: '#1F5A86', cellLetterColor: '#15324D', cellIntersectionGlow: '#E0A23A',
      vignette: 'rgba(46, 125, 181, 0.26)', fxColors: ['#2E7DB5', '#F28DB2', '#F6D06A', '#FFFFFF'], particle: 'petals', burst: 'mosaic',
      trayFrom: '#F7F5EE', trayTo: '#DCE6EA', trayBorder: '#2E5F82',
    },
    audio: { root: 65, scale: LYDIAN, lead: 'mandolin', percussion: 'bells', ambience: 'cicadas', bpm: 76, space: 0.48, brightness: 0.46 },
  },
  {
    id: 'sahara',
    regionId: 'region_africa_sahara',
    order: 2,
    name: 'Сахара',
    tagline: 'Дюны, оазис и караванные тропы',
    feature: 'dunes',
    roughness: 0.3,
    palette: { ground: '#E2B26A', ground2: '#D39A52', rock: '#B9824C', path: '#A5764A', foliage: '#5E7A34', accent: '#E07A2E' },
    atmosphere: {
      skyTop: '#E9A35F', skyBottom: '#FBE0B0', fog: '#F2CB93', sun: '#FFD9A0', sunIntensity: 3.2,
      hemiSky: '#FFE0B0', hemiGround: '#8A5A2A', particle: 'sand', particleColor: '#F0C88A',
    },
    skin: {
      background: '#EDD2A0', cellUnsolvedBg: '#F4DEB2', cellUnsolvedBorder: '#9A6232', cellSolvedBg: '#E3B270',
      cellSolvedBorder: '#7E4A20', cellLetterColor: '#3E2410', cellIntersectionGlow: '#C9702A',
      vignette: 'rgba(196, 128, 52, 0.32)', fxColors: ['#E8BE7A', '#C98A44', '#FFE2A6'], particle: 'sand', burst: 'sand',
      trayFrom: '#F2DBAE', trayTo: '#D8AF72', trayBorder: '#7A4A20',
    },
    audio: { root: 62, scale: MIXOLYDIAN, lead: 'oud', percussion: 'shaker', ambience: 'desertWind', bpm: 72, space: 0.52, drone: false, brightness: 0.36 },
  },
  {
    id: 'silkroad',
    regionId: 'region_asia_silkroad',
    order: 3,
    name: 'Шёлковый путь',
    tagline: 'Степь, юрты и бирюзовые купола караван-сарая',
    feature: 'steppe',
    roughness: 0.5,
    palette: { ground: '#A6A55E', ground2: '#C2B77A', rock: '#8F8466', path: '#8E7A58', foliage: '#7C8A44', accent: '#2FA3A3' },
    atmosphere: {
      skyTop: '#8FB7D8', skyBottom: '#F0E6CC', fog: '#E2DCC2', sun: '#FFE9C2', sunIntensity: 2.8,
      hemiSky: '#E2EEFF', hemiGround: '#6E6440', particle: 'pollen', particleColor: '#FFF2C0',
    },
    skin: {
      background: '#ECE4CC', cellUnsolvedBg: '#F7F1E0', cellUnsolvedBorder: '#2A7F80', cellSolvedBg: '#CFE5DC',
      cellSolvedBorder: '#1F6566', cellLetterColor: '#1E2E2E', cellIntersectionGlow: '#C8862E',
      vignette: 'rgba(42, 127, 128, 0.24)', fxColors: ['#2FA3A3', '#C83A3A', '#E8B44A'], particle: 'pollen', burst: 'silk',
      trayFrom: '#F2ECD8', trayTo: '#D6CDAE', trayBorder: '#2A6060',
    },
    audio: { root: 57, scale: MAJOR_PENT, lead: 'dombra', percussion: 'bells', ambience: 'steppeWind', bpm: 74, space: 0.52, drone: false, brightness: 0.4 },
  },
  {
    id: 'orient',
    regionId: 'region_asia_orient',
    order: 4,
    name: 'Восточные долины',
    tagline: 'Рисовые террасы, бамбук и пагода в тумане',
    feature: 'rice',
    roughness: 0.7,
    palette: { ground: '#7FA05A', ground2: '#9CBB6E', rock: '#7E8478', path: '#8A806E', foliage: '#4F7E3E', accent: '#C2362E' },
    atmosphere: {
      skyTop: '#B9C9C6', skyBottom: '#EEF0E6', fog: '#DCE3DC', sun: '#FFF0DA', sunIntensity: 2.3,
      hemiSky: '#E8F0EE', hemiGround: '#4A5A3A', particle: 'petals', particleColor: '#F6C2CF',
    },
    skin: {
      background: '#EEEBE0', cellUnsolvedBg: '#FAF6EC', cellUnsolvedBorder: '#9E2A22', cellSolvedBg: '#CFE0C4',
      cellSolvedBorder: '#3E6E46', cellLetterColor: '#1C1C1C', cellIntersectionGlow: '#C2362E',
      vignette: 'rgba(40, 46, 40, 0.24)', fxColors: ['#1C1C1C', '#C2362E', '#F6C2CF'], particle: 'petals', burst: 'ink',
      trayFrom: '#F4F1E8', trayTo: '#D9D6C6', trayBorder: '#7E221C',
    },
    audio: { root: 67, scale: MAJOR_PENT, lead: 'guzheng', percussion: 'wood', ambience: 'stream', bpm: 68, space: 0.6, brightness: 0.42 },
  },
  {
    id: 'amazon',
    regionId: 'region_america_amazon',
    order: 5,
    name: 'Амазония',
    tagline: 'Джунгли, водопады и светлячки в тумане',
    feature: 'jungle',
    roughness: 1.2,
    palette: { ground: '#3F6E2E', ground2: '#56873A', rock: '#5E6A4E', path: '#5A442A', foliage: '#2F6A2A', accent: '#E8C23A' },
    atmosphere: {
      skyTop: '#8FB79A', skyBottom: '#DDEBD2', fog: '#BFD6B4', sun: '#F2FFD8', sunIntensity: 2.0,
      hemiSky: '#D6F0CC', hemiGround: '#2A3A1E', particle: 'fireflies', particleColor: '#E9FF8A',
    },
    skin: {
      background: '#DCE6CC', cellUnsolvedBg: '#EFF3E2', cellUnsolvedBorder: '#3D6A2C', cellSolvedBg: '#BFDDA0',
      cellSolvedBorder: '#2C5A20', cellLetterColor: '#1A2A12', cellIntersectionGlow: '#D49A1E',
      vignette: 'rgba(28, 72, 30, 0.34)', fxColors: ['#E9FF8A', '#3FA0E0', '#F2A23A', '#E04A8A'], particle: 'fireflies', burst: 'butterflies',
      trayFrom: '#E6EDD6', trayTo: '#BCCDA0', trayBorder: '#2C4A1E',
    },
    audio: { root: 60, scale: MIXOLYDIAN, lead: 'marimba', percussion: 'wood', ambience: 'rain', bpm: 80, space: 0.52, brightness: 0.44 },
  },
  {
    id: 'cape',
    regionId: 'region_africa_cape',
    order: 6,
    name: 'Капский край',
    tagline: 'Скалы над океаном, финбош и маяк',
    feature: 'cliffs',
    roughness: 1.4,
    palette: { ground: '#8E9A5A', ground2: '#B0A06A', rock: '#9A8C7A', path: '#C2B492', foliage: '#6E8A4A', accent: '#E06A3A' },
    atmosphere: {
      skyTop: '#6FA6D6', skyBottom: '#E6EEF2', fog: '#D2E0E8', sun: '#FFF4E0', sunIntensity: 2.9,
      hemiSky: '#DCEBFF', hemiGround: '#5A5A4A', particle: 'spray', particleColor: '#FFFFFF',
    },
    skin: {
      background: '#E8E8E2', cellUnsolvedBg: '#F7F5F0', cellUnsolvedBorder: '#5E6E78', cellSolvedBg: '#F2D4C2',
      cellSolvedBorder: '#B04A26', cellLetterColor: '#22282C', cellIntersectionGlow: '#E06A3A',
      vignette: 'rgba(70, 110, 140, 0.26)', fxColors: ['#FFF6D8', '#E06A3A', '#FFFFFF'], particle: 'spray', burst: 'beam',
      trayFrom: '#F2F1EC', trayTo: '#D4D6D2', trayBorder: '#4A5A64',
    },
    audio: { root: 67, scale: IONIAN, lead: 'guitar', percussion: 'shaker', ambience: 'surf', bpm: 78, space: 0.5, brightness: 0.46 },
  },
  {
    id: 'outback',
    regionId: 'region_australia_outback',
    order: 7,
    name: 'Аутбэк',
    tagline: 'Красный монолит, эвкалипты и звёздное небо',
    feature: 'mesa',
    roughness: 0.6,
    palette: { ground: '#B8582E', ground2: '#C9733E', rock: '#9A3E22', path: '#DDB88E', foliage: '#7E8A5A', accent: '#F2C14E' },
    atmosphere: {
      skyTop: '#5A4A7A', skyBottom: '#F0A070', fog: '#D88A64', sun: '#FFB27A', sunIntensity: 2.4,
      hemiSky: '#FFC9A0', hemiGround: '#5A2A18', particle: 'stars', particleColor: '#FFE9C8',
    },
    skin: {
      background: '#E9C3A0', cellUnsolvedBg: '#F6E2CC', cellUnsolvedBorder: '#9A3E22', cellSolvedBg: '#EAA77E',
      cellSolvedBorder: '#7A2E16', cellLetterColor: '#2E140A', cellIntersectionGlow: '#F2C14E',
      vignette: 'rgba(122, 46, 22, 0.32)', fxColors: ['#FFFFFF', '#F2C14E', '#9A3E22', '#1E140C'], particle: 'stars', burst: 'dots',
      trayFrom: '#F0D2B4', trayTo: '#D49A70', trayBorder: '#6A2614',
    },
    audio: { root: 57, scale: MAJOR_PENT, lead: 'kalimba', percussion: 'sticks', ambience: 'nightCicadas', bpm: 70, space: 0.55, drone: false, brightness: 0.36 },
  },
  {
    id: 'pacific',
    regionId: 'region_america_pacific',
    order: 8,
    name: 'Тихоокеанский берег',
    tagline: 'Секвойи, гейзеры и утренний туман',
    feature: 'forest',
    roughness: 1.0,
    palette: { ground: '#4E6A3A', ground2: '#6A7A44', rock: '#6E665E', path: '#74563A', foliage: '#2E5A34', accent: '#B85A3A' },
    atmosphere: {
      skyTop: '#9DB6C6', skyBottom: '#E8ECE6', fog: '#CCD8D6', sun: '#FFF0DC', sunIntensity: 2.2,
      hemiSky: '#E2EEF2', hemiGround: '#3A3A2A', particle: 'mist', particleColor: '#FFFFFF',
    },
    skin: {
      background: '#E2E2D8', cellUnsolvedBg: '#F4F1E8', cellUnsolvedBorder: '#7A3E26', cellSolvedBg: '#D6E0C8',
      cellSolvedBorder: '#3E5A34', cellLetterColor: '#22201A', cellIntersectionGlow: '#B87333',
      vignette: 'rgba(60, 80, 70, 0.30)', fxColors: ['#FFFFFF', '#CFE4E8', '#B87333'], particle: 'mist', burst: 'steam',
      trayFrom: '#EDEAE0', trayTo: '#CFCBBA', trayBorder: '#5A3420',
    },
    audio: { root: 62, scale: IONIAN, lead: 'piano', percussion: 'none', ambience: 'forest', bpm: 70, space: 0.65, brightness: 0.44 },
  },
  {
    id: 'boreal',
    regionId: 'region_europe_boreal',
    order: 9,
    name: 'Бореальный север',
    tagline: 'Тайга, фьорд и северное сияние',
    feature: 'taiga',
    roughness: 1.3,
    palette: { ground: '#4A5E3E', ground2: '#5E6A4A', rock: '#6E7478', path: '#6A5C4E', foliage: '#24443A', accent: '#5EE0B0' },
    atmosphere: {
      skyTop: '#2E4A6A', skyBottom: '#B8D0D8', fog: '#A8BEC8', sun: '#E8F2FF', sunIntensity: 1.8,
      hemiSky: '#C8DCF0', hemiGround: '#2A3028', particle: 'needles', particleColor: '#DDF2E8',
    },
    skin: {
      background: '#DCE2E2', cellUnsolvedBg: '#F2F2EC', cellUnsolvedBorder: '#3A4A50', cellSolvedBg: '#C6E6DA',
      cellSolvedBorder: '#2A6A58', cellLetterColor: '#18202A', cellIntersectionGlow: '#3EC09A',
      vignette: 'rgba(30, 60, 80, 0.32)', fxColors: ['#5EE0B0', '#7AA8FF', '#C27AFF'], particle: 'snow', burst: 'aurora',
      trayFrom: '#E8ECEA', trayTo: '#C2CCCC', trayBorder: '#2E3E44',
    },
    audio: { root: 60, scale: LYDIAN_PENT, lead: 'kantele', percussion: 'none', ambience: 'campfire', bpm: 66, space: 0.65, drone: false, brightness: 0.42 },
  },
  {
    id: 'andes',
    regionId: 'region_america_andes',
    order: 10,
    name: 'Анды',
    tagline: 'Каменные террасы, руины и облака под ногами',
    feature: 'peaks',
    roughness: 2.6,
    palette: { ground: '#8A8A5E', ground2: '#A69A6E', rock: '#7E7468', path: '#857A6A', foliage: '#6A7A44', accent: '#D4A030' },
    atmosphere: {
      skyTop: '#4F86C6', skyBottom: '#E2EAF2', fog: '#D6E2EE', sun: '#FFF8EA', sunIntensity: 3.1,
      hemiSky: '#D6E6FF', hemiGround: '#4A4438', particle: 'clouds', particleColor: '#FFFFFF',
    },
    skin: {
      background: '#E2DED4', cellUnsolvedBg: '#F2EFE6', cellUnsolvedBorder: '#5E564A', cellSolvedBg: '#EAD7A2',
      cellSolvedBorder: '#8A6A1E', cellLetterColor: '#1E1A14', cellIntersectionGlow: '#D4A030',
      vignette: 'rgba(70, 90, 120, 0.26)', fxColors: ['#2A2420', '#D4A030', '#FFFFFF'], particle: 'clouds', burst: 'condor',
      trayFrom: '#EEEBE2', trayTo: '#CCC6B6', trayBorder: '#4A4236',
    },
    audio: { root: 60, scale: MINOR_PENT, lead: 'kena', percussion: 'shaker', ambience: 'highWind', bpm: 74, space: 0.58, brightness: 0.44 },
  },
  {
    id: 'antarctica',
    regionId: 'region_antarctica_glacier',
    order: 11,
    name: 'Антарктида — вершина',
    tagline: 'Ледник, торосы и полярное сияние',
    feature: 'glacier',
    roughness: 1.6,
    palette: { ground: '#E8F0F6', ground2: '#CFE0EC', rock: '#7A8A98', path: '#93AAC0', foliage: '#9AB4C8', accent: '#7AD8FF' },
    atmosphere: {
      skyTop: '#2A3E6A', skyBottom: '#C8DCEC', fog: '#C4D6E6', sun: '#EAF4FF', sunIntensity: 2.4,
      hemiSky: '#DDEBFF', hemiGround: '#5A6A7A', particle: 'snow', particleColor: '#FFFFFF',
    },
    skin: {
      background: '#DDE8F0', cellUnsolvedBg: '#F2F8FC', cellUnsolvedBorder: '#4A7A9E', cellSolvedBg: '#C4E4F4',
      cellSolvedBorder: '#2A6A94', cellLetterColor: '#10283C', cellIntersectionGlow: '#3AB4E8',
      vignette: 'rgba(40, 90, 140, 0.30)', fxColors: ['#FFFFFF', '#AEE6FF', '#7AD8FF', '#C9B8FF'], particle: 'snow', burst: 'frost',
      trayFrom: '#EAF2F8', trayTo: '#C6D8E6', trayBorder: '#2E5070',
    },
    audio: { root: 59, scale: LYDIAN_PENT, lead: 'glass', percussion: 'none', ambience: 'ice', bpm: 62, space: 0.78, brightness: 0.58 },
  },
];

export const BIOME_COUNT = BIOMES.length;

export function getBiomeByRegion(regionId: string | null | undefined): BiomeDef | null {
  if (!regionId) return null;
  return BIOMES.find((b) => b.regionId === regionId) ?? null;
}

export function getBiomeIndexByRegion(regionId: string | null | undefined): number {
  const b = getBiomeByRegion(regionId);
  return b ? b.order : 0;
}

/** Region order along the path (matches REGION_UNLOCK_LEVELS ladder). */
export const PATH_REGION_ORDER: string[] = BIOMES.map((b) => b.regionId);
