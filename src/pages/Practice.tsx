import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Page } from '../components/Layout';
import { useHotkeys } from '../components/ui';
import { getProgress, levelInfo, recordAnswer, setBest, today, useProgress } from '../lib/progress';
import { dealScenario, type GameFilter, type Scenario } from '../practice/scenarios';

const FILTERS: { value: GameFilter; label: string; icon: string }[] = [
  { value: 'all', label: 'Everything', icon: '🎲' },
  { value: 'blackjack', label: 'Blackjack', icon: '🂡' },
  { value: 'poker', label: "Hold'em", icon: '♠' },
];

const AUTO_KEY = 'cardgameguide:auto-next';
const loadAuto = () => {
  try {
    return localStorage.getItem(AUTO_KEY) === '1';
  } catch {
    return false;
  }
};

/** Color family for each action so buttons read at a glance. */
function tone(value: string): string {
  if (value === 'fold' || value === 'surrender') return 't-red';
  if (value === 'raise' || value === 'double') return 't-green';
  if (value === 'stand') return 't-amber';
  if (value === 'split') return 't-violet';
  if (value === 'hit' || value === 'call') return 't-blue';
  return 't-neutral';
}

const PRAISE = ['Sharp.', 'Nailed it.', 'Textbook.', 'Clean.', 'Pro move.', 'Exactly right.', 'Spot on.'];

interface Result {
  game: Scenario['game'];
  ok: boolean;
  tag: string;
}

const rulesFromSettings = () => {
  const s = getProgress().settings;
  return { h17: s.h17, surrender: s.surrender, das: s.das };
};

export default function Practice() {
  const p = useProgress();
  const [params, setParams] = useSearchParams();
  const pf = params.get('game') as GameFilter | null;
  const filter: GameFilter = pf === 'blackjack' || pf === 'poker' ? pf : 'all';

  const [scn, setScn] = useState<Scenario>(() => dealScenario(filter, rulesFromSettings()));
  const [chosen, setChosen] = useState<string | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [run, setRun] = useState(0);
  const [bestRun, setBestRun] = useState(0);
  const [auto, setAuto] = useState(loadAuto);
  const [praise, setPraise] = useState(PRAISE[0]);
  const pending = useRef<{ filter: GameFilter; s: Scenario } | null>(null);
  const autoTimer = useRef<number | undefined>(undefined);

  // Deal the next scenario in the background while the player reads the explanation.
  const prepare = useCallback((f: GameFilter) => {
    window.setTimeout(() => {
      try {
        pending.current = { filter: f, s: dealScenario(f, rulesFromSettings()) };
      } catch {
        pending.current = null;
      }
    }, 30);
  }, []);

  const next = useCallback(
    (f: GameFilter = filter) => {
      window.clearTimeout(autoTimer.current);
      const ready = pending.current && pending.current.filter === f ? pending.current.s : null;
      pending.current = null;
      setChosen(null);
      setScn(ready ?? dealScenario(f, rulesFromSettings()));
    },
    [filter],
  );

  useEffect(() => () => window.clearTimeout(autoTimer.current), []);

  const changeFilter = (f: GameFilter) => {
    if (f === filter) return;
    setParams(f === 'all' ? {} : { game: f }, { replace: true });
    pending.current = null;
    next(f);
  };

  const choose = (value: string) => {
    if (chosen !== null) return;
    const ok = value === scn.answer;
    setChosen(value);
    recordAnswer(scn.module, scn.key, ok);
    setResults((r) => [...r, { game: scn.game, ok, tag: scn.tag }]);
    const r = ok ? run + 1 : 0;
    setRun(r);
    if (r > bestRun) setBestRun(r);
    if (ok) {
      setBest('practice-run', r);
      setPraise(PRAISE[Math.floor(Math.random() * PRAISE.length)]);
    }
    prepare(filter);
    if (ok && auto) autoTimer.current = window.setTimeout(() => next(), 1100);
  };

  useHotkeys(
    (key) => {
      const n = Number(key);
      if (n >= 1 && n <= scn.choices.length && chosen === null) choose(scn.choices[n - 1].value);
      else if ((key === 'Enter' || key === ' ' || key === 'n') && chosen !== null) next();
    },
    [scn, chosen, run, auto, filter],
  );

  const toggleAuto = () => {
    setAuto((a) => {
      try {
        localStorage.setItem(AUTO_KEY, a ? '0' : '1');
      } catch {
        /* ignore */
      }
      return !a;
    });
  };

  const answered = chosen !== null;
  const ok = chosen === scn.answer;
  const correct = results.filter((r) => r.ok).length;
  const acc = results.length ? correct / results.length : 0;
  const lvl = levelInfo(p.xp);
  const answerLabel = scn.choices.find((c) => c.value === scn.answer)?.label ?? scn.answer;
  const dailyDone = p.daily[today()] !== undefined;
  const lifetimeBest = p.best['practice-run'] ?? 0;
  const byGame = useMemo(() => {
    const g = { blackjack: { a: 0, c: 0 }, poker: { a: 0, c: 0 } };
    for (const r of results) {
      g[r.game].a++;
      if (r.ok) g[r.game].c++;
    }
    return g;
  }, [results]);

  return (
    <Page mainClass="arena-page" wide>
      <div className="arena">
        <section className="arena-main">
          <div className="arena-top">
            <div className="filter-chips" role="tablist" aria-label="Which game">
              {FILTERS.map((f) => (
                <button key={f.value} role="tab" aria-selected={filter === f.value} className={filter === f.value ? 'on' : ''} onClick={() => changeFilter(f.value)}>
                  <span aria-hidden>{f.icon}</span> {f.label}
                </button>
              ))}
            </div>
            <div className="hud">
              <span className={`hud-chip streak ${run >= 3 ? 'hot' : ''}`} title="Correct in a row">
                🔥 <strong>{run}</strong>
              </span>
              <span className="hud-chip" title="Correct this session">
                ✅ <strong>{correct}</strong>/{results.length}
              </span>
            </div>
          </div>

          <article className={`scenario ${scn.game} ${answered ? (ok ? 'is-right' : 'is-wrong') : ''}`} key={scn.uid}>
            <header className="scn-head">
              <span className={`game-badge ${scn.game}`}>{scn.game === 'blackjack' ? '🂡 Blackjack' : "♠ Texas Hold'em"}</span>
              <span className="scn-tag">{scn.tag}</span>
              <span className="scn-num">Hand #{results.length + (answered ? 0 : 1)}</span>
            </header>
            <div className="scn-prompt">{scn.prompt}</div>
            <div className="scn-table">{scn.visual(answered)}</div>

            <div className={`actions n${scn.choices.length}`}>
              {scn.choices.map((c, i) => {
                const state = answered ? (c.value === scn.answer ? 'correct' : c.value === chosen ? 'wrong' : 'dim') : '';
                return (
                  <button key={c.value} className={`act ${tone(c.value)} ${state}`} onClick={() => choose(c.value)} disabled={answered}>
                    <span className="act-key">{i + 1}</span>
                    <span className="act-label">{c.label}</span>
                    {c.sub && <span className="act-sub">{c.sub}</span>}
                  </button>
                );
              })}
            </div>

            {answered && (
              <div className={`verdict ${ok ? 'ok' : 'no'}`}>
                <div className="verdict-head">
                  <span className="verdict-icon" aria-hidden>
                    {ok ? '✓' : '✕'}
                  </span>
                  <div>
                    <div className="verdict-title">{ok ? praise : `Best play: ${answerLabel}`}</div>
                    <div className="verdict-sub">
                      {ok ? (run >= 3 ? `${run} in a row · +10 XP` : '+10 XP') : 'Streak reset · +2 XP for trying'}
                    </div>
                  </div>
                  <button className="btn primary verdict-next" onClick={() => next()} autoFocus>
                    Next hand <span className="key">Enter</span>
                  </button>
                </div>
                <div className="verdict-body">{scn.explain(chosen!)}</div>
                <div className="verdict-foot">
                  <Link to={scn.learn.to} className="learn-link">
                    📚 Learn this: {scn.learn.label} →
                  </Link>
                </div>
              </div>
            )}
          </article>

          <p className="arena-keys small faint">
            Keys: <kbd>1</kbd>–<kbd>{scn.choices.length}</kbd> to choose · <kbd>Enter</kbd> for the next hand
          </p>
        </section>

        <aside className="arena-side">
          <div className="side-card">
            <div className="side-title">This session</div>
            <div className="ring-row">
              <div className="ring" style={{ ['--p' as string]: `${Math.round(acc * 100)}` }}>
                <div>
                  <strong>{results.length ? `${Math.round(acc * 100)}%` : '–'}</strong>
                  <span>accuracy</span>
                </div>
              </div>
              <div className="ring-stats">
                <div>
                  <span>Best run</span>
                  <strong>{bestRun}</strong>
                </div>
                <div>
                  <span>All-time best</span>
                  <strong>{Math.max(lifetimeBest, bestRun)}</strong>
                </div>
                <div>
                  <span>Hands</span>
                  <strong>{results.length}</strong>
                </div>
              </div>
            </div>
            <div className="history" aria-label="Last answers">
              {results.slice(-24).map((r, i) => (
                <i key={i} className={r.ok ? 'ok' : 'no'} title={`${r.game === 'blackjack' ? 'Blackjack' : "Hold'em"}: ${r.tag}`} />
              ))}
              {[...Array(Math.max(0, 24 - results.length))].map((_, i) => (
                <i key={`e${i}`} />
              ))}
            </div>
            <div className="split-stats">
              <div>
                <span>🂡 Blackjack</span>
                <strong>{byGame.blackjack.a ? `${byGame.blackjack.c}/${byGame.blackjack.a}` : '–'}</strong>
              </div>
              <div>
                <span>♠ Hold'em</span>
                <strong>{byGame.poker.a ? `${byGame.poker.c}/${byGame.poker.a}` : '–'}</strong>
              </div>
            </div>
          </div>

          <div className="side-card">
            <div className="side-title">Level {lvl.level} · {lvl.title}</div>
            <div className="xp-bar">
              <div style={{ width: `${Math.round(lvl.frac * 100)}%` }} />
            </div>
            <div className="small faint">{lvl.need - lvl.into} XP to level {lvl.level + 1}</div>
            <label className="toggle-row">
              <input type="checkbox" checked={auto} onChange={toggleAuto} />
              <span>
                <strong>Fast mode</strong>
                <span className="small faint"> Skip ahead automatically when you're right</span>
              </span>
            </label>
          </div>

          <div className="side-links">
            <Link to="/daily" className="side-link">
              <span className="sl-ico">📅</span>
              <span>
                <strong>Daily 10</strong>
                <span className="small faint">{dailyDone ? `Done today: ${p.daily[today()]}/10` : 'Keep your streak alive'}</span>
              </span>
            </Link>
            <Link to="/play" className="side-link">
              <span className="sl-ico">🃏</span>
              <span>
                <strong>Play a full game</strong>
                <span className="small faint">Hold'em or blackjack vs bots</span>
              </span>
            </Link>
            <Link to="/learn" className="side-link">
              <span className="sl-ico">📚</span>
              <span>
                <strong>Learning mode</strong>
                <span className="small faint">Lessons, charts and drills</span>
              </span>
            </Link>
            <Link to="/settings" className="side-link">
              <span className="sl-ico">⚙️</span>
              <span>
                <strong>Table rules</strong>
                <span className="small faint">
                  {p.settings.h17 ? 'H17' : 'S17'} · {p.settings.das ? 'DAS' : 'No DAS'} · {p.settings.surrender ? 'Surrender' : 'No surrender'}
                </span>
              </span>
            </Link>
          </div>
        </aside>
      </div>
    </Page>
  );
}
