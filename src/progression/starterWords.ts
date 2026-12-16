export interface StarterWord {
  answer: string;
  length: number;
  clue: string;
  category?: string;
  author?: string;
}

/**
 * Curated list of ultra-popular, universally known 3–4 letter Russian words
 * for FTUE (First Time User Experience) and Genesis Crossword generation.
 * All entries adhere to:
 * - Length strictly 3 or 4
 * - Uppercase Cyrillic (no Latin, no Ё)
 * - Complete, unambiguous clues >= 10 characters ending with punctuation
 */
export const STARTER_WORD_POOL: StarterWord[] = [
  { answer: 'МИР', length: 3, clue: 'Состояние спокойствия и отсутствие войны; вселенная.', category: 'general', author: 'Русская_Энциклопедия' },
  { answer: 'КОТ', length: 3, clue: 'Домашнее пушистое млекопитающее семейства кошачьих.', category: 'nature', author: 'Русская_Энциклопедия' },
  { answer: 'ДОМ', length: 3, clue: 'Жилое здание, строение, а также семья, домашний очаг.', category: 'general', author: 'Русская_Энциклопедия' },
  { answer: 'ЛЕС', length: 3, clue: 'Пространство, заросшее множеством деревьев.', category: 'nature', author: 'Русская_Энциклопедия' },
  { answer: 'РЕКА', length: 4, clue: 'Постоянный водный поток значительных размеров.', category: 'geography', author: 'Русская_Энциклопедия' },
  { answer: 'ЗИМА', length: 4, clue: 'Самое холодное время года между осенью и весной.', category: 'nature', author: 'Русская_Энциклопедия' },
  { answer: 'НЕБО', length: 4, clue: 'Видимое над Землей воздушное пространство.', category: 'science', author: 'Русская_Энциклопедия' },
  { answer: 'ЛУЧ', length: 3, clue: 'Узкая полоса света, исходящая от источника.', category: 'science', author: 'Русская_Энциклопедия' },
  { answer: 'РОЗА', length: 4, clue: 'Красивый декоративный цветок с шипами на стебле.', category: 'nature', author: 'Русская_Энциклопедия' },
  { answer: 'ПОЛЕ', length: 4, clue: 'Безлесный равнинный участок земли, используемый под посевы.', category: 'geography', author: 'Русская_Энциклопедия' },
  { answer: 'ЛЕТО', length: 4, clue: 'Самое теплое время года между весной и осенью.', category: 'nature', author: 'Русская_Энциклопедия' },
  { answer: 'ЗВУК', length: 4, clue: 'Физическое явление, воспринимаемое слухом колебание воздуха.', category: 'science', author: 'Русская_Энциклопедия' },
  { answer: 'ГОРА', length: 4, clue: 'Значительное возвышение, поднимающееся над окружающей местностью.', category: 'geography', author: 'Русская_Энциклопедия' },
  { answer: 'СВЕТ', length: 4, clue: 'Лучистая энергия, делающая мир видимым для глаз.', category: 'science', author: 'Русская_Энциклопедия' },
  { answer: 'МОСТ', length: 4, clue: 'Искусственное сооружение, возведенное через реку или препятствие.', category: 'tech', author: 'Русская_Энциклопедия' },
];

export const STARTER_WORDS = STARTER_WORD_POOL;
