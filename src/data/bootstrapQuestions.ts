import { Category, WordTier } from '../types';

export interface RawQuestion {
  id?: string | number;
  clue: string;
  answer: string;
  category: Category;
  author: string;
  isPersonal?: boolean;
  tier?: WordTier;
  length?: number;
}

// Lazy cache to decouple questions.json from the production client JS bundle
let cachedQuestions: RawQuestion[] | null = null;

export function getBootstrapQuestions(): RawQuestion[] {
  if (!cachedQuestions) {
    try {
      const getReq = new Function('return typeof require !== "undefined" ? require : null;');
      const req = getReq();
      if (req) {
        const path = req('path');
        const fs = req('fs');
        const cwd = (globalThis as any).process?.cwd ? (globalThis as any).process.cwd() : '.';
        const jsonPath = path.resolve(cwd, 'src/data/questions.json');
        if (fs.existsSync(jsonPath)) {
          cachedQuestions = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as RawQuestion[];
        }
      }
    } catch {
      cachedQuestions = [];
    }
    if (!cachedQuestions) {
      cachedQuestions = [];
    }
  }
  return [...cachedQuestions];
}

export const ALL_QUESTIONS: RawQuestion[] = [];
