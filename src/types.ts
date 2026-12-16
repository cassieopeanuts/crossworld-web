export type Direction = 'H' | 'V';

export type WordTier = 1 | 2 | 3 | 4 | 5 | 6;

export type Category = 
  | 'science' 
  | 'geography' 
  | 'history' 
  | 'cinema' 
  | 'tech' 
  | 'nature' 
  | 'personal' 
  | 'general';

export interface CrosswordWord {
  id: string;
  clue: string;
  answer: string; // Always UPPERCASE
  category: Category;
  author: string;
  startX: number;
  startY: number;
  direction: Direction;
  solved: boolean;
  solvedCount: number;
  createdAt: number;
  isPersonal?: boolean;
  tier?: WordTier;
  level?: number;
  length?: number;
  isSolved?: boolean;
}

export interface GridCell {
  x: number;
  y: number;
  char: string;
  wordIds: string[];
  solved: boolean;
  userRevealedChars?: boolean;
}

export interface CameraState {
  x: number; // world x of screen center
  y: number; // world y of screen center
  zoom: number; // scale factor: cell size = BASE_CELL_SIZE * zoom
}

export interface CrosswordStats {
  totalWords: number;
  solvedWords: number;
  totalLetters: number;
  uniqueIntersections: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}
