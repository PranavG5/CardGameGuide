import type { ReactNode } from 'react';
import { type Card, pick, randInt, SUITS, type Rank } from '../lib/cards';
import { advise, MOVE_LABEL, type Move, type Rules, UPCARDS } from '../lib/blackjack/strategy';
import { midHandEVs } from '../lib/blackjack/ev';
import { handTotal, totalLabel, upLabel } from '../lib/blackjack/hand';
import { leakOf, LEAK_INFO, makeSpot, spotKey, type Spot, type SpotAction } from '../lib/poker/spots';
import { weakSpots } from '../lib/progress';
import { CardRow } from '../components/PlayingCard';
import { bjQuestion, EvList } from '../quiz/blackjack';
import { callFoldQuestion, showdownQuestion } from '../quiz/poker';
import { choiceLabels, PostExplain, PreExplain, promptText, SpotTable, STREET_NAME } from '../quiz/spotViews';
import type { Choice } from '../quiz/types';

/*
 * Practice mode deals a completely random decision from either game.
 * Every generator returns the same Scenario shape so the arena can render
 * any of them with one set of controls.
 */

export type Game = 'blackjack' | 'poker';
export type GameFilter = Game | 'all';

export interface Scenario {
  /** Unique per deal, so React remounts the table and replays the deal animation. */
  uid: number;
  game: Game;
  /** Short label for the kind of decision, shown as a tag. */
  tag: string;
  /** Stats bucket (shared with the learning trainers so practice counts there too). */
  module: string;
  /** Spot key for spaced repetition, or null. */
  key: string | null;
  prompt: ReactNode;
  visual: (revealed: boolean) => ReactNode;
  choices: Choice[];
  answer: string;
  explain: (chosen: string) => ReactNode;
  /** The lesson or trainer that teaches this idea. */
  learn: { to: string; label: string };
}

let uid = 0;
const nextUid = () => ++uid;

/* ---------------- Blackjack ---------------- */

const TEN_RANKS: Rank[] = [10, 11, 12, 13];
const cardOfValue = (v: number): Card => ({
  rank: (v === 11 ? 14 : v === 10 ? pick(TEN_RANKS) : v) as Rank,
  suit: pick(SUITS),
});

function rulesText(r: Rules) {
  return [r.h17 ? 'Dealer hits soft 17' : 'Dealer stands on 17', r.das ? 'Double after split' : 'No double after split', r.surrender ? 'Surrender allowed' : 'No surrender'];
}

function RulesStrip({ rules }: { rules: Rules }) {
  return (
    <div className="felt-rules">
      {rulesText(rules).map((t) => (
        <span key={t}>{t}</span>
      ))}
    </div>
  );
}

function bjOpening(rules: Rules, focus: boolean): Scenario {
  const q = bjQuestion(rules, focus);
  const [, table] = q.key.split(':');
  const lesson = table === 'soft' ? 'bj-soft' : table === 'pair' ? 'bj-moves' : 'bj-dealer';
  return {
    uid: nextUid(),
    game: 'blackjack',
    tag: table === 'pair' ? 'Pair' : table === 'soft' ? 'Soft hand' : 'Hard hand',
    module: 'bj-practice',
    key: q.key,
    prompt: q.prompt,
    visual: () => (
      <>
        {q.visual}
        <RulesStrip rules={rules} />
      </>
    ),
    choices: q.choices,
    answer: q.answer,
    explain: (c) => (
      <>
        <p>{q.explain}</p>
        {q.extra?.(c)}
      </>
    ),
    learn: { to: `/blackjack/learn?l=${lesson}`, label: table === 'soft' ? 'Soft hands lesson' : table === 'pair' ? 'Moves & splitting lesson' : "Reading the dealer's card" },
  };
}

/** A hand that has already taken a card or two. Doubling and surrender are gone; only hit or stand. */
function bjMidHand(rules: Rules): Scenario {
  let cards: Card[] = [];
  for (let tries = 0; tries < 400; tries++) {
    const n = Math.random() < 0.75 ? 3 : 4;
    cards = [];
    for (let i = 0; i < n; i++) cards.push(cardOfValue(pick([2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 8, 9, 10, 11])));
    const { total, soft } = handTotal(cards);
    // keep the totals where a decision actually matters
    if (soft ? total >= 13 && total <= 19 : total >= 12 && total <= 17) break;
  }
  const up = pick(UPCARDS);
  const dealerUp = cardOfValue(up);
  const { total, soft } = handTotal(cards);
  const adv = advise(cards, up, rules, { canDouble: false, canSplit: false, canSurrender: false });
  const moves: Move[] = ['hit', 'stand'];
  const hard = cards.reduce((a, c) => a + (c.rank === 14 ? 1 : Math.min(10, c.rank)), 0);
  const evs = midHandEVs(hard, cards.some((c) => c.rank === 14), up, rules, false);
  return {
    uid: nextUid(),
    game: 'blackjack',
    tag: `${cards.length}-card hand`,
    module: 'bj-midhand',
    key: `bjm:${soft ? 'soft' : 'hard'}:${total}:${up}`,
    prompt: `You've already drawn, and now hold ${soft ? 'soft ' : ''}${total} with ${cards.length} cards. Dealer shows ${upLabel(up)}. Hit or stand?`,
    visual: () => (
      <div className="felt">
        <div className="label">Dealer</div>
        <CardRow cards={[dealerUp, null]} hideIndex={1} center size="md" deal />
        <div className="divider" />
        <div className="label">You</div>
        <CardRow cards={cards} center size="lg" overlap deal />
        <div className="center">
          <span className="total">{totalLabel(cards)}</span>
        </div>
        <RulesStrip rules={rules} />
      </div>
    ),
    choices: moves.map((m) => ({ value: m, label: MOVE_LABEL[m] })),
    answer: adv.move,
    explain: () => (
      <>
        <p>{adv.reason}</p>
        <p className="small muted">
          Basic strategy only cares about your total, not how many cards made it. A three-card 16 plays exactly like a two-card 16, except you can no longer double or surrender.
        </p>
        <EvList evs={evs} chart={adv.move} moves={moves} />
      </>
    ),
    learn: { to: soft ? '/blackjack/learn?l=bj-soft' : '/blackjack/learn?l=bj-dealer', label: soft ? 'Soft hands lesson' : "Reading the dealer's card" },
  };
}

function bjInsurance(): Scenario {
  const withCount = Math.random() < 0.4;
  const tc = withCount ? pick([-3, -2, -1, 0, 1, 2, 3, 4, 5, 6]) : 0;
  const blackjack = !withCount && Math.random() < 0.35;
  let cards: Card[];
  if (blackjack) cards = [cardOfValue(11), cardOfValue(10)];
  else {
    const a = randInt(2, 10);
    const b = randInt(2, 10);
    cards = [cardOfValue(a), cardOfValue(b)];
  }
  const take = withCount && tc >= 3;
  const choices: Choice[] = blackjack
    ? [
        { value: 'take', label: 'Take even money', sub: 'Get paid 1 to 1 now' },
        { value: 'decline', label: 'Decline', sub: 'Play it out for 3 to 2' },
      ]
    : [
        { value: 'take', label: 'Take insurance', sub: 'Half your bet on dealer blackjack' },
        { value: 'decline', label: 'No insurance', sub: 'Keep playing your hand' },
      ];
  return {
    uid: nextUid(),
    game: 'blackjack',
    tag: withCount ? 'Insurance + count' : blackjack ? 'Even money' : 'Insurance',
    module: 'bj-insurance',
    key: `bji:${withCount ? (take ? 'count-take' : 'count-skip') : blackjack ? 'even' : 'plain'}`,
    prompt: withCount
      ? `Dealer shows an Ace and offers insurance. You're counting cards: the true count is ${tc > 0 ? '+' : ''}${tc}. Insure?`
      : blackjack
        ? 'You were dealt blackjack, but the dealer shows an Ace and offers you even money. Take it?'
        : `Dealer shows an Ace and asks "Insurance?" You have ${handTotal(cards).total}. What do you do?`,
    visual: () => (
      <div className="felt">
        <div className="label">Dealer</div>
        <CardRow cards={[cardOfValue(11), null]} hideIndex={1} center size="md" deal />
        <div className="center">
          <span className="total">Insurance pays 2 to 1</span>
        </div>
        <div className="divider" />
        <div className="label">You</div>
        <CardRow cards={cards} center size="lg" deal />
        <div className="center">
          <span className="total">{totalLabel(cards)}</span>
          {withCount && <span className="total" style={{ marginLeft: 6 }}>True count {tc > 0 ? '+' : ''}{tc}</span>}
        </div>
      </div>
    ),
    choices,
    answer: take ? 'take' : 'decline',
    explain: () =>
      withCount ? (
        take ? (
          <p>
            Take it. Insurance pays 2 to 1, so it breaks even when a third of the remaining cards are 10s. A Hi-Lo true count of +3 or higher means the shoe is rich enough in 10s that the side bet finally makes money. This is the single most valuable count-based play.
          </p>
        ) : (
          <p>
            Decline. Below a true count of +3 there aren't enough 10s left to make a 2 to 1 payout worth it. Counters only insure at +3 or higher; everyone else should never insure.
          </p>
        )
      ) : blackjack ? (
        <p>
          Decline. Even money is just insurance with a friendlier name. It guarantees a 1 to 1 payout, but playing it out pays 3 to 2 about 69% of the time and pushes the rest. Over many hands, declining earns about 4% more of your bet.
        </p>
      ) : (
        <p>
          Decline. Insurance is a side bet that the dealer has a 10 underneath. It pays 2 to 1, but only about 4 in 13 cards are 10s, so the real odds are about 9 to 4 against. It costs roughly 7% of whatever you put on it, whatever your own hand is.
        </p>
      ),
    learn: { to: '/blackjack/learn?l=bj-rules', label: 'Table rules lesson' },
  };
}

interface Smart {
  key: string;
  prompt: string;
  scene: ReactNode;
  choices: Choice[];
  answer: string;
  why: string;
  learn: { to: string; label: string };
}

const SMARTS: Smart[] = [
  {
    key: 'payout',
    prompt: 'Two open blackjack tables. Same minimum bet. One sign says "Blackjack pays 3 to 2", the other "Blackjack pays 6 to 5". Where do you sit?',
    scene: <SignPair a="Blackjack pays 3 to 2" b="Blackjack pays 6 to 5" />,
    choices: [
      { value: '32', label: '3 to 2 table' },
      { value: '65', label: '6 to 5 table' },
      { value: 'same', label: "Doesn't matter" },
    ],
    answer: '32',
    why: '3 to 2 pays $15 on a $10 blackjack; 6 to 5 pays only $12. That one rule adds about 1.4% to the house edge, more than every other rule combined. Always pick 3 to 2.',
    learn: { to: '/blackjack/learn?l=bj-rules', label: 'Table rules lesson' },
  },
  {
    key: 'h17',
    prompt: 'Both tables pay 3 to 2. Table A: "Dealer stands on all 17s". Table B: "Dealer hits soft 17". Which is better for you?',
    scene: <SignPair a="Dealer stands on all 17s" b="Dealer hits soft 17" />,
    choices: [
      { value: 'a', label: 'Table A (S17)' },
      { value: 'b', label: 'Table B (H17)' },
      { value: 'same', label: 'No difference' },
    ],
    answer: 'a',
    why: 'When the dealer hits soft 17 they turn some 17s into better hands, which costs you about 0.2% per hand. Stands-on-17 tables are the better seat.',
    learn: { to: '/blackjack/learn?l=bj-rules', label: 'Table rules lesson' },
  },
  {
    key: 'sidebet',
    prompt: 'The table offers a "Perfect Pairs" side bet that pays 25 to 1 for a pair in your first two cards. Should you play it?',
    scene: <SignPair a="Perfect Pairs: up to 25 to 1" b="Main bet only" />,
    choices: [
      { value: 'yes', label: 'Add the side bet' },
      { value: 'no', label: 'Skip it' },
    ],
    answer: 'no',
    why: 'Side bets look generous but carry house edges of roughly 4% to 11%, ten to twenty times worse than the main game with basic strategy. Skip them.',
    learn: { to: '/blackjack/learn?l=bj-money', label: 'Money management lesson' },
  },
  {
    key: 'due',
    prompt: "You've lost six hands in a row. The player next to you says you're \"due\" and should double your bet. Do you?",
    scene: <StreakDots />,
    choices: [
      { value: 'raise', label: "Double it, I'm due" },
      { value: 'same', label: 'Keep the same bet' },
    ],
    answer: 'same',
    why: "Cards have no memory. A losing streak doesn't make a win more likely (that's the gambler's fallacy). Doubling after losses just risks more on the same odds. Stick to your planned bet.",
    learn: { to: '/blackjack/learn?l=bj-money', label: 'Money management lesson' },
  },
  {
    key: 'bustcard',
    prompt: 'Dealer shows a 6. Another player at the table has hard 13. Should their decision depend on what the other players do?',
    scene: <SignPair a="Play your own hand" b="Play for the table" />,
    choices: [
      { value: 'own', label: 'No, play the chart' },
      { value: 'table', label: 'Yes, protect the table' },
    ],
    answer: 'own',
    why: "Other players' choices change the order of cards, not the odds. On average a \"bad\" play by someone else helps you as often as it hurts. Play your own hand by the chart.",
    learn: { to: '/blackjack/learn?l=bj-round', label: 'How a round works' },
  },
  {
    key: 'bankroll',
    prompt: 'You brought $200 for the night and the table minimum is $10. How much should you bet per hand?',
    scene: <SignPair a="$200 bankroll" b="$10 minimum" />,
    choices: [
      { value: '10', label: '$10 a hand' },
      { value: '50', label: '$50 a hand' },
      { value: '200', label: 'All $200 at once' },
    ],
    answer: '10',
    why: 'Bet sizes of around 1/20th of your session money or less let you ride out normal swings. Bigger bets make it likely you go broke from a short bad run, even with perfect play.',
    learn: { to: '/blackjack/learn?l=bj-money', label: 'Money management lesson' },
  },
];

function SignPair({ a, b }: { a: string; b: string }) {
  return (
    <div className="felt">
      <div className="sign-pair">
        <div className="sign">{a}</div>
        <div className="sign alt">{b}</div>
      </div>
    </div>
  );
}

function StreakDots() {
  return (
    <div className="felt">
      <div className="label">Last six hands</div>
      <div className="row center" style={{ gap: 8 }}>
        {[...Array(6)].map((_, i) => (
          <span key={i} className="loss-dot">
            L
          </span>
        ))}
      </div>
    </div>
  );
}

function bjSmart(): Scenario {
  const s = pick(SMARTS);
  return {
    uid: nextUid(),
    game: 'blackjack',
    tag: 'Table smarts',
    module: 'bj-smarts',
    key: `bjs:${s.key}`,
    prompt: s.prompt,
    visual: () => s.scene,
    choices: s.choices,
    answer: s.answer,
    explain: () => <p>{s.why}</p>,
    learn: s.learn,
  };
}

/* ---------------- Poker ---------------- */

const ACTIONS: SpotAction[] = ['fold', 'call', 'raise'];

function pkSpot(spot: Spot): Scenario {
  const labels = choiceLabels(spot);
  const answer = spot.kind === 'pre' ? spot.advice.action : spot.sol.answer;
  const canCheck = spot.kind === 'post' && spot.bet === 0;
  const tag = spot.kind === 'pre' ? (spot.scenario === 'raised' ? 'Preflop vs raise' : 'Preflop open') : `${STREET_NAME[spot.street]} ${spot.bet > 0 ? 'facing a bet' : 'checked to you'}`;
  const learn =
    spot.kind === 'pre'
      ? { to: '/poker/learn?l=pk-starting', label: 'Starting hands lesson' }
      : spot.sol.cls === 'draw'
        ? { to: '/poker/learn?l=pk-odds', label: 'Outs and pot odds lesson' }
        : { to: '/poker/learn?l=pk-postflop', label: 'Reading the flop lesson' };
  return {
    uid: nextUid(),
    game: 'poker',
    tag,
    module: 'pk-spots',
    key: spotKey(spot),
    prompt: (
      <>
        {promptText(spot)} <strong>{canCheck ? 'Check or bet?' : "What's the play?"}</strong>
      </>
    ),
    visual: (revealed) => <SpotTable spot={spot} hints={false} revealed={revealed} />,
    choices: ACTIONS.map((a) => ({ value: a, label: labels[a] })),
    answer,
    explain: (c) => {
      const leak = leakOf(c as SpotAction, answer, canCheck);
      return (
        <>
          {spot.kind === 'post' ? <PostExplain spot={spot} chosen={c as SpotAction} /> : <PreExplain spot={spot} />}
          {leak && (
            <div className="callout small mt" style={{ marginBottom: 0 }}>
              <strong>{LEAK_INFO[leak].name}.</strong> {LEAK_INFO[leak].tip}
            </div>
          )}
        </>
      );
    },
    learn,
  };
}

function fromQuestion(game: Game, tag: string, module: string, q: ReturnType<typeof showdownQuestion>, learn: Scenario['learn']): Scenario {
  return {
    uid: nextUid(),
    game,
    tag,
    module,
    key: q.key,
    prompt: q.prompt,
    visual: () => q.visual,
    choices: q.choices,
    answer: q.answer,
    explain: (c) => (
      <>
        <div>{q.explain}</div>
        {q.extra?.(c)}
      </>
    ),
    learn,
  };
}

/* ---------------- The mix ---------------- */

type Gen = { game: Game; weight: number; make: (rules: Rules, focus: boolean) => Scenario };

const GENERATORS: Gen[] = [
  { game: 'blackjack', weight: 46, make: (r, f) => bjOpening(r, f) },
  { game: 'blackjack', weight: 14, make: (r) => bjMidHand(r) },
  { game: 'blackjack', weight: 6, make: () => bjInsurance() },
  { game: 'blackjack', weight: 4, make: () => bjSmart() },
  { game: 'poker', weight: 14, make: () => pkSpot(makeSpot('preflop')) },
  { game: 'poker', weight: 34, make: () => pkSpot(makeSpot(pick(['flop', 'flop', 'turn', 'turn', 'river'] as const))) },
  { game: 'poker', weight: 8, make: () => fromQuestion('poker', 'Pot odds', 'pk-potodds', callFoldQuestion(), { to: '/poker/learn?l=pk-odds', label: 'Outs and pot odds lesson' }) },
  { game: 'poker', weight: 8, make: (_, f) => fromQuestion('poker', 'Showdown', 'pk-showdown', showdownQuestion(f), { to: '/poker/showdown', label: '"Who wins?" trainer' }) },
];

/** Deal a random decision. With `focus`, blackjack hands come from your past mistakes when there are any. */
export function dealScenario(filter: GameFilter, rules: Rules, focus = false): Scenario {
  const pool = GENERATORS.filter((g) => filter === 'all' || g.game === filter);
  const useFocus = focus && filter !== 'poker' && weakSpots('bj:').length > 0;
  if (useFocus) return bjOpening(rules, true);
  const totalW = pool.reduce((a, g) => a + g.weight, 0);
  let roll = Math.random() * totalW;
  for (const g of pool) {
    roll -= g.weight;
    if (roll <= 0) return g.make(rules, false);
  }
  return pool[0].make(rules, false);
}
