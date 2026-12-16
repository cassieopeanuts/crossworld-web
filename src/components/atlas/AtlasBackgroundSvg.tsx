import React from 'react';

/**
 * AtlasBackgroundSvg:
 * Hand-crafted vector cartography for CrossWorld "Illustrated Traveler's Atlas".
 * Features:
 * - Subtle graticule (latitude & longitude lines with antique degree notations)
 * - Soft watercolor landmasses for all continents (organic silhouettes)
 * - Vintage hand-drawn ink engravings:
 *   - Grand Compass Rose (Роза Ветров) in the Atlantic Ocean
 *   - Celestial Astrolabe / Wind Rose in the Pacific
 *   - Vintage three-masted Caravel (Каравелла первопроходцев)
 *   - Majestic Sea Leviathan / Whale in the Southern Sea
 *   - Sketched mountain peaks (▲▲▲ Rockies, Andes, Alps, Himalayas)
 *   - Sketched flora (boreal conifers, savanna acacias, desert dunes)
 *   - Ornate cartouche banner: TABULA MUNDI • ATLAS ITINERIS
 */
export const AtlasBackgroundSvg: React.FC = React.memo(() => {
  return (
    <svg
      viewBox="0 0 2200 1300"
      className="absolute inset-0 w-full h-full pointer-events-none select-none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        {/* Soft Vignette and Parchment Shading */}
        <radialGradient id="atlasParchmentVignette" cx="50%" cy="48%" r="65%">
          <stop offset="0%" stopColor="#FFFDF9" stopOpacity="0" />
          <stop offset="70%" stopColor="#8C7A6B" stopOpacity="0.04" />
          <stop offset="100%" stopColor="#5A4738" stopOpacity="0.12" />
        </radialGradient>

        {/* Vintage Ink Gradient */}
        <linearGradient id="inkGradient" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#C4934A" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#8C7A6B" stopOpacity="0.4" />
        </linearGradient>

        {/* Soft Watercolor Landmass Fill - Light & Dark adaptive */}
        <linearGradient id="landmassShadeLight" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#8C7A6B" stopOpacity="0.09" />
          <stop offset="100%" stopColor="#6E5D4E" stopOpacity="0.14" />
        </linearGradient>
      </defs>

      {/* ==================================================================== */}
      {/* 1. VINTAGE CARTOGRAPHIC BORDER & GRATICULE                           */}
      {/* ==================================================================== */}
      <g className="text-[#8C7A6B]/30 dark:text-[#A69B8D]/25">
        {/* Outer and Inner Decorative Margins */}
        <rect
          x="30"
          y="30"
          width="2140"
          height="1240"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeDasharray="12 4 4 4"
        />
        <rect
          x="44"
          y="44"
          width="2112"
          height="1212"
          fill="none"
          stroke="currentColor"
          strokeWidth="0.8"
        />

        {/* Corner Florets */}
        {/* Top-Left */}
        <path d="M 44 64 C 64 64 64 44 64 44" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="56" cy="56" r="3" fill="currentColor" fillOpacity="0.4" />
        {/* Top-Right */}
        <path d="M 2156 64 C 2136 64 2136 44 2136 44" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="2144" cy="56" r="3" fill="currentColor" fillOpacity="0.4" />
        {/* Bottom-Left */}
        <path d="M 44 1236 C 64 1236 64 1256 64 1256" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="56" cy="1244" r="3" fill="currentColor" fillOpacity="0.4" />
        {/* Bottom-Right */}
        <path d="M 2156 1236 C 2136 1236 2136 1256 2136 1256" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="2144" cy="1244" r="3" fill="currentColor" fillOpacity="0.4" />

        {/* Parallels (Latitude lines) */}
        {/* 60° N */}
        <path d="M 44 240 L 2156 240" fill="none" stroke="currentColor" strokeWidth="0.6" strokeDasharray="3 6" />
        <text x="52" y="236" className="text-[9px] font-serif tracking-widest opacity-60 fill-current">60° N</text>
        <text x="2120" y="236" className="text-[9px] font-serif tracking-widest opacity-60 fill-current">60° N</text>

        {/* 30° N (Tropic of Cancer) */}
        <path d="M 44 450 L 2156 450" fill="none" stroke="currentColor" strokeWidth="0.6" strokeDasharray="3 6" />
        <text x="52" y="446" className="text-[9px] font-serif tracking-widest opacity-60 fill-current">TROPICUS CANCRI • 30° N</text>

        {/* 0° Equator */}
        <path d="M 44 650 L 2156 650" fill="none" stroke="currentColor" strokeWidth="0.9" strokeDasharray="6 6" />
        <text x="52" y="645" className="text-[10px] font-serif font-bold tracking-widest opacity-70 fill-current">AEQUATOR • 0°</text>
        <text x="2070" y="645" className="text-[10px] font-serif font-bold tracking-widest opacity-70 fill-current">AEQUATOR</text>

        {/* 30° S (Tropic of Capricorn) */}
        <path d="M 44 850 L 2156 850" fill="none" stroke="currentColor" strokeWidth="0.6" strokeDasharray="3 6" />
        <text x="52" y="846" className="text-[9px] font-serif tracking-widest opacity-60 fill-current">TROPICUS CAPRICORNI • 30° S</text>

        {/* 60° S */}
        <path d="M 44 1050 L 2156 1050" fill="none" stroke="currentColor" strokeWidth="0.6" strokeDasharray="3 6" />
        <text x="52" y="1046" className="text-[9px] font-serif tracking-widest opacity-60 fill-current">60° S</text>
        <text x="2120" y="1046" className="text-[9px] font-serif tracking-widest opacity-60 fill-current">60° S</text>

        {/* Meridians (Longitude lines) */}
        {/* 120° W */}
        <path d="M 360 44 L 360 1256" fill="none" stroke="currentColor" strokeWidth="0.6" strokeDasharray="3 6" />
        <text x="364" y="58" className="text-[9px] font-serif tracking-widest opacity-60 fill-current">120° W</text>

        {/* 60° W */}
        <path d="M 720 44 L 720 1256" fill="none" stroke="currentColor" strokeWidth="0.6" strokeDasharray="3 6" />
        <text x="724" y="58" className="text-[9px] font-serif tracking-widest opacity-60 fill-current">60° W</text>

        {/* 0° Prime Meridian */}
        <path d="M 1080 44 L 1080 1256" fill="none" stroke="currentColor" strokeWidth="0.9" strokeDasharray="6 6" />
        <text x="1084" y="58" className="text-[10px] font-serif font-bold tracking-widest opacity-70 fill-current">MERIDIANUS 0°</text>

        {/* 60° E */}
        <path d="M 1440 44 L 1440 1256" fill="none" stroke="currentColor" strokeWidth="0.6" strokeDasharray="3 6" />
        <text x="1444" y="58" className="text-[9px] font-serif tracking-widest opacity-60 fill-current">60° E</text>

        {/* 120° E */}
        <path d="M 1800 44 L 1800 1256" fill="none" stroke="currentColor" strokeWidth="0.6" strokeDasharray="3 6" />
        <text x="1804" y="58" className="text-[9px] font-serif tracking-widest opacity-60 fill-current">120° E</text>
      </g>

      {/* ==================================================================== */}
      {/* 2. CONTINENTAL WATERCOLOR LANDMASSES (ORGANIC SILHOUETTES)            */}
      {/* ==================================================================== */}
      <g className="text-[#8C7A6B]/15 dark:text-[#C5B39A]/12 fill-current">
        {/* NORTH AMERICA */}
        <path
          d="M 180 160 C 230 140, 310 130, 380 160
             C 420 180, 490 170, 560 190
             C 610 210, 640 270, 620 330
             C 600 370, 530 380, 520 420
             C 510 470, 480 510, 430 530
             C 390 540, 360 500, 330 460
             C 300 420, 260 380, 220 340
             C 170 290, 150 210, 180 160 Z"
        />
        {/* Greenland / Northern Isles */}
        <path
          d="M 680 120 C 720 110, 770 120, 790 150
             C 800 180, 780 230, 750 250
             C 720 260, 670 220, 660 180
             C 650 140, 660 125, 680 120 Z"
        />

        {/* SOUTH AMERICA */}
        <path
          d="M 440 570 C 490 550, 570 560, 630 600
             C 700 640, 760 700, 730 780
             C 710 830, 640 880, 610 930
             C 580 980, 550 1040, 500 1060
             C 470 1070, 450 1030, 450 970
             C 440 900, 420 810, 410 740
             C 400 670, 400 610, 440 570 Z"
        />

        {/* EUROPE & SCANDINAVIA */}
        <path
          d="M 890 260 C 930 200, 1010 150, 1080 160
             C 1140 170, 1170 220, 1140 280
             C 1110 320, 1120 360, 1100 400
             C 1070 430, 1020 450, 960 450
             C 910 440, 870 390, 870 340
             C 870 300, 875 280, 890 260 Z"
        />
        {/* British Isles */}
        <path
          d="M 850 250 C 870 230, 885 245, 880 280
             C 870 310, 850 320, 840 300
             C 830 280, 840 260, 850 250 Z"
        />

        {/* AFRICA */}
        <path
          d="M 870 490 C 960 470, 1100 480, 1170 520
             C 1230 560, 1260 630, 1240 710
             C 1220 780, 1190 850, 1180 930
             C 1160 1010, 1110 1080, 1060 1100
             C 1020 1110, 980 1060, 970 990
             C 950 900, 920 860, 880 840
             C 820 810, 800 740, 800 680
             C 800 600, 820 520, 870 490 Z"
        />
        {/* Madagascar */}
        <path
          d="M 1250 880 C 1270 860, 1290 880, 1280 940
             C 1270 980, 1250 990, 1240 960
             C 1235 920, 1240 895, 1250 880 Z"
        />

        {/* ASIA & EURASIA */}
        <path
          d="M 1220 220 C 1320 160, 1500 150, 1680 180
             C 1820 210, 1960 260, 1940 370
             C 1920 440, 1850 510, 1780 570
             C 1720 620, 1640 680, 1560 660
             C 1480 640, 1450 570, 1400 560
             C 1330 550, 1290 600, 1240 560
             C 1190 520, 1180 430, 1190 350
             C 1200 280, 1170 240, 1220 220 Z"
        />
        {/* Indian Subcontinent */}
        <path
          d="M 1430 520 C 1470 510, 1520 540, 1530 600
             C 1535 650, 1490 720, 1460 740
             C 1440 730, 1420 660, 1410 610
             C 1405 560, 1410 530, 1430 520 Z"
        />
        {/* Japanese Archipelago */}
        <path
          d="M 1970 360 C 1990 350, 2020 380, 2000 440
             C 1990 480, 1960 510, 1950 480
             C 1945 440, 1955 380, 1970 360 Z"
        />

        {/* AUSTRALIA */}
        <path
          d="M 1720 780 C 1800 740, 1920 750, 1980 800
             C 2030 850, 2020 930, 1990 980
             C 1950 1020, 1860 1040, 1780 1010
             C 1710 980, 1680 910, 1690 850
             C 1695 810, 1705 790, 1720 780 Z"
        />

        {/* ANTARCTICA */}
        <path
          d="M 620 1200 C 850 1150, 1100 1140, 1350 1150
             C 1550 1160, 1750 1180, 1850 1230
             L 1850 1280 L 620 1280 Z"
        />
      </g>

      {/* Continent Etched Shorelines (Double ink contour) */}
      <g className="text-[#8C7A6B]/25 dark:text-[#C5B39A]/20 stroke-current fill-none stroke-[0.8]">
        {/* North America coastline */}
        <path
          d="M 185 165 C 232 145, 308 135, 376 163
             C 416 182, 485 173, 554 192
             C 602 211, 631 268, 612 325
             C 594 363, 528 373, 518 412
             C 508 459, 480 497, 432 518"
          strokeDasharray="2 3"
        />
        {/* South America coastline */}
        <path
          d="M 445 575 C 492 556, 568 565, 626 603
             C 693 641, 750 698, 722 774
             C 703 821, 636 869, 608 917
             C 580 964, 550 1021, 504 1041"
          strokeDasharray="2 3"
        />
        {/* Africa coastline */}
        <path
          d="M 875 496 C 961 477, 1095 486, 1162 524
             C 1219 562, 1248 629, 1229 705
             C 1210 772, 1182 838, 1172 915
             C 1153 991, 1106 1058, 1058 1077"
          strokeDasharray="2 3"
        />
        {/* Asia coastline */}
        <path
          d="M 1226 226 C 1322 168, 1495 158, 1668 187
             C 1802 216, 1937 264, 1918 369
             C 1899 436, 1832 503, 1765 561"
          strokeDasharray="2 3"
        />
      </g>

      {/* ==================================================================== */}
      {/* 3. VINTAGE ENGRAVINGS: COMPASS ROSE, SHIPS, LEVIATHAN, MOUNTAINS     */}
      {/* ==================================================================== */}

      {/* GRAND COMPASS ROSE (Mid-Atlantic: x=740, y=430) */}
      <g transform="translate(740, 430)" className="text-[#8C7A6B]/50 dark:text-[#C5B39A]/45">
        {/* Concentric rings */}
        <circle cx="0" cy="0" r="42" fill="none" stroke="currentColor" strokeWidth="0.8" />
        <circle cx="0" cy="0" r="38" fill="none" stroke="currentColor" strokeWidth="0.5" strokeDasharray="1 3" />
        <circle cx="0" cy="0" r="18" fill="none" stroke="currentColor" strokeWidth="0.8" />
        <circle cx="0" cy="0" r="4" fill="currentColor" />

        {/* 8-Pointed Star Points */}
        {/* North Pointer (With Fleur-de-lis) */}
        <polygon points="0,-46 4,-18 0,-14 -4,-18" fill="currentColor" />
        <polygon points="0,-46 -4,-18 0,-14" fill="currentColor" fillOpacity="0.4" />
        <path d="M 0 -48 L -3 -54 L 0 -58 L 3 -54 Z" fill="currentColor" />
        <text x="0" y="-62" textAnchor="middle" className="text-[11px] font-serif font-bold fill-current">N</text>

        {/* South Pointer */}
        <polygon points="0,46 4,18 0,14 -4,18" fill="currentColor" fillOpacity="0.4" />
        <polygon points="0,46 -4,18 0,14" fill="currentColor" />
        <text x="0" y="58" textAnchor="middle" className="text-[9px] font-serif font-bold fill-current">S</text>

        {/* East Pointer */}
        <polygon points="46,0 18,4 14,0 18,-4" fill="currentColor" />
        <polygon points="46,0 18,-4 14,0" fill="currentColor" fillOpacity="0.4" />
        <text x="56" y="3" textAnchor="middle" dominantBaseline="middle" className="text-[9px] font-serif font-bold fill-current">E</text>

        {/* West Pointer */}
        <polygon points="-46,0 -18,4 -14,0 -18,-4" fill="currentColor" fillOpacity="0.4" />
        <polygon points="-46,0 -18,-4 -14,0" fill="currentColor" />
        <text x="-56" y="3" textAnchor="middle" dominantBaseline="middle" className="text-[9px] font-serif font-bold fill-current">W</text>

        {/* Diagonal Pointers (NE, NW, SE, SW) */}
        <polygon points="26,-26 12,-4 9,-9 4,-12" fill="currentColor" fillOpacity="0.5" />
        <polygon points="-26,-26 -12,-4 -9,-9 -4,-12" fill="currentColor" fillOpacity="0.3" />
        <polygon points="26,26 12,4 9,9 4,12" fill="currentColor" fillOpacity="0.3" />
        <polygon points="-26,26 -12,4 -9,9 -4,12" fill="currentColor" fillOpacity="0.5" />

        {/* Radiant Rhumb Lines */}
        <line x1="0" y1="-46" x2="0" y2="-90" stroke="currentColor" strokeWidth="0.5" strokeDasharray="3 4" opacity="0.6" />
        <line x1="0" y1="46" x2="0" y2="90" stroke="currentColor" strokeWidth="0.5" strokeDasharray="3 4" opacity="0.6" />
        <line x1="46" y1="0" x2="90" y2="0" stroke="currentColor" strokeWidth="0.5" strokeDasharray="3 4" opacity="0.6" />
        <line x1="-46" y1="0" x2="-90" y2="0" stroke="currentColor" strokeWidth="0.5" strokeDasharray="3 4" opacity="0.6" />
      </g>

      {/* CELESTIAL ASTROLABE / WIND ROSE (North Pacific: x=1980, y=260) */}
      <g transform="translate(1980, 260)" className="text-[#8C7A6B]/40 dark:text-[#C5B39A]/35">
        <circle cx="0" cy="0" r="30" fill="none" stroke="currentColor" strokeWidth="0.8" />
        <circle cx="0" cy="0" r="26" fill="none" stroke="currentColor" strokeWidth="0.4" strokeDasharray="2 3" />
        <polygon points="0,-32 3,-10 0,-7 -3,-10" fill="currentColor" />
        <polygon points="0,32 3,10 0,7 -3,10" fill="currentColor" />
        <polygon points="32,0 10,3 7,0 10,-3" fill="currentColor" />
        <polygon points="-32,0 -10,3 -7,0 -10,-3" fill="currentColor" />
        <circle cx="0" cy="0" r="2.5" fill="currentColor" />
      </g>

      {/* VINTAGE THREE-MASTED CARAVEL (South Atlantic: x=750, y=780) */}
      <g transform="translate(750, 780)" className="text-[#8C7A6B]/55 dark:text-[#C5B39A]/45">
        {/* Wooden Hull */}
        <path
          d="M -24 10 C -18 16, 12 16, 22 10 L 26 2 L -20 2 Z"
          fill="currentColor"
          fillOpacity="0.4"
          stroke="currentColor"
          strokeWidth="0.9"
        />
        {/* Keel wave ripples */}
        <path d="M -30 14 Q -22 12 -14 14 Q -6 16 2 14 Q 10 12 18 14 Q 26 16 34 14" fill="none" stroke="currentColor" strokeWidth="0.7" />
        <path d="M -22 18 Q -16 17 -10 18 Q -4 19 2 18 Q 8 17 14 18" fill="none" stroke="currentColor" strokeWidth="0.5" opacity="0.6" />

        {/* Main Mast (Center) */}
        <line x1="0" y1="2" x2="0" y2="-26" stroke="currentColor" strokeWidth="1" />
        {/* Mainsail (billowing) */}
        <path d="M -12 -6 Q 0 -9 12 -6 Q 10 -20 0 -22 Q -10 -20 -12 -6 Z" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="0.8" />
        <path d="M -9 -14 L 9 -14" stroke="currentColor" strokeWidth="0.5" />
        {/* Flag on Main Mast */}
        <path d="M 0 -26 L 6 -24 L 0 -22 Z" fill="currentColor" />

        {/* Foremast (Left) */}
        <line x1="-12" y1="2" x2="-12" y2="-20" stroke="currentColor" strokeWidth="0.9" />
        <path d="M -18 -4 Q -12 -6 -6 -4 Q -7 -16 -12 -17 Q -17 -16 -18 -4 Z" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="0.7" />

        {/* Mizzenmast (Right) */}
        <line x1="12" y1="2" x2="12" y2="-18" stroke="currentColor" strokeWidth="0.8" />
        <path d="M 7 -2 Q 12 -4 17 -2 L 12 -15 Z" fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="0.7" />

        {/* Inscription under ship */}
        <text x="0" y="28" textAnchor="middle" className="text-[8px] font-serif italic tracking-wider fill-current opacity-70">Caravella</text>
      </g>

      {/* SEA LEVIATHAN / WHALE (South Pacific: x=240, y=880) */}
      <g transform="translate(240, 880)" className="text-[#8C7A6B]/45 dark:text-[#C5B39A]/35">
        {/* Coiling Sea Serpent Body */}
        <path
          d="M -30 6 Q -20 -10 -10 6 Q 0 16 10 0 Q 18 -12 28 -2 Q 32 4 28 8 Q 16 -4 8 8 Q -2 22 -14 10 Z"
          fill="currentColor"
          fillOpacity="0.3"
          stroke="currentColor"
          strokeWidth="0.8"
        />
        {/* Fluked tail */}
        <path d="M 28 -2 C 34 -8 40 -8 42 -2 C 38 0 34 2 30 6 C 34 8 38 8 40 12 C 34 10 30 6 28 -2 Z" fill="currentColor" stroke="currentColor" strokeWidth="0.7" />
        {/* Water spout & waves */}
        <path d="M -26 0 Q -28 -10 -25 -14 M -26 0 Q -24 -9 -20 -12" fill="none" stroke="currentColor" strokeWidth="0.6" />
        <path d="M -40 12 Q -30 8 -20 12 Q -10 16 0 12 Q 10 8 20 12 Q 30 16 40 12" fill="none" stroke="currentColor" strokeWidth="0.6" strokeDasharray="3 3" />
        <text x="0" y="24" textAnchor="middle" className="text-[7.5px] font-serif italic tracking-widest fill-current opacity-60">Mare Incognitum</text>
      </g>

      {/* MOUNTAIN PEAKS (▲▲▲ Hand-drawn ink hatching) */}
      <g className="text-[#8C7A6B]/50 dark:text-[#C5B39A]/40 stroke-current stroke-[0.8] fill-none">
        {/* Andes Range (along South American ridge: x=430..440, y=720..950) */}
        <g transform="translate(425, 750)">
          <polygon points="0,0 8,-16 16,0" fill="currentColor" fillOpacity="0.15" />
          <line x1="8" y1="-16" x2="8" y2="0" strokeWidth="0.5" />
          <polygon points="12,0 20,-20 28,0" fill="currentColor" fillOpacity="0.2" />
          <line x1="20" y1="-20" x2="20" y2="0" strokeWidth="0.5" />
          <polygon points="24,0 30,-14 36,0" fill="currentColor" fillOpacity="0.15" />
        </g>
        <g transform="translate(435, 840)">
          <polygon points="0,0 7,-15 14,0" fill="currentColor" fillOpacity="0.15" />
          <polygon points="10,0 18,-22 26,0" fill="currentColor" fillOpacity="0.2" />
          <line x1="18" y1="-22" x2="18" y2="0" strokeWidth="0.5" />
          <polygon points="22,0 28,-14 34,0" fill="currentColor" fillOpacity="0.15" />
        </g>

        {/* Rocky Mountains (North America: x=310, y=280) */}
        <g transform="translate(310, 270)">
          <polygon points="0,0 8,-16 16,0" fill="currentColor" fillOpacity="0.15" />
          <polygon points="12,0 20,-22 28,0" fill="currentColor" fillOpacity="0.2" />
          <polygon points="24,0 30,-14 36,0" fill="currentColor" fillOpacity="0.15" />
        </g>

        {/* Alps (Europe: x=1020, y=340) */}
        <g transform="translate(1010, 335)">
          <polygon points="0,0 6,-14 12,0" fill="currentColor" fillOpacity="0.15" />
          <polygon points="8,0 15,-18 22,0" fill="currentColor" fillOpacity="0.2" />
          <polygon points="18,0 24,-12 30,0" fill="currentColor" fillOpacity="0.15" />
        </g>

        {/* Himalayas (Asia: x=1510, y=470) */}
        <g transform="translate(1500, 460)">
          <polygon points="0,0 10,-20 20,0" fill="currentColor" fillOpacity="0.18" />
          <polygon points="16,0 26,-26 36,0" fill="currentColor" fillOpacity="0.25" />
          <line x1="26" y1="-26" x2="26" y2="0" strokeWidth="0.6" />
          <polygon points="32,0 42,-22 52,0" fill="currentColor" fillOpacity="0.18" />
        </g>
      </g>

      {/* FLORA & LANDSCAPE ACCENTS (Trees, dunes) */}
      <g className="text-[#8C7A6B]/45 dark:text-[#C5B39A]/35 stroke-current stroke-[0.8] fill-none">
        {/* Boreal Conifers in Scandinavia / Siberia (x=1120, y=190) */}
        <g transform="translate(1120, 185)">
          <path d="M 0 0 L 0 -12 M -4 -4 L 0 -8 L 4 -4 M -3 -8 L 0 -11 L 3 -8" />
          <path d="M 12 2 L 12 -10 M 8 -2 L 12 -6 L 16 -2 M 9 -6 L 12 -9 L 15 -6" />
        </g>

        {/* Sahara Desert Dunes & Little Pyramid (x=880, y=600) */}
        <g transform="translate(870, 595)">
          <path d="M 0 8 Q 12 0 24 8 Q 36 0 48 8" strokeDasharray="2 3" />
          {/* Miniature Pyramid */}
          <polygon points="54,8 64,-6 74,8" fill="currentColor" fillOpacity="0.2" />
          <line x1="64" y1="-6" x2="64" y2="8" strokeWidth="0.5" />
        </g>
      </g>

      {/* TOP VINTAGE CARTOUCHE BANNER (x=1100, y=85) */}
      <g transform="translate(1100, 80)" className="text-[#8C7A6B]/60 dark:text-[#C5B39A]/50">
        {/* Banner Frame */}
        <path
          d="M -160 0 L 160 0 C 180 0, 190 14, 180 24 C 170 34, 150 28, 140 28 L -140 28 C -150 28, -170 34, -180 24 C -190 14, -180 0, -160 0 Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="0.9"
        />
        <text
          x="0"
          y="18"
          textAnchor="middle"
          className="text-[11px] font-serif font-bold tracking-[0.25em] fill-current"
        >
          ORBIS TERRARUM • TABULA ITINERIS
        </text>
      </g>
    </svg>
  );
});
