import React from 'react';

export interface BiomeIconProps {
  regionId: string;
  className?: string;
  size?: number;
}

export const BiomeIcon: React.FC<BiomeIconProps> = ({ regionId, className = '', size = 24 }) => {
  switch (regionId) {
    case 'region_america_pacific':
      // Redwoods / Canyon
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3L6 14h4l-3 7h10l-3-7h4L12 3z" fill="currentColor" fillOpacity="0.2" />
        </svg>
      );
    case 'region_america_amazon':
      // Jungle Monstera / Palm Leaf
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" fill="currentColor" fillOpacity="0.2" />
          <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
        </svg>
      );
    case 'region_america_andes':
      // Mountain Peaks
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m8 3 4 8 5-5 5 15H2L8 3z" fill="currentColor" fillOpacity="0.2" />
          <path d="M4.14 15h15.72" />
        </svg>
      );
    case 'region_europe_boreal':
      // Pine Trees / Fjord
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="m12 2-5 7h3l-4 6h4l-3 6h10l-3-6h4l-4-6h3l-5-7z" fill="currentColor" fillOpacity="0.2" />
        </svg>
      );
    case 'region_europe_mediterranean':
      // Olive Branch / Laurel
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 21a9 9 0 0 0 9-9 9 9 0 0 0-9-9 9 9 0 0 0-9 9 9 9 0 0 0 9 9Z" fill="currentColor" fillOpacity="0.1" />
          <path d="M12 7v10" />
          <path d="M8 10c2-1 4-1 4 0" />
          <path d="M12 14c0-1 2-1 4 0" />
        </svg>
      );
    case 'region_africa_sahara':
      // Sun & Pyramid / Dunes
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="7" r="4" fill="currentColor" fillOpacity="0.2" />
          <path d="M2 20h20L15 11l-3 4-2-2-8 7z" fill="currentColor" fillOpacity="0.15" />
        </svg>
      );
    case 'region_africa_cradle':
      // Acacia / Sun
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 22v-8m0 0c-3-2-7-1-8-5 3-1 6 0 8 2m0-2c3-2 7-1 8-5-3-1-6 0-8 2" />
          <circle cx="12" cy="7" r="2" fill="currentColor" fillOpacity="0.3" />
        </svg>
      );
    case 'region_africa_cape':
      // Lighthouse / Compass
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 22h6m-4-7h2m-3-7h4L15 3H9l1 5zm-1 0 2 14m4-14-2 14" />
        </svg>
      );
    case 'region_asia_silkroad':
      // Lantern / Silk Caravan
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2v3m0 14v3" />
          <rect x="7" y="5" width="10" height="14" rx="3" fill="currentColor" fillOpacity="0.2" />
          <path d="M7 9h10m-10 6h10" />
        </svg>
      );
    case 'region_asia_orient':
      // Pagoda / Temple
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 10c3-1 7-2 10-2s7 1 10 2l-3-4H5L2 10z" fill="currentColor" fillOpacity="0.2" />
          <path d="M4 18c3-1 5-2 8-2s5 1 8 2l-2-4H6l-2 4z" fill="currentColor" fillOpacity="0.2" />
          <path d="M12 4v4m-5 6v4m10-4v4" />
        </svg>
      );
    case 'region_australia_outback':
      // Sunburst / Boomerang
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="4" fill="currentColor" fillOpacity="0.2" />
          <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41m14.14-14.14l-1.41 1.41" />
        </svg>
      );
    case 'region_antarctica_glacier':
      // Oceanic Waves / Ocean of Knowledge
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
          <path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
          <path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
        </svg>
      );
    default:
      return null;
  }
};
