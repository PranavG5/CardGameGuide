import { describe, expect, it } from 'vitest';
import { botActionAt, type BotLevel } from './ai';
import { apply, createTable, startHand, type TableState } from './table';

// Between hands every chip is in someone's stack.
const total = (t: TableState) => t.seats.reduce((a, s) => a + s.stack, 0);

describe('knockout Hold\'em games (Play mode)', () => {
  for (const level of ['easy', 'medium', 'hard'] as BotLevel[]) {
    it(`${level} bots: busted players stay out, chips are conserved, the game ends`, () => {
      let t = createTable(100, 1, 2, {
        bots: [
          { name: 'A', style: 'loose' },
          { name: 'B', style: 'tight' },
          { name: 'C', style: 'aggressive' },
        ],
        reloadBots: false,
      });
      const chips = total(t);
      let hands = 0;
      while (t.seats.filter((s) => s.stack > 0).length > 1 && hands < 400) {
        // blinds double every 10 hands, like Play mode
        const sb = 2 ** Math.floor(hands / 10);
        t = startHand({ ...t, sb, bb: sb * 2 });
        hands++;
        let guard = 0;
        while (!t.over) {
          t = apply(t, botActionAt(t, t.toAct, level));
          if (++guard > 500) throw new Error('hand stalled');
        }
        expect(total(t)).toBe(chips);
        for (const s of t.seats) expect(s.stack).toBeGreaterThanOrEqual(0);
      }
      // escalating blinds force a winner well before the cap
      expect(t.seats.filter((s) => s.stack > 0).length).toBe(1);
    });
  }
});
