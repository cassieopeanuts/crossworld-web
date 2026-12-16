export interface ContinentalRegion {
  id: string;
  name: string;
  continentName: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  color: string;           // Primary biome color (as in reference Image 1)
  glowColor: string;       // Highlight aura
  lat: number;            // -90 to +90
  lon: number;            // -180 to +180
  sphereCenter: [number, number, number]; // Normalized [x, y, z] on unit sphere
  radiusDeg: number;      // Approximate radius on sphere in degrees for raycasting
  wordsCount: number;     // Hundreds of words in this region
  categoryFocus: string;  // Primary dictionary category
  description: string;
  unlockedByDefault: boolean;
}

// Convert (lat, lon) in degrees to Three.js SphereGeometry 3D unit sphere vector (Y is Up)
export function latLonToSphere(lat: number, lon: number): [number, number, number] {
  const latRad = (lat * Math.PI) / 180;
  const lonRad = (lon * Math.PI) / 180;

  const x = Math.cos(latRad) * Math.cos(lonRad);
  const y = Math.sin(latRad);
  const z = -Math.cos(latRad) * Math.sin(lonRad);

  const len = Math.sqrt(x * x + y * y + z * z) || 1.0;
  return [
    Number((x / len).toFixed(5)),
    Number((y / len).toFixed(5)),
    Number((z / len).toFixed(5)),
  ];
}

// 12 Major Continental Mega-Regions with hundreds of words each
export const CONTINENTAL_REGIONS: ContinentalRegion[] = [
  // --- АФРИКА (Africa - Image 1 inspiration) ---
  {
    id: 'region_africa_cradle',
    name: 'Великая Саванна Колыбели',
    continentName: 'Африка',
    difficulty: 1,
    color: '#eab308', // Amber / Gold
    glowColor: '#fde047',
    lat: 5,
    lon: 22,
    sphereCenter: latLonToSphere(5, 22),
    radiusDeg: 24,
    wordsCount: 519,
    categoryFocus: 'general',
    description: 'Земли первых открытий и базовых понятий. Отправная точка каждого исследователя.',
    unlockedByDefault: true,
  },
  {
    id: 'region_africa_sahara',
    name: 'Сахара Древней Мудрости',
    continentName: 'Африка',
    difficulty: 2,
    color: '#f97316', // Orange / Sand
    glowColor: '#fdba74',
    lat: 23,
    lon: 13,
    sphereCenter: latLonToSphere(23, 13),
    radiusDeg: 22,
    wordsCount: 530,
    categoryFocus: 'history',
    description: 'Бескрайние барханы забытых знаний, старинных рукописей и пирамид мысли.',
    unlockedByDefault: true,
  },
  {
    id: 'region_africa_cape',
    name: 'Берег Первооткрывателей',
    continentName: 'Африка',
    difficulty: 3,
    color: '#ec4899', // Pink / Coral (like in Image 1)
    glowColor: '#f472b6',
    lat: -25,
    lon: 25,
    sphereCenter: latLonToSphere(-25, 25),
    radiusDeg: 20,
    wordsCount: 510,
    categoryFocus: 'geography',
    description: 'Бурные океанские мысы, навигационные термины и тайны великих экспедиций.',
    unlockedByDefault: false,
  },

  // --- ЕВРАЗИЯ (Eurasia - Europe & Asia) ---
  {
    id: 'region_europe_mediterranean',
    name: 'Средиземноморский Архипелаг',
    continentName: 'Европа',
    difficulty: 1,
    color: '#06b6d4', // Cyan / Mediterranean Blue
    glowColor: '#67e8f9',
    lat: 40,
    lon: 15,
    sphereCenter: latLonToSphere(40, 15),
    radiusDeg: 18,
    wordsCount: 549,
    categoryFocus: 'history',
    description: 'Колыбель античной философии, театра, архитектуры и классической литературы.',
    unlockedByDefault: true,
  },
  {
    id: 'region_europe_boreal',
    name: 'Скандинавские Фьорды',
    continentName: 'Европа',
    difficulty: 4,
    color: '#3b82f6', // Sapphire Blue
    glowColor: '#93c5fd',
    lat: 62,
    lon: 18,
    sphereCenter: latLonToSphere(62, 18),
    radiusDeg: 20,
    wordsCount: 540,
    categoryFocus: 'science',
    description: 'Суровые северные берега, точные науки, инженерная мысль и ледяные тайны.',
    unlockedByDefault: false,
  },
  {
    id: 'region_asia_silkroad',
    name: 'Шелковый Путь Знаний',
    continentName: 'Азия',
    difficulty: 2,
    color: '#84cc16', // Lime / Steppe
    glowColor: '#bef264',
    lat: 42,
    lon: 68,
    sphereCenter: latLonToSphere(42, 68),
    radiusDeg: 26,
    wordsCount: 557,
    categoryFocus: 'general',
    description: 'Перекресток культур, караваны мудрецов, астрономия и древние ремесла.',
    unlockedByDefault: false,
  },
  {
    id: 'region_asia_orient',
    name: 'Императорские Долины',
    continentName: 'Азия',
    difficulty: 3,
    color: '#10b981', // Jade Green
    glowColor: '#6ee7b7',
    lat: 34,
    lon: 108,
    sphereCenter: latLonToSphere(34, 108),
    radiusDeg: 25,
    wordsCount: 550,
    categoryFocus: 'nature',
    description: 'Бамбуковые рощи, поэзия, созерцание природы и многовековые трактаты.',
    unlockedByDefault: false,
  },

  // --- АМЕРИКА (Americas) ---
  {
    id: 'region_america_pacific',
    name: 'Каньон Инноваций',
    continentName: 'Северная Америка',
    difficulty: 3,
    color: '#8b5cf6', // Violet
    glowColor: '#c4b5fd',
    lat: 42,
    lon: -105,
    sphereCenter: latLonToSphere(42, -105),
    radiusDeg: 26,
    wordsCount: 570,
    categoryFocus: 'tech',
    description: 'Кремниевые горизонты, кибернетика, освоение космоса и современные открытия.',
    unlockedByDefault: false,
  },
  {
    id: 'region_america_amazon',
    name: 'Амазонская Сельва',
    continentName: 'Южная Америка',
    difficulty: 2,
    color: '#15803d', // Deep Rainforest Green
    glowColor: '#4ade80',
    lat: -5,
    lon: -60,
    sphereCenter: latLonToSphere(-5, -60),
    radiusDeg: 24,
    wordsCount: 530,
    categoryFocus: 'nature',
    description: 'Зеленый океан планеты: богатейшая фауна, экзотические растения и биомы Земли.',
    unlockedByDefault: false,
  },
  {
    id: 'region_america_andes',
    name: 'Андийский Хребет',
    continentName: 'Южная Америка',
    difficulty: 4,
    color: '#b91c1c', // Crimson Ruby
    glowColor: '#f87171',
    lat: -22,
    lon: -68,
    sphereCenter: latLonToSphere(-22, -68),
    radiusDeg: 22,
    wordsCount: 520,
    categoryFocus: 'geography',
    description: 'Горные вершины, цитадели инков, геодезия и загадки заоблачных высот.',
    unlockedByDefault: false,
  },

  // --- АВСТРАЛИЯ И ОКЕАНИЯ (Australia & Oceania - Image 2 inspiration) ---
  {
    id: 'region_australia_outback',
    name: 'Континент Рифов и Буша',
    continentName: 'Австралия',
    difficulty: 3,
    color: '#d97706', // Sandstone / Ochre
    glowColor: '#fbbf24',
    lat: -25,
    lon: 135,
    sphereCenter: latLonToSphere(-25, 135),
    radiusDeg: 24,
    wordsCount: 520,
    categoryFocus: 'nature',
    description: 'Уникальный изолированный мир, коралловые атоллы, реликтовая фауна и легенды времен сновидений.',
    unlockedByDefault: false,
  },

  // --- ОКЕАН ЗНАНИЙ (Всемирный океан) ---
  {
    id: 'region_antarctica_glacier',
    name: 'Океан Знаний',
    continentName: 'Всемирный Океан',
    difficulty: 5,
    color: '#0284c7',
    glowColor: '#38bdf8',
    lat: -28,
    lon: 80,
    sphereCenter: latLonToSphere(-28, 80),
    radiusDeg: 28,
    wordsCount: 600,
    categoryFocus: 'science',
    description: 'Великие морские глубины, тайны затонувших цивилизаций и всемирная библиотека знаний.',
    unlockedByDefault: false,
  },
];
