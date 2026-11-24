import { describe, expect, it } from 'vitest';
import { act, botBet, botMove, createTournament, dealerStep, dealRound, heroSeat, resolveInsurance, seatNet, type TTable } from './tournament';

const RULES = { h17: true, surrender: true, das: true };

function playRound(t: TTable, roundsLeft: number): TTable {
  const bets = t.seats.map((_, i) => botBet(t, i, roundsLeft));
  const before = t.seats.map((s) => s.bankroll);
  t = dealRound(t, bets);
  if (t.phase === 'insurance') t = resolveInsurance(t, false);
  let guard = 0;
  while (t.phase === 'players') {
    t = act(t, botMove(t));
    if (++guard > 200) throw new Error('player phase stalled');
  }
  while (t.phase === 'dealer') {
    t = dealerStep(t);
    if (++guard > 400) throw new Error('dealer phase stalled');
  }
  expect(t.phase).toBe('done');
  t.seats.forEach((s, i) => {
    expect(s.bankroll).toBeGreaterThanOrEqual(0);
    expect(s.bankroll).toBeCloseTo(before[i] + seatNet(s), 6);
  });
  return t;
}

describe('blackjack tournament engine', () => {
  it('plays thousands of rounds without stalling and keeps bankrolls consistent', () => {
    for (let game = 0; game < 60; game++) {
      let t = createTournament(RULES, [
        { name: 'A', level: 'easy' },
        { name: 'B', level: 'medium' },
        { name: 'C', level: 'hard' },
      ], 1000);
      for (let r = 0; r < 40; r++) {
        if (t.seats.every((s) => s.out)) break;
        t = playRound(t, 40 - r);
      }
    }
  });

  it('puts the hero in a middle seat', () => {
    const t = createTournament(RULES, [{ name: 'A', level: 'easy' }, { name: 'B', level: 'easy' }], 500);
    expect(heroSeat(t)).toBe(1);
  });

  it('perfect-strategy bots lose less than gut-feel bots over many hands', () => {
    let easy = 0;
    let hard = 0;
    let t = createTournament(RULES, [{ name: 'E', level: 'easy' }, { name: 'H', level: 'hard' }], 1e9, 10, 10);
    for (let r = 0; r < 20000; r++) {
      const bets = t.seats.map(() => 10);
      t = dealRound(t, bets);
      if (t.phase === 'insurance') t = resolveInsurance(t, false);
      while (t.phase === 'players') t = act(t, botMove(t));
      while (t.phase === 'dealer') t = dealerStep(t);
      easy += seatNet(t.seats.find((s) => s.name === 'E')!);
      hard += seatNet(t.seats.find((s) => s.name === 'H')!);
    }
    expect(hard).toBeGreaterThan(easy);
  });
});
