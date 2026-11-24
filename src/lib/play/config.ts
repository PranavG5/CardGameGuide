/*
 * Settings chosen on the Play setup screen. They travel in the URL so a game
 * link always works (refresh, share, back button) and nothing needs saving.
 */

export type PlayGame = 'holdem' | 'blackjack';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type Length = 'quick' | 'standard' | 'long';
export type Speed = 'relaxed' | 'fast';

export interface PlayConfig {
  game: PlayGame;
  difficulty: Difficulty;
  length: Length;
  opponents: number;
  /** After a hand you lose, show what went wrong. */
  explain: boolean;
  /** Show the coach's suggestion on your turn. */
  tips: boolean;
  /** Pop up a quick note when you make a mistake. */
  flag: boolean;
  speed: Speed;
}

export const DEFAULTS: Record<PlayGame, PlayConfig> = {
  holdem: { game: 'holdem', difficulty: 'medium', length: 'quick', opponents: 5, explain: true, tips: false, flag: false, speed: 'relaxed' },
  blackjack: { game: 'blackjack', difficulty: 'medium', length: 'quick', opponents: 3, explain: true, tips: false, flag: false, speed: 'relaxed' },
};

export const MAX_OPPONENTS: Record<PlayGame, number> = { holdem: 5, blackjack: 4 };

export const DIFFICULTY_INFO: Record<Difficulty, { name: string; holdem: string; blackjack: string }> = {
  easy: {
    name: 'Easy',
    holdem: 'Bots call too much and rarely raise. Bet your good hands and they pay you.',
    blackjack: 'Bots play by gut feel and bet randomly. Basic strategy should beat them.',
  },
  medium: {
    name: 'Medium',
    holdem: 'A mixed table: tight, loose, aggressive and passive players.',
    blackjack: 'Bots know the chart but slip on the awkward hands.',
  },
  hard: {
    name: 'Hard',
    holdem: 'Tight-aggressive regulars who fold weak hands, raise strong ones, and bluff the river.',
    blackjack: 'Perfect basic strategy, and they bet big to catch up near the end.',
  },
};

export const LENGTH_INFO: Record<PlayGame, Record<Length, { name: string; desc: string }>> = {
  holdem: {
    quick: { name: 'Quick', desc: 'About 10 minutes. 50 big blinds each, blinds double every 6 hands, 30 hands max.' },
    standard: { name: 'Standard', desc: '100 big blinds each, blinds double every 10 hands, 60 hands max.' },
    long: { name: 'Last one standing', desc: '100 big blinds, blinds rise every 15 hands, play until one player has every chip.' },
  },
  blackjack: {
    quick: { name: 'Quick', desc: '10 rounds. Everyone starts with $1,000.' },
    standard: { name: 'Standard', desc: '25 rounds. Everyone starts with $1,000.' },
    long: { name: 'Long', desc: '50 rounds. Everyone starts with $1,000.' },
  },
};

export const BJ_ROUNDS: Record<Length, number> = { quick: 10, standard: 25, long: 50 };
export const HOLDEM_FORMAT: Record<Length, { bigBlinds: number; every: number; maxHands: number }> = {
  quick: { bigBlinds: 50, every: 6, maxHands: 30 },
  standard: { bigBlinds: 100, every: 10, maxHands: 60 },
  long: { bigBlinds: 100, every: 15, maxHands: Infinity },
};

const pick = <T extends string>(v: string | null, ok: readonly T[], d: T): T => (v && (ok as readonly string[]).includes(v) ? (v as T) : d);

export function configFromParams(game: PlayGame, p: URLSearchParams): PlayConfig {
  const d = DEFAULTS[game];
  const n = Number(p.get('n'));
  return {
    game,
    difficulty: pick(p.get('d'), ['easy', 'medium', 'hard'] as const, d.difficulty),
    length: pick(p.get('len'), ['quick', 'standard', 'long'] as const, d.length),
    opponents: Number.isInteger(n) && n >= 1 && n <= MAX_OPPONENTS[game] ? n : d.opponents,
    explain: p.has('explain') ? p.get('explain') === '1' : d.explain,
    tips: p.has('tips') ? p.get('tips') === '1' : d.tips,
    flag: p.has('flag') ? p.get('flag') === '1' : d.flag,
    speed: pick(p.get('speed'), ['relaxed', 'fast'] as const, d.speed),
  };
}

export function configToQuery(c: PlayConfig): string {
  const q = new URLSearchParams({
    d: c.difficulty,
    len: c.length,
    n: String(c.opponents),
    explain: c.explain ? '1' : '0',
    tips: c.tips ? '1' : '0',
    flag: c.flag ? '1' : '0',
    speed: c.speed,
  });
  return q.toString();
}

export const gamePath = (c: PlayConfig) => `/play/${c.game}?${configToQuery(c)}`;

const KEY = 'cardgameguide:play-config';

/** Last settings used, so "Quick game" and the setup screen remember your choices. */
export function loadLast(game: PlayGame): PlayConfig {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Record<PlayGame, Partial<PlayConfig>>>;
    return { ...DEFAULTS[game], ...all[game], game };
  } catch {
    return DEFAULTS[game];
  }
}

export function saveLast(c: PlayConfig) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    all[c.game] = c;
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable: settings just won't be remembered */
  }
}

export const BOT_NAMES = ['Ava', 'Ben', 'Cleo', 'Dev', 'Eli', 'Fay', 'Gus', 'Hana', 'Ivo', 'Jade', 'Kai', 'Lena', 'Milo', 'Nia', 'Omar', 'Pia'];
