import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Page } from '../../components/Layout';
import { CardRow, PlayingCard } from '../../components/PlayingCard';
import { Toast } from '../../components/ui';
import { botActionAt, coachAdvice, type Coach } from '../../lib/poker/ai';
import { describeMadeHand, findDraws } from '../../lib/poker/draws';
import { evaluate } from '../../lib/poker/evaluator';
import {
  type Action, apply, type BotStyle, createTable, heroIndex, isHeroTurn, legal, pot, positionOf, startHand, type TableState,
} from '../../lib/poker/table';
import { handCode, tierOfCode, TIER_INFO } from '../../lib/poker/preflop';
import { type Card, sameCard, shuffle } from '../../lib/cards';
import { addHands, recordAnswer } from '../../lib/progress';
import { BOT_NAMES, configFromParams, DIFFICULTY_INFO, HOLDEM_FORMAT, LENGTH_INFO, type PlayConfig } from '../../lib/play/config';

// Seat centers as % of the table: [desktop left, desktop top, mobile left, mobile top].
const SEAT_POS = [
  [50, 90, 50, 90],
  [9, 66, 13, 69],
  [14, 16, 13, 29],
  [50, 5, 50, 13],
  [86, 16, 87, 29],
  [91, 66, 87, 69],
];
/** Which of the six spots to use for each table size, hero first. */
const LAYOUT: Record<number, number[]> = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 5], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5] };

const STYLES: Record<PlayConfig['difficulty'], BotStyle[]> = {
  easy: ['loose', 'passive', 'loose', 'passive', 'loose'],
  medium: ['tight', 'loose', 'aggressive', 'passive', 'tight'],
  hard: ['tight', 'aggressive', 'tight', 'aggressive', 'aggressive'],
};
const STYLE_TAG: Record<BotStyle, string> = { tight: 'Tight', loose: 'Loose', aggressive: 'Aggro', passive: 'Calls a lot' };
const STREET = { preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River', showdown: 'Showdown' } as const;

interface Decision {
  street: TableState['street'];
  board: Card[];
  chose: string;
  choseType: Action['type'];
  coach: Coach;
  agreed: boolean;
}

interface Review {
  handNo: number;
  net: number;
  hole: Card[];
  board: Card[];
  decisions: Decision[];
  outcome: string;
  heroHand: string | null;
}

function actionLabel(a: Action, t: TableState): string {
  const L = legal(t);
  if (a.type === 'raise') return `${t.currentBet === 0 ? 'Bet' : 'Raise to'} $${a.to}`;
  if (a.type === 'call') return `Call $${L.toCall}`;
  return a.type === 'fold' ? 'Fold' : 'Check';
}

const sameKind = (a: Action['type'], b: Coach['action']) => a === b;

export default function PokerGame() {
  const [params] = useSearchParams();
  const cfg = useMemo(() => configFromParams('holdem', params), [params]);
  const [round, setRound] = useState(0);
  return <PokerMatch key={`${params.toString()}-${round}`} cfg={cfg} onRestart={() => setRound((r) => r + 1)} />;
}

function newMatch(cfg: PlayConfig): TableState {
  const names = shuffle(BOT_NAMES).slice(0, cfg.opponents);
  const bots = names.map((name, i) => ({ name, style: STYLES[cfg.difficulty][i % 5] }));
  const fmt = HOLDEM_FORMAT[cfg.length];
  return startHand(createTable(fmt.bigBlinds * 2, 1, 2, { bots, reloadBots: false }));
}

function PokerMatch({ cfg, onRestart }: { cfg: PlayConfig; onRestart: () => void }) {
  const fmt = HOLDEM_FORMAT[cfg.length];
  const [t, setT] = useState<TableState>(() => newMatch(cfg));
  const [toast, setToast] = useState<{ tone: 'ok' | 'no'; text: string } | null>(null);
  const [peek, setPeek] = useState(false);
  const [custom, setCustom] = useState<number | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [allMistakes, setAllMistakes] = useState<(Decision & { handNo: number })[]>([]);
  const [stats, setStats] = useState({ hands: 0, decisions: 0, agreed: 0, biggest: 0, won: 0 });
  const [busted, setBusted] = useState<number[]>([]);
  const [finished, setFinished] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const decisions = useRef<Decision[]>([]);
  const counted = useRef(0);
  const hi = heroIndex(t);
  const hero = t.seats[hi];
  const handStart = useRef({ stack: hero.stack + hero.contributed, forced: hero.contributed });
  const toastTimer = useRef<number | undefined>(undefined);
  const delay = cfg.speed === 'fast' ? 320 : 800;

  const flash = (tone: 'ok' | 'no', text: string, ms = tone === 'ok' ? 1000 : 4500) => {
    window.clearTimeout(toastTimer.current);
    setToast({ tone, text });
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  };
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  // Bots act after a short "thinking" pause.
  useEffect(() => {
    if (t.over || t.toAct < 0 || t.seats[t.toAct].isHero) return;
    const id = window.setTimeout(
      () => setT((prev) => (prev.over || prev.seats[prev.toAct]?.isHero ? prev : apply(prev, botActionAt(prev, prev.toAct, cfg.difficulty)))),
      hero.folded || hero.allIn ? Math.min(delay, 380) : delay,
    );
    return () => window.clearTimeout(id);
  }, [t, hero.folded, hero.allIn, delay, cfg.difficulty]);

  // A hand just ended: stats, review, knockouts, game over.
  useEffect(() => {
    if (!t.over || counted.current === t.handNo) return;
    counted.current = t.handNo;
    addHands('poker');
    const net = t.seats[hi].stack - handStart.current.stack;
    const heroWin = t.winners.find((w) => w.seat === hi);
    setStats((s) => ({ ...s, hands: s.hands + 1, biggest: Math.max(s.biggest, heroWin?.amount ?? 0), won: s.won + (net > 0 ? 1 : 0) }));
    const ds = decisions.current;
    const mistakes = ds.filter((d) => !d.agreed);
    if (mistakes.length) setAllMistakes((m) => [...m, ...mistakes.map((d) => ({ ...d, handNo: t.handNo }))]);
    const voluntary = net < -handStart.current.forced;
    if (cfg.explain && net < 0 && ds.length && (voluntary || mistakes.length)) {
      const heroShown = !t.seats[hi].folded && t.board.length === 5;
      const top = t.winners[0];
      const outcome = t.seats[hi].folded
        ? `You folded ${STREET[ds[ds.length - 1].street].toLowerCase() === 'preflop' ? 'before the flop' : `on the ${STREET[ds[ds.length - 1].street].toLowerCase()}`}.`
        : top
          ? `${t.seats[top.seat].name} won $${top.amount}${top.best.length ? ` with ${top.hand}` : ''}.`
          : 'You lost the pot.';
      setReview({
        handNo: t.handNo,
        net,
        hole: t.seats[hi].hole,
        board: t.board,
        decisions: ds,
        outcome,
        heroHand: heroShown ? evaluate([...t.seats[hi].hole, ...t.board]).description : null,
      });
    } else setReview(null);

    const out = t.seats.map((s, i) => (s.stack <= 0 ? i : -1)).filter((i) => i >= 0 && !busted.includes(i));
    if (out.length) setBusted((b) => [...b, ...out]);
    const alive = t.seats.filter((s) => s.stack > 0).length;
    if (t.seats[hi].stack <= 0 || alive <= 1 || t.handNo >= fmt.maxHands) setFinished(true);
  }, [t, hi, cfg.explain, busted, fmt.maxHands]);

  const heroTurn = isHeroTurn(t) && !finished;
  const coach: Coach | null = useMemo(() => (heroTurn ? coachAdvice(t, hi) : null), [t, heroTurn, hi]);
  const L = heroTurn ? legal(t, hi) : null;
  useEffect(() => {
    setCustom(null);
    setPeek(false);
  }, [t.toAct, t.street]);

  const presets = useMemo(() => {
    if (!L || !L.canRaise) return [];
    const clamp = (x: number) => Math.max(L.minTo, Math.min(L.maxTo, Math.round(x)));
    const out: { label: string; to: number }[] = [];
    if (t.street === 'preflop') {
      if (t.raises <= 1) out.push({ label: '3 BB', to: clamp(t.bb * 3) });
      else out.push({ label: '3×', to: clamp(t.currentBet * 3) });
    } else {
      const after = pot(t) + (t.currentBet - hero.bet);
      out.push({ label: '½ pot', to: clamp(t.currentBet + after * 0.5) }, { label: 'Pot', to: clamp(t.currentBet + after) });
    }
    out.push({ label: 'All-in', to: L.maxTo });
    return out.filter((o, i) => out.findIndex((x) => x.to === o.to) === i);
  }, [L, t, hero.bet]);

  const act = (a: Action) => {
    if (!heroTurn || !coach) return;
    const agreed = sameKind(a.type, coach.action) || (a.type === 'call' && coach.action === 'check');
    decisions.current.push({ street: t.street, board: t.board.slice(), chose: actionLabel(a, t), choseType: a.type, coach, agreed });
    recordAnswer('pk-play', t.street === 'preflop' ? null : `pp:${t.street}`, agreed, agreed ? 4 : 1);
    setStats((s) => ({ ...s, decisions: s.decisions + 1, agreed: s.agreed + (agreed ? 1 : 0) }));
    if (cfg.flag && !agreed) {
      if (a.type === 'fold' && coach.action === 'check') flash('no', '✗ Never fold when you can check for free!');
      else flash('no', `✗ Coach preferred ${coach.headline}. ${coach.reasons[coach.reasons.length - 1]}`);
    } else if (cfg.flag && agreed) flash('ok', '✓ Good decision.');
    setT(apply(t, a));
  };

  const nextHand = () => {
    if (finished) return;
    const level = Math.floor(t.handNo / fmt.every);
    const sb = 2 ** level;
    const base = { ...t, sb, bb: sb * 2 };
    const started = startHand(base);
    const h = started.seats[hi];
    handStart.current = { stack: h.stack + h.contributed, forced: h.contributed };
    decisions.current = [];
    setReview(null);
    setToast(null);
    setT(started);
  };

  // Keyboard: F fold, C check/call, R raise, N next hand.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT') return;
      const key = e.key.toLowerCase();
      if (heroTurn && L) {
        if (key === 'f') act({ type: 'fold' });
        if (key === 'c') act(L.canCheck ? { type: 'check' } : { type: 'call' });
        if (key === 'r' && L.canRaise) act({ type: 'raise', to: coach?.to ?? presets[0]?.to ?? L.minTo });
      } else if (t.over && !finished && (key === 'n' || key === 'enter') && tag !== 'BUTTON') nextHand();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const riseAfter = (Math.floor((t.handNo - 1) / fmt.every) + 1) * fmt.every;
  const layout = LAYOUT[t.seats.length];
  const showCoach = cfg.tips || peek;
  const winnerSeats = new Set(t.winners.map((w) => w.seat));
  const heroWin = t.winners.find((w) => w.seat === hi);
  const made = hero.hole.length ? describeMadeHand(hero.hole, t.board) : null;
  const draw = hero.hole.length && t.board.length >= 3 && t.board.length < 5 ? findDraws(hero.hole, t.board) : null;
  const playersLeft = t.seats.filter((s) => s.stack > 0 || (s.hole.length && !s.folded)).length;

  if (showResults) {
    return <Results t={t} cfg={cfg} busted={busted} stats={stats} mistakes={allMistakes} onRestart={onRestart} />;
  }

  return (
    <Page title="Hold'em game" back="/play" cheat="poker" wide>
      <div className="game-bar">
        <span className="pill">🎯 {DIFFICULTY_INFO[cfg.difficulty].name}</span>
        <span className="pill">
          Blinds ${t.sb}/${t.bb}
          <span className="faint"> · rise after hand {riseAfter}</span>
        </span>
        <span className="pill">
          Hand {t.handNo}
          {Number.isFinite(fmt.maxHands) ? ` / ${fmt.maxHands}` : ''}
        </span>
        <span className="pill">👥 {playersLeft} left</span>
        <Link to="/play?game=holdem" className="btn small ghost leave">
          Leave table
        </Link>
      </div>

      <div className="ptable">
        <div className="board">
          <CardRow cards={[0, 1, 2, 3, 4].map((i) => t.board[i] ?? null)} size="sm" />
          <div className="pot">Pot ${pot(t)}</div>
        </div>
        {t.seats.map((s, i) => {
          const spot = SEAT_POS[layout[i]];
          const pos = s.hole.length ? positionOf(t, i) : null;
          const acting = !t.over && t.toAct === i;
          const out = s.stack <= 0 && !s.hole.length;
          const winnerBest = t.winners.find((w) => w.seat === i)?.best ?? [];
          return (
            <div
              key={i}
              className={`seat ${acting ? 'acting' : ''} ${s.folded ? 'folded' : ''} ${winnerSeats.has(i) && t.over ? 'winner' : ''}`}
              style={{ '--l': `${spot[0]}%`, '--t': `${spot[1]}%`, '--lm': `${spot[2]}%`, '--tm': `${spot[3]}%` } as React.CSSProperties}
            >
              {s.hole.length > 0 && !s.isHero &&
                (s.showCards ? (
                  <CardRow cards={s.hole} size="sm" overlap highlight={(c) => t.over && winnerBest.some((b) => sameCard(b, c))} />
                ) : (
                  <div className="cards overlap">
                    <PlayingCard faceDown size="sm" />
                    <PlayingCard faceDown size="sm" />
                  </div>
                ))}
              <div className="plate">
                <div className="nm">
                  {s.name} {t.button === i && <span className="dealer-btn">D</span>}
                </div>
                <div className="stk">{out ? 'Out' : `$${s.stack}`}</div>
                <div className="act">{out ? '💀' : s.lastAction || (pos ? pos.label : '')}</div>
                {!s.isHero && !out && <div className="pos-tag">{STYLE_TAG[s.style]}</div>}
              </div>
              {s.bet > 0 && !t.over && <span className="betchip">${s.bet}</span>}
            </div>
          );
        })}
      </div>

      <div className="felt mt" style={{ padding: 12 }}>
        <div className="row center" style={{ gap: 16 }}>
          <CardRow cards={hero.hole} size="lg" highlight={(c) => t.over && (heroWin?.best ?? []).some((b) => sameCard(b, c))} deal />
          <div style={{ minWidth: 170 }}>
            <div className="small" style={{ color: '#cde7da' }}>
              {hero.hole.length ? `Your seat: ${positionOf(t, hi).label} · $${hero.stack} behind` : 'Sitting out'}
            </div>
            {made && (
              <div style={{ fontWeight: 800 }}>
                {hero.folded
                  ? 'You folded'
                  : t.board.length
                    ? made.label
                    : `${handCode(hero.hole[0], hero.hole[1])} · ${TIER_INFO[tierOfCode(handCode(hero.hole[0], hero.hole[1]))].name} hand`}
              </div>
            )}
            {draw && draw.outs.length >= 4 && <div className="small">+ {draw.label} ({draw.outs.length} outs)</div>}
          </div>
        </div>
      </div>

      {heroTurn && L && coach && (
        <div className="stack mt">
          <div className="actions n3">
            <button className={`act t-red ${showCoach && coach.action === 'fold' ? 'hinted' : ''}`} onClick={() => act({ type: 'fold' })}>
              <span className="act-key">F</span>
              <span className="act-label">Fold</span>
            </button>
            {L.canCheck ? (
              <button className={`act t-blue ${showCoach && coach.action === 'check' ? 'hinted' : ''}`} onClick={() => act({ type: 'check' })}>
                <span className="act-key">C</span>
                <span className="act-label">Check</span>
              </button>
            ) : (
              <button className={`act t-blue ${showCoach && coach.action === 'call' ? 'hinted' : ''}`} onClick={() => act({ type: 'call' })}>
                <span className="act-key">C</span>
                <span className="act-label">Call ${L.toCall}</span>
                {L.toCall >= hero.stack && <span className="act-sub">All-in</span>}
              </button>
            )}
            <button
              className={`act t-green ${showCoach && coach.action === 'raise' ? 'hinted' : ''}`}
              disabled={!L.canRaise}
              onClick={() => act({ type: 'raise', to: custom ?? coach.to ?? presets[0]?.to ?? L.minTo })}
            >
              <span className="act-key">R</span>
              <span className="act-label">
                {t.currentBet === 0 ? 'Bet' : 'Raise'} {L.canRaise ? `$${custom ?? coach.to ?? presets[0]?.to ?? L.minTo}` : ''}
              </span>
            </button>
          </div>
          {L.canRaise && (
            <div className="raise-row">
              {presets.map((pr) => (
                <button key={pr.label} className={`btn small ${custom === pr.to ? 'on' : ''}`} onClick={() => setCustom(pr.to)}>
                  {pr.label} ${pr.to}
                </button>
              ))}
              {L.maxTo > L.minTo && (
                <input
                  type="range"
                  min={L.minTo}
                  max={L.maxTo}
                  value={custom ?? coach.to ?? L.minTo}
                  onChange={(e) => setCustom(Number(e.target.value))}
                  aria-label="Bet size"
                />
              )}
            </div>
          )}
          {showCoach ? (
            <CoachBox coach={coach} />
          ) : (
            <button className="btn ghost small" onClick={() => setPeek(true)} style={{ alignSelf: 'center' }}>
              🧑‍🏫 Ask the coach
            </button>
          )}
        </div>
      )}

      {!heroTurn && !t.over && (
        <div className="center muted mt">
          {hero.folded ? 'You folded. ' : hero.allIn ? "You're all-in. " : ''}
          {t.seats[t.toAct]?.name} is thinking…
        </div>
      )}

      {t.over && (
        <div className="panel stack mt hand-result">
          {t.winners.map((w, i) => (
            <div key={i} className={w.seat === hi ? 'good' : ''} style={{ fontWeight: 800, fontSize: '1.05rem' }}>
              {t.seats[w.seat].isHero ? 'You win' : `${t.seats[w.seat].name} wins`} ${w.amount}
              {w.best.length ? ` with ${w.hand}` : w.hand === 'Everyone else folded' ? ' (everyone else folded)' : ''}
            </div>
          ))}
          {review && <LossReview r={review} />}
          {finished ? (
            <button className="btn primary block" onClick={() => setShowResults(true)} autoFocus>
              See final results →
            </button>
          ) : (
            <button className="btn primary block" onClick={nextHand} autoFocus>
              Next hand <span className="key">N</span>
            </button>
          )}
        </div>
      )}

      <div className="game-foot small faint">
        {LENGTH_INFO.holdem[cfg.length].name} game · {DIFFICULTY_INFO[cfg.difficulty].holdem} · Decisions matching the coach: {stats.decisions ? Math.round((stats.agreed / stats.decisions) * 100) : 0}%
      </div>
      {toast && <Toast tone={toast.tone}>{toast.text}</Toast>}
    </Page>
  );
}

function CoachBox({ coach }: { coach: Coach }) {
  return (
    <div className="coach">
      <div className="ch">
        🧑‍🏫 Coach suggests: <span className="rec">{coach.headline}</span>
      </div>
      {coach.equity !== undefined && (
        <div>
          <div className="small">
            Win chance ≈ <strong>{Math.round(coach.equity * 100)}%</strong>
            {coach.needed !== undefined && (
              <>
                {' '}
                · Need <strong>{Math.round(coach.needed * 100)}%</strong> to call
              </>
            )}
          </div>
          <div className="meter">
            <div style={{ width: `${coach.equity * 100}%`, background: coach.needed !== undefined && coach.equity < coach.needed ? 'var(--bad)' : 'var(--good)' }} />
            {coach.needed !== undefined && <div className="need" style={{ width: `${coach.needed * 100}%` }} />}
          </div>
        </div>
      )}
      <ul className="small" style={{ marginBottom: 0 }}>
        {coach.reasons.map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ul>
    </div>
  );
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

function LossReview({ r }: { r: Review }) {
  const mistakes = r.decisions.filter((d) => !d.agreed);
  const last = r.decisions[r.decisions.length - 1];
  const lastEq = [...r.decisions].reverse().find((d) => d.coach.equity !== undefined)?.coach.equity;
  let verdict: React.ReactNode;
  if (mistakes.length === 0) {
    verdict =
      last.choseType === 'fold' ? (
        <>Folding was right. You only lost what was already in the pot, which is the cheapest way to lose a hand.</>
      ) : (
        <>
          <strong>No mistakes: this one was bad luck.</strong> Every decision matched the math
          {lastEq !== undefined ? `, and you had about a ${pct(lastEq)} chance to win when you put the last chips in` : ''}. Good decisions win over many hands, not every hand.
        </>
      );
  } else {
    const m = mistakes[0];
    verdict = (
      <>
        <strong>
          Key mistake on the {STREET[m.street].toLowerCase()}: you chose {m.chose}, the coach preferred {m.coach.headline}.
        </strong>{' '}
        {m.coach.reasons[m.coach.reasons.length - 1]}
      </>
    );
  }
  return (
    <div className={`review ${mistakes.length ? 'has-mistake' : 'clean'}`}>
      <div className="review-head">
        <span className="review-tag">Why you lost ${-r.net}</span>
        <span className="small muted">{r.outcome}</span>
      </div>
      <div className="review-cards">
        <div>
          <div className="label-sm">Your hand</div>
          <CardRow cards={r.hole} size="sm" />
        </div>
        {r.board.length > 0 && (
          <div>
            <div className="label-sm">Board</div>
            <CardRow cards={r.board} size="sm" />
          </div>
        )}
        {r.heroHand && <div className="small muted">You had {r.heroHand}.</div>}
      </div>
      <ol className="review-steps">
        {r.decisions.map((d, i) => (
          <li key={i} className={d.agreed ? 'ok' : 'no'}>
            <span className="rs-street">{STREET[d.street]}</span>
            <span className="rs-body">
              You: <strong>{d.chose}</strong> {d.agreed ? '✓' : <>✗ · Coach: <strong>{d.coach.headline}</strong></>}
              {d.coach.equity !== undefined && (
                <span className="faint">
                  {' '}
                  · win chance {pct(d.coach.equity)}
                  {d.coach.needed !== undefined ? `, needed ${pct(d.coach.needed)}` : ''}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
      <div className="review-verdict">{verdict}</div>
    </div>
  );
}

function Results({
  t, cfg, busted, stats, mistakes, onRestart,
}: {
  t: TableState;
  cfg: PlayConfig;
  busted: number[];
  stats: { hands: number; decisions: number; agreed: number; biggest: number; won: number };
  mistakes: (Decision & { handNo: number })[];
  onRestart: () => void;
}) {
  const alive = t.seats.map((s, i) => ({ s, i })).filter(({ s }) => s.stack > 0).sort((a, b) => b.s.stack - a.s.stack);
  const standings = [...alive, ...[...busted].reverse().map((i) => ({ s: t.seats[i], i }))];
  const place = standings.findIndex(({ s }) => s.isHero) + 1;
  const won = place === 1;
  const ord = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
  return (
    <Page title="Game over" back="/play" wide>
      <div className={`results-hero ${won ? 'won' : ''}`}>
        <div className="rh-medal">{won ? '🏆' : place === 2 ? '🥈' : place === 3 ? '🥉' : '🃏'}</div>
        <h1>{won ? 'You won the table!' : `You finished ${ord(place)} of ${t.seats.length}`}</h1>
        <p className="muted">
          {DIFFICULTY_INFO[cfg.difficulty].name} bots · {stats.hands} hands · {LENGTH_INFO.holdem[cfg.length].name}
        </p>
        <div className="row center">
          <button className="btn primary" onClick={onRestart} autoFocus>
            Play again
          </button>
          <Link to="/play?game=holdem" className="btn">
            Change settings
          </Link>
        </div>
      </div>
      <div className="grid-2 mt">
        <div className="panel">
          <div className="section-title" style={{ marginTop: 0 }}>Final standings</div>
          {standings.map(({ s }, i) => (
            <div key={s.name} className={`rank-row ${s.isHero ? 'me' : ''}`}>
              <span className="num">{i + 1}</span>
              <span className="info">
                <strong>{s.name}</strong>
              </span>
              <span>{s.stack > 0 ? `$${s.stack}` : 'Out'}</span>
            </div>
          ))}
        </div>
        <div className="panel">
          <div className="section-title" style={{ marginTop: 0 }}>Your game</div>
          <div className="stat-grid">
            <div><strong>{stats.hands}</strong><span>hands</span></div>
            <div><strong>{stats.won}</strong><span>pots won</span></div>
            <div><strong>${stats.biggest}</strong><span>biggest pot</span></div>
            <div><strong>{stats.decisions ? Math.round((stats.agreed / stats.decisions) * 100) : 0}%</strong><span>matched the coach</span></div>
          </div>
        </div>
      </div>
      {mistakes.length > 0 && (
        <>
          <div className="section-title">Decisions to review</div>
          <div className="stack">
            {mistakes.slice(0, 6).map((m, i) => (
              <div key={i} className="panel tight small">
                <strong>
                  Hand {m.handNo}, {STREET[m.street].toLowerCase()}:
                </strong>{' '}
                you chose <span className="bad">{m.chose}</span>, the coach preferred <span className="good">{m.coach.headline}</span>.
                <div className="muted">{m.coach.reasons[m.coach.reasons.length - 1]}</div>
              </div>
            ))}
            <Link to="/?game=poker" className="btn">
              Sharpen these spots in Practice →
            </Link>
          </div>
        </>
      )}
    </Page>
  );
}
