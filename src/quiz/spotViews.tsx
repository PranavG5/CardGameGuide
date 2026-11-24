import type { ReactNode } from 'react';
import { CardRow } from '../components/PlayingCard';
import { money } from '../components/ui';
import { POSITION_INFO, type Tier } from '../lib/poker/preflop';
import { CLASS_INFO, LEAK_INFO, type HandClass, type Leak, type Spot, type SpotAction } from '../lib/poker/spots';
import { TierBadge } from './poker';

/* Shared views for poker decision spots, used by Practice mode and the Hold'em decision lab. */

const pct = (x: number) => `${Math.round(x * 100)}%`;
export const STREET_NAME = { preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River' } as const;

export const CLASS_TIP: Record<HandClass, string> = {
  monster: 'Monsters: bet and raise. Building the pot is how these hands make money, and checking gives draws a free card.',
  strong: 'Strong hands: bet when checked to and usually raise against one player. Against several players or a huge bet, calling is often enough.',
  medium: 'Medium hands: keep the pot small. They beat bluffs and weaker pairs but not much else, so call reasonable bets and fold to big ones.',
  weak: 'Weak pairs: check when you can. Call only small bets, and fold to big bets or lots of action.',
  draw: 'Draws: call when the price is lower than your chance to hit. Big bets usually make a draw a fold.',
  air: "Nothing: check when it's free, fold when someone bets. Paying to see cards with no pair and no draw is the most common leak.",
};

/** Labels for the three buttons, which change with the situation. */
export function choiceLabels(s: Spot): Record<SpotAction, string> {
  if (s.kind === 'pre') return { fold: 'Fold', call: s.scenario === 'unopened' ? 'Call (limp)' : 'Call', raise: s.scenario === 'unopened' ? 'Raise' : 'Re-raise' };
  return s.bet > 0 ? { fold: 'Fold', call: `Call ${money(s.bet)}`, raise: 'Raise' } : { fold: 'Fold', call: 'Check', raise: 'Bet' };
}

export function promptText(s: Spot): string {
  if (s.kind === 'pre') {
    const pos = POSITION_INFO[s.position].name.toLowerCase();
    return s.scenario === 'unopened'
      ? `You're in ${pos} with ${s.code}. Everyone before you folded.`
      : `You're in ${pos} with ${s.code}. A player before you raised to 3 big blinds.`;
  }
  const n = s.opponents;
  const who = n === 1 ? "You're heads-up against one opponent" : `You're against ${n} opponents`;
  const action =
    s.bet === 0
      ? n === 1
        ? 'Your opponent checks to you.'
        : 'Everyone checks to you.'
      : n === 1
        ? `Your opponent bets ${money(s.bet)} (${s.betLabel}).`
        : `One opponent bets ${money(s.bet)} (${s.betLabel}) and ${n === 2 ? 'the other calls' : 'the other two call'}.`;
  return `${STREET_NAME[s.street]}. ${who}. The pot is ${money(s.pot)}. ${action}`;
}

export function SpotTable({ spot, hints, revealed }: { spot: Spot; hints: boolean; revealed: boolean }) {
  const pills: ReactNode[] = [<span key="st" className="pill">🃏 {STREET_NAME[spot.street]}</span>];
  if (spot.kind === 'pre') {
    pills.push(<span key="pos" className="pill">📍 {POSITION_INFO[spot.position].name} ({POSITION_INFO[spot.position].seats})</span>);
    pills.push(<span key="sc" className="pill">{spot.scenario === 'unopened' ? '🟢 Folded to you' : '🔴 Facing a raise'}</span>);
  } else {
    pills.push(<span key="op" className="pill">👥 {spot.opponents} opponent{spot.opponents > 1 ? 's' : ''}</span>);
    pills.push(<span key="pot" className="pill">💰 Pot {money(spot.pot)}</span>);
    pills.push(
      <span key="bet" className="pill">
        {spot.bet > 0 ? `➡️ To call ${money(spot.bet)}` : '✋ Checked to you'}
      </span>,
    );
  }
  const showHint = hints || revealed;
  return (
    <div className="felt">
      <div className="row center" style={{ gap: 8, marginBottom: 12 }}>
        {pills}
      </div>
      {spot.kind === 'post' && (
        <>
          <div className="label">Board</div>
          <CardRow cards={[...spot.board, ...new Array(5 - spot.board.length).fill(null)]} center size="md" />
          <div className="divider" />
        </>
      )}
      <div className="label">Your hand</div>
      <CardRow cards={spot.hero} center size="lg" deal />
      {showHint && (
        <div className="center small" style={{ marginTop: 10, color: '#d7ebe1' }}>
          {spot.kind === 'pre' ? (
            <>
              <TierBadge tier={spot.tier} /> {spot.code}
            </>
          ) : (
            <>
              <strong>{spot.sol.made.label}</strong>
              {spot.sol.draws.outs.length > 0 && spot.street !== 'river' && (
                <> · {spot.sol.draws.label} ({spot.sol.draws.outs.length} outs)</>
              )}
              {hints && !revealed && spot.bet > 0 && <div className="faint">Calling needs {pct(spot.sol.need)} to break even</div>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function EquityBar({ equity, need, line, lineLabel, tone }: { equity: number; need: number; line: number; lineLabel: string; tone: string }) {
  const place = (x: number) => {
    const p = Math.min(1, Math.max(0, x)) * 100;
    return { left: `${p}%` };
  };
  const align = (x: number) => (x < 0.12 ? 'l' : x > 0.88 ? 'r' : '');
  return (
    <div className="eqbar" aria-label={`Win chance ${pct(equity)}`}>
      <div className="fill" style={{ width: `${Math.round(equity * 100)}%`, background: tone }} />
      {need > 0 && (
        <div className={`mark need ${align(need)}`} style={place(need)}>
          <span>Call needs {pct(need)}</span>
        </div>
      )}
      <div className={`mark line ${align(line)}`} style={place(line)}>
        <span>
          {lineLabel} {pct(line)}+
        </span>
      </div>
    </div>
  );
}

export function PostExplain({ spot, chosen }: { spot: Extract<Spot, { kind: 'post' }>; chosen: SpotAction }) {
  const s = spot.sol;
  const eq = pct(s.equity);
  const facing = spot.bet > 0;
  const tone = s.answer === 'fold' ? 'var(--bad)' : s.answer === 'raise' ? 'var(--good)' : 'var(--info)';
  const others = spot.opponents - 1;
  let why: ReactNode;
  if (facing) {
    const priceLine = (
      <>
        You call {money(spot.bet)} to win a {money(s.total)} pot{others > 0 ? ` (pot ${money(spot.pot)} + the bet + ${others === 1 ? 'one call' : `${others} calls`} + yours)` : ''}, so you need{' '}
        {money(spot.bet)} ÷ {money(s.total)} = <strong>{pct(s.need)}</strong> to break even.
      </>
    );
    if (s.answer === 'fold')
      why = (
        <>
          {priceLine} You only win <strong>{eq}</strong>. Calling here loses about <strong>{money(-s.evCall)}</strong> every time on average, so fold.
        </>
      );
    else if (s.answer === 'call')
      why = (
        <>
          {priceLine} You win <strong>{eq}</strong>, so calling earns about <strong>+{money(s.evCall)}</strong> on average. You're not far enough ahead to raise (that takes about {pct(s.line)}), so just call.
        </>
      );
    else
      why = (
        <>
          You win <strong>{eq}</strong> against the hands that bet here, well past the {pct(s.line)} raising line. Raise: you're ahead, so make them pay more. (Even a call would earn about +{money(s.evCall)}.)
        </>
      );
  } else if (s.answer === 'raise')
    why = (
      <>
        You win <strong>{eq}</strong> against what {spot.opponents === 1 ? 'your opponent holds' : 'they hold'}, above the {pct(s.line)} betting line for {spot.opponents === 1 ? 'one opponent' : `${spot.opponents} opponents`}. Bet: worse hands will call and pay you{spot.street !== 'river' ? ', and draws have to pay to chase' : ''}.
      </>
    );
  else
    why = (
      <>
        You win <strong>{eq}</strong>, below the {pct(s.line)} betting line for {spot.opponents === 1 ? 'one opponent' : `${spot.opponents} opponents`}. Check: it's free, and {spot.street === 'river' ? 'you get to showdown without risking more' : 'you see the next card without risking more'}.
        {chosen === 'fold' && ' Folding throws away that free chance to win.'}
      </>
    );

  const outs = s.draws.outs.length;
  const toCome = spot.street === 'flop' ? 2 : 1;
  return (
    <div className="stack" style={{ gap: 8 }}>
      <EquityBar equity={s.equity} need={s.need} line={s.line} lineLabel={facing ? 'Raise at' : 'Bet at'} tone={tone} />
      <div>{why}</div>
      <div className="small">
        <span className="pill" style={{ marginRight: 6 }}>{CLASS_INFO[s.cls].name}</span>
        <strong>{s.made.label}.</strong> {s.made.detail}
        {outs > 0 && spot.street !== 'river' && (
          <>
            {' '}
            {s.draws.label}: {outs} outs. Rule of {toCome === 2 ? 4 : 2}: {outs} × {toCome === 2 ? 4 : 2} ≈ {Math.min(100, outs * (toCome === 2 ? 4 : 2))}% to hit {toCome === 2 ? 'by the river' : 'on the river'}.
          </>
        )}
      </div>
      <div className="small">
        <strong>Rule of thumb.</strong> {CLASS_TIP[s.cls]}
      </div>
      <div className="small faint">
        Win chance from {facing ? 'simulated run-outs against the hands that bet like this: mostly pairs and draws, plus some bluffs' : 'simulated run-outs against the hands players usually see a flop with'}.
        {spot.street === 'flop' && ' It assumes you see both the turn and the river.'}
      </div>
    </div>
  );
}

export function PreExplain({ spot }: { spot: Extract<Spot, { kind: 'pre' }> }) {
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div>
        <TierBadge tier={spot.tier as Tier} /> {spot.advice.reason}
      </div>
      {spot.scenario === 'unopened' && spot.advice.action !== 'call' && (
        <div className="small faint">When everyone folds to you, calling ("limping") is almost never right. Raise or fold.</div>
      )}
      <div className="small faint">Preflop answers come from the starting-hand chart, which is built from each hand's odds and how many players are left to act behind you.</div>
    </div>
  );
}

export function LeakNote({ leak }: { leak: Leak | null }) {
  if (!leak) return null;
  return (
    <div className="callout small mt" style={{ marginBottom: 0 }}>
      <strong>{LEAK_INFO[leak].name}.</strong> {LEAK_INFO[leak].tip}
    </div>
  );
}

