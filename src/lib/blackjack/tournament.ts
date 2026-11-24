import { type Card, makeDeck, pick, shuffle } from '../cards';
import { bjValue, handTotal, isBlackjack } from './hand';
import { advise, type Move, type Rules } from './strategy';

/*
 * Multi-seat blackjack: you and a few bots play against one dealer.
 * Used by the blackjack tournament in Play mode: everyone starts with the
 * same bankroll, and whoever has the most money after the last round wins.
 */

export type BotLevel = 'easy' | 'medium' | 'hard';
export type Result = 'win' | 'lose' | 'push' | 'blackjack' | 'surrender' | 'bust';

export interface THand {
  cards: Card[];
  bet: number;
  done: boolean;
  doubled: boolean;
  surrendered: boolean;
  fromSplit: boolean;
  splitAces: boolean;
  result?: Result;
  net?: number;
}

export interface TSeat {
  name: string;
  isHero: boolean;
  level: BotLevel;
  bankroll: number;
  hands: THand[];
  active: number;
  /** Out of the tournament (can't cover the minimum bet). */
  out: boolean;
  /** Short note about the last thing this seat did, for the table display. */
  note: string;
}

export type TPhase = 'betting' | 'insurance' | 'players' | 'dealer' | 'done';

export interface TTable {
  rules: Rules;
  shoe: Card[];
  cutAt: number;
  dealer: Card[];
  holeRevealed: boolean;
  seats: TSeat[];
  /** Seat whose turn it is, or -1. */
  turn: number;
  phase: TPhase;
  round: number;
  heroInsurance: number;
  heroInsuranceNet: number;
  minBet: number;
  maxBet: number;
}

const DECKS = 6;

const clone = (t: TTable): TTable => ({
  ...t,
  shoe: t.shoe.slice(),
  dealer: t.dealer.slice(),
  seats: t.seats.map((s) => ({ ...s, hands: s.hands.map((h) => ({ ...h, cards: h.cards.slice() })) })),
});

export function createTournament(rules: Rules, bots: { name: string; level: BotLevel }[], bankroll: number, minBet = 10, maxBet = 500): TTable {
  const shoe = shuffle(makeDeck(DECKS));
  const seats: TSeat[] = [
    ...bots.slice(0, Math.ceil(bots.length / 2)).map((b) => seat(b.name, false, b.level, bankroll)),
    seat('You', true, 'hard', bankroll),
    ...bots.slice(Math.ceil(bots.length / 2)).map((b) => seat(b.name, false, b.level, bankroll)),
  ];
  return { rules, shoe, cutAt: Math.floor(shoe.length * 0.25), dealer: [], holeRevealed: false, seats, turn: -1, phase: 'betting', round: 0, heroInsurance: 0, heroInsuranceNet: 0, minBet, maxBet };
}

function seat(name: string, isHero: boolean, level: BotLevel, bankroll: number): TSeat {
  return { name, isHero, level, bankroll, hands: [], active: 0, out: false, note: '' };
}

export const heroSeat = (t: TTable) => t.seats.findIndex((s) => s.isHero);

const draw = (t: TTable) => t.shoe.pop()!;

/** Deal a round. `bets[i]` is seat i's wager (0 sits the round out). */
export function dealRound(prev: TTable, bets: number[]): TTable {
  const t = clone(prev);
  if (t.shoe.length <= t.cutAt) t.shoe = shuffle(makeDeck(DECKS));
  t.round++;
  t.holeRevealed = false;
  t.heroInsurance = 0;
  t.heroInsuranceNet = 0;
  t.seats.forEach((s, i) => {
    s.hands = [];
    s.active = 0;
    s.note = '';
    const b = Math.min(bets[i] ?? 0, s.bankroll);
    if (s.out || b <= 0) return;
    s.bankroll -= b;
    s.hands = [{ cards: [], bet: b, done: false, doubled: false, surrendered: false, fromSplit: false, splitAces: false }];
  });
  const playing = t.seats.filter((s) => s.hands.length);
  t.dealer = [];
  for (let r = 0; r < 2; r++) {
    for (const s of playing) s.hands[0].cards.push(draw(t));
    t.dealer.push(draw(t));
  }
  const up = bjValue(t.dealer[0].rank);
  const hero = t.seats[heroSeat(t)];
  if (up === 11 && hero.hands.length) {
    t.phase = 'insurance';
    return t;
  }
  return afterPeek(t);
}

export function resolveInsurance(prev: TTable, take: boolean): TTable {
  const t = clone(prev);
  const hero = t.seats[heroSeat(t)];
  if (take && hero.hands.length) {
    t.heroInsurance = Math.min(hero.bankroll, hero.hands[0].bet / 2);
    hero.bankroll -= t.heroInsurance;
  }
  if (t.heroInsurance) {
    const dealerBJ = isBlackjack(t.dealer);
    t.heroInsuranceNet = dealerBJ ? t.heroInsurance * 2 : -t.heroInsurance;
    if (dealerBJ) hero.bankroll += t.heroInsurance * 3;
  }
  return afterPeek(t);
}

function afterPeek(t: TTable): TTable {
  const up = bjValue(t.dealer[0].rank);
  if ((up === 10 || up === 11) && isBlackjack(t.dealer)) {
    t.holeRevealed = true;
    return settle(t);
  }
  for (const s of t.seats) if (s.hands.length && isBlackjack(s.hands[0].cards)) {
    s.hands[0].done = true;
    s.note = 'Blackjack!';
  }
  t.phase = 'players';
  t.turn = -1;
  return nextTurn(t);
}

/** Move to the next seat with a hand to play (or to the dealer). */
function nextTurn(t: TTable): TTable {
  for (let i = Math.max(0, t.turn); i < t.seats.length; i++) {
    const s = t.seats[i];
    while (s.active < s.hands.length) {
      const h = s.hands[s.active];
      if (h.cards.length === 1) {
        // second card for a split hand
        h.cards.push(draw(t));
        if (h.splitAces || handTotal(h.cards).total === 21) h.done = true;
      }
      if (!h.done) break;
      s.active++;
    }
    if (s.active < s.hands.length) {
      t.turn = i;
      return t;
    }
  }
  t.turn = -1;
  t.holeRevealed = true;
  const live = t.seats.some((s) => s.hands.some((h) => !h.surrendered && handTotal(h.cards).total <= 21 && !(isBlackjack(h.cards) && !h.fromSplit)));
  if (!live) return settle(t);
  t.phase = 'dealer';
  return t;
}

export interface SeatOptions {
  hit: boolean;
  stand: boolean;
  double: boolean;
  split: boolean;
  surrender: boolean;
}

export function seatOptions(t: TTable, i = t.turn): SeatOptions {
  const s = t.seats[i];
  const h = s?.hands[s.active];
  if (t.phase !== 'players' || !h || h.done) return { hit: false, stand: false, double: false, split: false, surrender: false };
  const two = h.cards.length === 2;
  const pair = two && bjValue(h.cards[0].rank) === bjValue(h.cards[1].rank);
  return {
    hit: !h.splitAces,
    stand: true,
    double: two && !h.splitAces && s.bankroll >= h.bet && (!h.fromSplit || t.rules.das),
    split: pair && s.hands.length < 4 && s.bankroll >= h.bet && !h.splitAces,
    surrender: t.rules.surrender && two && s.hands.length === 1 && !h.fromSplit,
  };
}

const MOVE_NOTE: Record<Move, string> = { hit: 'Hit', stand: 'Stand', double: 'Double', split: 'Split', surrender: 'Surrender' };

export function act(prev: TTable, move: Move): TTable {
  const t = clone(prev);
  const s = t.seats[t.turn];
  const h = s.hands[s.active];
  const o = seatOptions(prev);
  if (!o[move]) move = o.stand ? 'stand' : 'hit';
  s.note = MOVE_NOTE[move];
  switch (move) {
    case 'hit':
      h.cards.push(draw(t));
      if (handTotal(h.cards).total >= 21) h.done = true;
      if (handTotal(h.cards).total > 21) s.note = 'Bust';
      break;
    case 'stand':
      h.done = true;
      break;
    case 'double':
      s.bankroll -= h.bet;
      h.bet *= 2;
      h.doubled = true;
      h.cards.push(draw(t));
      h.done = true;
      break;
    case 'split': {
      s.bankroll -= h.bet;
      const aces = bjValue(h.cards[0].rank) === 11;
      const second = h.cards.pop()!;
      h.fromSplit = true;
      h.splitAces = aces;
      s.hands.splice(s.active + 1, 0, { cards: [second], bet: h.bet, done: false, doubled: false, surrendered: false, fromSplit: true, splitAces: aces });
      h.cards.push(draw(t));
      if (aces || handTotal(h.cards).total === 21) h.done = true;
      break;
    }
    case 'surrender':
      h.surrendered = true;
      h.done = true;
      break;
  }
  return h.done ? nextTurn(t) : t;
}

const dealerShouldHit = (dealer: Card[], rules: Rules) => {
  const { total, soft } = handTotal(dealer);
  return total < 17 || (total === 17 && soft && rules.h17);
};

/** Dealer draws one card, or settles the round when finished. */
export function dealerStep(prev: TTable): TTable {
  const t = clone(prev);
  if (dealerShouldHit(t.dealer, t.rules)) {
    t.dealer.push(draw(t));
    return t;
  }
  return settle(t);
}

function settle(t: TTable): TTable {
  const d = handTotal(t.dealer).total;
  const dealerBJ = isBlackjack(t.dealer);
  for (const s of t.seats) {
    for (const h of s.hands) {
      const tot = handTotal(h.cards).total;
      const playerBJ = isBlackjack(h.cards) && !h.fromSplit;
      let result: Result;
      let net: number;
      if (h.surrendered) [result, net] = ['surrender', -h.bet / 2];
      else if (tot > 21) [result, net] = ['bust', -h.bet];
      else if (playerBJ && !dealerBJ) [result, net] = ['blackjack', h.bet * 1.5];
      else if (dealerBJ && !playerBJ) [result, net] = ['lose', -h.bet];
      else if (playerBJ && dealerBJ) [result, net] = ['push', 0];
      else if (d > 21 || tot > d) [result, net] = ['win', h.bet];
      else if (tot === d) [result, net] = ['push', 0];
      else [result, net] = ['lose', -h.bet];
      h.result = result;
      h.net = net;
      h.done = true;
      s.bankroll += h.bet + net;
    }
    const net = s.hands.reduce((a, h) => a + (h.net ?? 0), 0);
    if (s.hands.length) s.note = net > 0 ? `+$${net}` : net < 0 ? `−$${-net}` : 'Push';
  }
  t.holeRevealed = true;
  t.turn = -1;
  t.phase = 'done';
  for (const s of t.seats) if (s.bankroll < t.minBet) s.out = true;
  return t;
}

export const seatNet = (s: TSeat) => s.hands.reduce((a, h) => a + (h.net ?? 0), 0);

/* ---------------- Bots ---------------- */

/** How a bot of each level plays a hand. */
export function botMove(t: TTable): Move {
  const s = t.seats[t.turn];
  const h = s.hands[s.active];
  const up = bjValue(t.dealer[0].rank);
  const o = seatOptions(t);
  const correct = advise(h.cards, up, t.rules, { canDouble: o.double, canSplit: o.split, canSurrender: o.surrender }).move;
  if (s.level === 'hard') return correct;
  const { total, soft } = handTotal(h.cards);
  if (s.level === 'medium') {
    // Knows the chart but slips on the uncomfortable plays.
    if (Math.random() < 0.15) {
      if (correct === 'hit' && !soft && total >= 12 && total <= 16) return 'stand';
      if (correct === 'double') return 'hit';
      if (correct === 'split') return o.stand && total >= 12 ? 'stand' : 'hit';
      if (correct === 'surrender') return 'hit';
    }
    return correct;
  }
  // Easy: plays by gut. Never busts on purpose, doubles only 11, splits only Aces and sometimes 8s.
  if (o.split && bjValue(h.cards[0].rank) === 11) return 'split';
  if (o.split && bjValue(h.cards[0].rank) === 8 && Math.random() < 0.5) return 'split';
  if (o.double && !soft && total === 11) return 'double';
  if (soft) return total >= 18 ? 'stand' : 'hit';
  if (total >= 15) return 'stand';
  if (total >= 12 && up <= 6 && Math.random() < 0.6) return 'stand';
  return 'hit';
}

/** How much each bot wagers, given the standings and rounds left. */
export function botBet(t: TTable, i: number, roundsLeft: number): number {
  const s = t.seats[i];
  if (s.out) return 0;
  const leader = Math.max(...t.seats.filter((_, j) => j !== i).map((x) => x.bankroll));
  const clamp = (b: number) => Math.max(t.minBet, Math.min(t.maxBet, s.bankroll, Math.round(b / 5) * 5));
  if (s.level === 'easy') return clamp(pick([10, 25, 25, 50, 100]));
  if (s.level === 'medium') return clamp(roundsLeft <= 2 && s.bankroll < leader ? 100 : 25);
  // Hard: flat bets, then presses when behind near the end (real tournament strategy).
  if (roundsLeft <= 3 && s.bankroll <= leader) return clamp(Math.max(50, (leader - s.bankroll) + 10));
  if (roundsLeft <= 2 && s.bankroll > leader) return clamp(t.minBet);
  return clamp(25);
}
