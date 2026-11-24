import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Page } from '../../components/Layout';
import { CardRow } from '../../components/PlayingCard';
import { money, Toast } from '../../components/ui';
import { type Card, shuffle } from '../../lib/cards';
import { bjValue, handTotal, isBlackjack, totalLabel, upLabel } from '../../lib/blackjack/hand';
import { dealerBust, midHandEVs, startingEVs } from '../../lib/blackjack/ev';
import { advise, INSURANCE_TIP, MOVE_LABEL, type Move, type Rules } from '../../lib/blackjack/strategy';
import {
  act, botBet, botMove, createTournament, dealerStep, dealRound, heroSeat, resolveInsurance, seatNet, seatOptions,
  type Result, type TTable,
} from '../../lib/blackjack/tournament';
import { addHands, getProgress, recordAnswer } from '../../lib/progress';
import { BJ_ROUNDS, BOT_NAMES, configFromParams, DIFFICULTY_INFO, LENGTH_INFO, type PlayConfig } from '../../lib/play/config';

const START = 1000;
const CHIPS = [
  { v: 10, color: '#2563eb' },
  { v: 25, color: '#15803d' },
  { v: 50, color: '#c2410c' },
  { v: 100, color: '#111827' },
];
const RESULT_TEXT: Record<Result, string> = { win: 'Win', lose: 'Lose', push: 'Push', blackjack: 'Blackjack!', surrender: 'Surrender', bust: 'Bust' };

interface Decision {
  cards: Card[];
  up: number;
  chose: string;
  right: string;
  ok: boolean;
  why: string;
  /** Long-run cost of the mistake in dollars per $100 bet, when known. */
  cost: number | null;
}

interface Review {
  net: number;
  decisions: Decision[];
  dealer: Card[];
  up: number;
  dealerBJ: boolean;
  results: string[];
}

export default function BlackjackGame() {
  const [params] = useSearchParams();
  const cfg = useMemo(() => configFromParams('blackjack', params), [params]);
  const [round, setRound] = useState(0);
  return <BlackjackMatch key={`${params.toString()}-${round}`} cfg={cfg} onRestart={() => setRound((r) => r + 1)} />;
}

function BlackjackMatch({ cfg, onRestart }: { cfg: PlayConfig; onRestart: () => void }) {
  const rules: Rules = useMemo(() => {
    const s = getProgress().settings;
    return { h17: s.h17, surrender: s.surrender, das: s.das };
  }, []);
  const rounds = BJ_ROUNDS[cfg.length];
  const [t, setT] = useState<TTable>(() =>
    createTournament(rules, shuffle(BOT_NAMES).slice(0, cfg.opponents).map((name) => ({ name, level: cfg.difficulty })), START),
  );
  const [bet, setBet] = useState(25);
  const [toast, setToast] = useState<{ tone: 'ok' | 'no'; text: string } | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [stats, setStats] = useState({ rounds: 0, won: 0, decisions: 0, correct: 0 });
  const [mistakes, setMistakes] = useState<Decision[]>([]);
  const [showResults, setShowResults] = useState(false);
  const decisions = useRef<Decision[]>([]);
  const settled = useRef(0);
  const toastTimer = useRef<number | undefined>(undefined);
  const delay = cfg.speed === 'fast' ? 300 : 750;
  const hi = heroSeat(t);
  const hero = t.seats[hi];
  const up = t.dealer.length ? bjValue(t.dealer[0].rank) : 0;

  const flash = (tone: 'ok' | 'no', text: string, ms = tone === 'ok' ? 1000 : 4500) => {
    window.clearTimeout(toastTimer.current);
    setToast({ tone, text });
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  };
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  // Bots play their hands, then the dealer draws, each with a short pause.
  useEffect(() => {
    if (t.phase === 'players' && t.turn >= 0 && !t.seats[t.turn].isHero) {
      const id = window.setTimeout(() => setT((prev) => (prev.phase === 'players' && prev.turn >= 0 && !prev.seats[prev.turn].isHero ? act(prev, botMove(prev)) : prev)), delay);
      return () => window.clearTimeout(id);
    }
    if (t.phase === 'dealer') {
      const id = window.setTimeout(() => setT((prev) => (prev.phase === 'dealer' ? dealerStep(prev) : prev)), delay);
      return () => window.clearTimeout(id);
    }
  }, [t, delay]);

  // Round finished.
  useEffect(() => {
    if (t.phase !== 'done' || settled.current === t.round) return;
    settled.current = t.round;
    const net = seatNet(hero) + t.heroInsuranceNet;
    if (hero.hands.length) addHands('bj');
    setStats((s) => ({ ...s, rounds: s.rounds + 1, won: s.won + (net > 0 ? 1 : 0) }));
    const ds = decisions.current;
    if (cfg.explain && net < 0) {
      setReview({
        net,
        decisions: ds,
        dealer: t.dealer,
        up,
        dealerBJ: isBlackjack(t.dealer),
        results: hero.hands.map((h) => `${totalLabel(h.cards)}: ${RESULT_TEXT[h.result!]}`),
      });
    } else setReview(null);
    if (hero.bankroll < bet) setBet(Math.max(t.minBet, Math.min(bet, Math.floor(hero.bankroll / 5) * 5)));
  }, [t, hero, cfg.explain, up, bet]);

  const over = t.phase === 'done' && (t.round >= rounds || hero.out);
  const betting = t.phase === 'betting' || (t.phase === 'done' && !over);
  const heroTurn = t.phase === 'players' && t.turn === hi;
  const opts = heroTurn ? seatOptions(t) : null;
  const hand = heroTurn ? hero.hands[hero.active] : null;
  const advice = hand && opts ? advise(hand.cards, up, rules, { canDouble: opts.double, canSplit: opts.split, canSurrender: opts.surrender }) : null;

  const deal = () => {
    if (!betting) return;
    const b = Math.max(t.minBet, Math.min(bet, hero.bankroll, t.maxBet));
    const left = rounds - t.round;
    const bets = t.seats.map((s, i) => (s.isHero ? b : botBet(t, i, left)));
    decisions.current = [];
    setReview(null);
    setToast(null);
    setT(dealRound(t, bets));
  };

  const costOf = (cards: Card[], chose: Move, right: Move, canDouble: boolean, first: boolean): number | null => {
    const v = (c: Card) => bjValue(c.rank);
    const evs: Partial<Record<Move, number>> =
      first && cards.length === 2
        ? startingEVs(v(cards[0]), v(cards[1]), up, rules)
        : midHandEVs(cards.reduce((a, c) => a + (c.rank === 14 ? 1 : Math.min(10, c.rank)), 0), cards.some((c) => c.rank === 14), up, rules, canDouble);
    if (evs[chose] === undefined || evs[right] === undefined) return null;
    return Math.max(0, Math.round((evs[right]! - evs[chose]!) * 100));
  };

  const doMove = (m: Move) => {
    if (!hand || !advice || !opts) return;
    const ok = advice.move === m;
    const first = hero.hands.length === 1 && hand.cards.length === 2 && !hand.fromSplit;
    const d: Decision = {
      cards: hand.cards.slice(),
      up,
      chose: MOVE_LABEL[m],
      right: MOVE_LABEL[advice.move],
      ok,
      why: advice.reason,
      cost: ok ? 0 : costOf(hand.cards, m, advice.move, opts.double, first),
    };
    decisions.current.push(d);
    const { total, soft } = handTotal(hand.cards);
    const key = first ? (advice.table === 'pair' ? `bj:pair:${bjValue(hand.cards[0].rank)}:${up}` : `bj:${soft ? 'soft' : 'hard'}:${total}:${up}`) : null;
    recordAnswer('bj-play', key, ok, ok ? 4 : 1);
    setStats((s) => ({ ...s, decisions: s.decisions + 1, correct: s.correct + (ok ? 1 : 0) }));
    if (!ok) setMistakes((ms) => [d, ...ms].slice(0, 20));
    if (cfg.flag) ok ? flash('ok', `✓ ${MOVE_LABEL[m]} is right.`) : flash('no', `✗ Basic strategy says ${MOVE_LABEL[advice.move]}. ${advice.reason}`);
    setT(act(t, m));
  };

  const insurance = (take: boolean) => {
    const d: Decision = { cards: hero.hands[0].cards.slice(), up: 11, chose: take ? 'Insurance' : 'No insurance', right: 'No insurance', ok: !take, why: INSURANCE_TIP, cost: null };
    decisions.current.push(d);
    recordAnswer('bj-play', null, !take, take ? 1 : 4);
    setStats((s) => ({ ...s, decisions: s.decisions + 1, correct: s.correct + (take ? 0 : 1) }));
    if (take) setMistakes((ms) => [d, ...ms].slice(0, 20));
    if (cfg.flag) take ? flash('no', `✗ ${INSURANCE_TIP}`) : flash('ok', '✓ Right: skip insurance.');
    setT(resolveInsurance(t, take));
  };

  // Keyboard: H S D P R to play, Enter to deal.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT') return;
      const key = e.key.toLowerCase();
      if (heroTurn && opts) {
        const map: Record<string, Move> = { h: 'hit', s: 'stand', d: 'double', p: 'split', r: 'surrender' };
        const m = map[key];
        if (m && opts[m]) doMove(m);
      } else if (betting && key === 'enter' && tag !== 'BUTTON') deal();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  if (showResults) return <Results t={t} cfg={cfg} stats={stats} mistakes={mistakes} onRestart={onRestart} />;

  const worth = (s: TTable['seats'][number]) => s.bankroll + (t.phase === 'done' ? 0 : s.hands.reduce((a, h) => a + h.bet, 0));
  const leader = Math.max(...t.seats.map(worth));
  const uniqueLeader = t.seats.filter((s) => worth(s) === leader).length === 1;
  const roundNet = seatNet(hero) + t.heroInsuranceNet;
  const moveBtn = (m: Move, tone: string, key: string) =>
    opts && (opts[m] || m !== 'surrender') ? (
      <button key={m} className={`act ${tone} ${cfg.tips && advice?.move === m ? 'hinted' : ''}`} disabled={!opts[m]} onClick={() => doMove(m)}>
        <span className="act-key">{key}</span>
        <span className="act-label">{MOVE_LABEL[m]}</span>
      </button>
    ) : null;

  return (
    <Page title="Blackjack tournament" back="/play" cheat="blackjack" wide>
      <div className="game-bar">
        <span className="pill">🎯 {DIFFICULTY_INFO[cfg.difficulty].name}</span>
        <span className="pill">
          Round {Math.max(1, t.round)} / {rounds}
        </span>
        <span className="pill">💵 {money(hero.bankroll)}</span>
        <span className="pill">Dealer {rules.h17 ? 'hits' : 'stands on'} soft 17 · 3:2</span>
        <Link to="/play?game=blackjack" className="btn small ghost leave">
          Leave table
        </Link>
      </div>

      <div className="felt bj-table">
        <div className="label">
          Dealer
          {t.dealer.length > 0 && (
            <span className="total" style={{ marginTop: 0, marginLeft: 8 }}>
              {t.holeRevealed ? totalLabel(t.dealer) : `Shows ${upLabel(up)}`}
            </span>
          )}
        </div>
        <div style={{ minHeight: 96 }}>
          {t.dealer.length ? (
            <CardRow cards={t.dealer} hideIndex={t.holeRevealed ? undefined : 1} center size="md" deal />
          ) : (
            <div className="center small" style={{ paddingTop: 30, color: 'rgba(230,245,238,0.6)' }}>
              Place your bet. Most money after round {rounds} wins.
            </div>
          )}
        </div>
        <div className="divider" />
        <div className="bj-seats" style={{ '--n': t.seats.length } as React.CSSProperties}>
          {t.seats.map((s, i) => {
            const net = seatNet(s);
            const isLeader = uniqueLeader && worth(s) === leader;
            return (
              <div key={i} className={`bj-seat ${s.isHero ? 'hero' : ''} ${t.turn === i ? 'acting' : ''} ${s.out ? 'out' : ''}`}>
                <div className="bj-hands">
                  {s.hands.map((h, j) => (
                    <div key={j} className={`bj-hand ${s.isHero && heroTurn && j === s.active && s.hands.length > 1 ? 'active' : ''}`}>
                      <CardRow cards={h.cards} size={s.isHero ? 'md' : 'sm'} overlap={!s.isHero} center deal />
                      <div className="bj-total">
                        {totalLabel(h.cards)}
                        {h.result && <span className={(h.net ?? 0) > 0 ? 'good' : (h.net ?? 0) < 0 ? 'bad' : ''}> · {RESULT_TEXT[h.result]}</span>}
                      </div>
                    </div>
                  ))}
                  {!s.hands.length && <div className="bj-empty">{s.out ? 'Out of chips' : 'Waiting'}</div>}
                </div>
                <div className="bj-plate">
                  <div className="nm">
                    {s.isHero ? 'You' : s.name} {isLeader && '👑'}
                  </div>
                  <div className="stk">{money(s.bankroll)}</div>
                  <div className="bj-note">
                    {s.hands.length ? `Bet ${money(s.hands.reduce((a, h) => a + h.bet, 0))}` : ''}
                    {t.phase === 'done' && s.hands.length ? <span className={net > 0 ? 'good' : net < 0 ? 'bad' : ''}> {net > 0 ? `+${money(net)}` : net < 0 ? `−${money(-net)}` : '±0'}</span> : s.note && !s.isHero ? ` · ${s.note}` : ''}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt">
        {t.phase === 'insurance' && (
          <div className="panel stack">
            <strong>The dealer shows an Ace. Insurance?</strong>
            <div className="small muted">Costs half your bet and pays 2 to 1 if the dealer has blackjack.</div>
            <div className="actions n2">
              <button className={`act t-neutral ${cfg.tips ? 'hinted' : ''}`} onClick={() => insurance(false)}>
                <span className="act-label">No insurance</span>
              </button>
              <button className="act t-neutral" onClick={() => insurance(true)} disabled={hero.bankroll < hero.hands[0].bet / 2}>
                <span className="act-label">Take insurance</span>
              </button>
            </div>
          </div>
        )}

        {heroTurn && opts && (
          <div className="stack">
            <div className="actions">
              {moveBtn('hit', 't-blue', 'H')}
              {moveBtn('stand', 't-amber', 'S')}
              {moveBtn('double', 't-green', 'D')}
              {moveBtn('split', 't-violet', 'P')}
              {moveBtn('surrender', 't-red', 'R')}
            </div>
            {cfg.tips && advice && (
              <div className="coach small">
                <div className="ch">
                  🧑‍🏫 Coach: <span className="rec">{MOVE_LABEL[advice.move]}</span>
                </div>
                {advice.reason}
              </div>
            )}
          </div>
        )}

        {t.phase === 'players' && !heroTurn && <div className="center muted">{t.seats[t.turn]?.name} is playing…</div>}
        {t.phase === 'dealer' && <div className="center muted">Dealer is drawing…</div>}

        {t.phase === 'done' && (
          <div className="panel stack hand-result">
            {hero.hands.length > 0 && (
              <div className={`center ${roundNet > 0 ? 'good' : roundNet < 0 ? 'bad' : ''}`} style={{ fontWeight: 900, fontSize: '1.25rem' }}>
                {roundNet > 0 ? `You won ${money(roundNet)}` : roundNet < 0 ? `You lost ${money(-roundNet)}` : 'Push: bet returned'}
              </div>
            )}
            {review && <LossReview r={review} rules={rules} />}
            {over && (
              <button className="btn primary block" onClick={() => setShowResults(true)} autoFocus>
                See final results →
              </button>
            )}
          </div>
        )}

        {betting && (
          <div className="panel stack mt">
            <div className="row between">
              <span>
                Your bet: <strong className="gold-text">{money(Math.min(bet, hero.bankroll))}</strong>
              </span>
              <span className="small faint">
                Min {money(t.minBet)} · max {money(t.maxBet)}
              </span>
            </div>
            <div className="chip-stack">
              {CHIPS.map((c) => (
                <button key={c.v} className="chip" style={{ background: c.color }} onClick={() => setBet((b) => Math.min(hero.bankroll, t.maxBet, b + c.v))} disabled={c.v > hero.bankroll}>
                  ${c.v}
                </button>
              ))}
              <button className="btn small ghost" onClick={() => setBet(t.minBet)}>
                Reset
              </button>
            </div>
            <button className="btn primary block" onClick={deal} autoFocus={t.phase === 'betting'}>
              Deal round {t.round + 1} · {money(Math.max(t.minBet, Math.min(bet, hero.bankroll)))} <span className="key">Enter</span>
            </button>
            {rounds - t.round <= 3 && hero.bankroll < leader && (
              <div className="small callout" style={{ margin: 0 }}>
                {rounds - t.round} round{rounds - t.round > 1 ? 's' : ''} left and you're behind the leader by {money(leader - hero.bankroll)}. In tournaments, a bigger bet is often your only way to catch up.
              </div>
            )}
          </div>
        )}
      </div>

      <div className="game-foot small faint">
        {LENGTH_INFO.blackjack[cfg.length].name} tournament · {DIFFICULTY_INFO[cfg.difficulty].blackjack} · Correct decisions: {stats.decisions ? Math.round((stats.correct / stats.decisions) * 100) : 0}%
      </div>
      {toast && <Toast tone={toast.tone}>{toast.text}</Toast>}
    </Page>
  );
}

function LossReview({ r, rules }: { r: Review; rules: Rules }) {
  const mistakes = r.decisions.filter((d) => !d.ok);
  const d = handTotal(r.dealer).total;
  const dealerLine = r.dealerBJ ? 'The dealer had blackjack.' : d > 21 ? `The dealer busted with ${d}.` : `The dealer finished with ${d}.`;
  let verdict: React.ReactNode;
  if (r.dealerBJ && !mistakes.length) verdict = <>The dealer had blackjack, so the hand was over before you could act. Nothing you could have done.</>;
  else if (!mistakes.length)
    verdict = (
      <>
        <strong>You played it perfectly: this one was bad luck.</strong> With {r.up === 11 ? 'an Ace' : `a ${upLabel(r.up)}`} showing, the dealer only busts about{' '}
        {Math.round(dealerBust(r.up, rules.h17) * 100)}% of the time, so even the right play loses plenty of hands. Basic strategy wins by losing less over many rounds.
      </>
    );
  else {
    const m = mistakes[0];
    verdict = (
      <>
        <strong>
          Mistake: with {totalLabel(m.cards)} against {upLabel(m.up)} you chose {m.chose}; the right play is {m.right}.
        </strong>{' '}
        {m.why}
        {m.cost ? <span className="faint"> That mistake costs about ${m.cost} per $100 bet over the long run.</span> : null}
      </>
    );
  }
  return (
    <div className={`review ${mistakes.length ? 'has-mistake' : 'clean'}`}>
      <div className="review-head">
        <span className="review-tag">Why you lost ${-r.net}</span>
        <span className="small muted">
          {dealerLine} {r.results.join(' · ')}
        </span>
      </div>
      {r.decisions.length > 0 && (
        <ol className="review-steps">
          {r.decisions.map((x, i) => (
            <li key={i} className={x.ok ? 'ok' : 'no'}>
              <span className="rs-street">
                {totalLabel(x.cards)} v {upLabel(x.up)}
              </span>
              <span className="rs-body">
                You: <strong>{x.chose}</strong> {x.ok ? '✓' : <>✗ · Best: <strong>{x.right}</strong></>}
              </span>
            </li>
          ))}
        </ol>
      )}
      <div className="review-verdict">{verdict}</div>
    </div>
  );
}

function Results({ t, cfg, stats, mistakes, onRestart }: { t: TTable; cfg: PlayConfig; stats: { rounds: number; won: number; decisions: number; correct: number }; mistakes: Decision[]; onRestart: () => void }) {
  const standings = t.seats.slice().sort((a, b) => b.bankroll - a.bankroll);
  const place = standings.findIndex((s) => s.isHero) + 1;
  const hero = t.seats[heroSeat(t)];
  const won = place === 1;
  const ord = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
  return (
    <Page title="Tournament over" back="/play" wide>
      <div className={`results-hero ${won ? 'won' : ''}`}>
        <div className="rh-medal">{won ? '🏆' : place === 2 ? '🥈' : place === 3 ? '🥉' : '🃏'}</div>
        <h1>{won ? 'You won the tournament!' : `You finished ${ord(place)} of ${t.seats.length}`}</h1>
        <p className="muted">
          {DIFFICULTY_INFO[cfg.difficulty].name} bots · {stats.rounds} rounds · finished with {money(hero.bankroll)} ({hero.bankroll >= START ? '+' : '−'}
          {money(Math.abs(hero.bankroll - START))})
        </p>
        <div className="row center">
          <button className="btn primary" onClick={onRestart} autoFocus>
            Play again
          </button>
          <Link to="/play?game=blackjack" className="btn">
            Change settings
          </Link>
        </div>
      </div>
      <div className="grid-2 mt">
        <div className="panel">
          <div className="section-title" style={{ marginTop: 0 }}>Final standings</div>
          {standings.map((s, i) => (
            <div key={s.name} className={`rank-row ${s.isHero ? 'me' : ''}`}>
              <span className="num">{i + 1}</span>
              <span className="info">
                <strong>{s.isHero ? 'You' : s.name}</strong>
              </span>
              <span>{money(s.bankroll)}</span>
            </div>
          ))}
        </div>
        <div className="panel">
          <div className="section-title" style={{ marginTop: 0 }}>Your game</div>
          <div className="stat-grid">
            <div><strong>{stats.rounds}</strong><span>rounds</span></div>
            <div><strong>{stats.won}</strong><span>rounds won</span></div>
            <div><strong>{stats.decisions ? Math.round((stats.correct / stats.decisions) * 100) : 0}%</strong><span>correct plays</span></div>
            <div><strong>{mistakes.length}</strong><span>mistakes</span></div>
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
                  {totalLabel(m.cards)} vs {upLabel(m.up)}:
                </strong>{' '}
                you chose <span className="bad">{m.chose}</span>, best is <span className="good">{m.right}</span>.<div className="muted">{m.why}</div>
              </div>
            ))}
            <Link to="/?game=blackjack" className="btn">
              Drill these in Practice →
            </Link>
          </div>
        </>
      )}
    </Page>
  );
}
