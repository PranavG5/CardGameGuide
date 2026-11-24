import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Page } from '../../components/Layout';
import { Seg, useHotkeys } from '../../components/ui';
import { recordAnswer, useProgress } from '../../lib/progress';
import {
  CLASS_INFO, CLASS_ORDER, LEAK_INFO, leakOf, makeSpot, spotKey,
  type HandClass, type Leak, type Spot, type SpotAction, type StreetFilter,
} from '../../lib/poker/spots';
import { choiceLabels, LeakNote, PostExplain, PreExplain, promptText, SpotTable, STREET_NAME } from '../../quiz/spotViews';

const FILTERS: StreetFilter[] = ['mixed', 'preflop', 'flop', 'turn', 'river'];

const LEAK_KEY = 'cardgameguide:spot-leaks';
const HINT_KEY = 'cardgameguide:spot-hints';

function loadLeaks(): Partial<Record<Leak, number>> {
  try {
    return JSON.parse(localStorage.getItem(LEAK_KEY) ?? '{}');
  } catch {
    return {};
  }
}
function saveLeaks(l: Partial<Record<Leak, number>>) {
  try {
    localStorage.setItem(LEAK_KEY, JSON.stringify(l));
  } catch {
    /* storage unavailable */
  }
}
function loadHints(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export default function Spots() {
  const progress = useProgress();
  const [params, setParams] = useSearchParams();
  const pf = params.get('street') as StreetFilter | null;
  const filter: StreetFilter = pf && FILTERS.includes(pf) ? pf : 'mixed';
  const [spot, setSpot] = useState<Spot>(() => makeSpot(filter));
  const [chosen, setChosen] = useState<SpotAction | null>(null);
  const [score, setScore] = useState(0);
  const [total, setTotal] = useState(0);
  const [run, setRun] = useState(0);
  const [hints, setHints] = useState(loadHints);
  const [sessionLeaks, setSessionLeaks] = useState<Partial<Record<Leak, number>>>({});
  const [leaks, setLeaks] = useState(loadLeaks);

  const deal = useCallback((f: StreetFilter = filter) => {
    setChosen(null);
    setSpot(makeSpot(f));
  }, [filter]);

  const changeFilter = (f: StreetFilter) => {
    setParams(f === 'mixed' ? {} : { street: f }, { replace: true });
    deal(f);
  };

  const toggleHints = () => {
    setHints((h) => {
      try {
        localStorage.setItem(HINT_KEY, h ? '0' : '1');
      } catch {
        /* ignore */
      }
      return !h;
    });
  };

  const answer = spot.kind === 'pre' ? spot.advice.action : spot.sol.answer;
  const canCheck = spot.kind === 'post' && spot.bet === 0;

  const choose = (a: SpotAction) => {
    if (chosen) return;
    const ok = a === answer;
    setChosen(a);
    recordAnswer('pk-spots', spotKey(spot), ok);
    setScore((s) => s + (ok ? 1 : 0));
    setTotal((t) => t + 1);
    setRun((r) => (ok ? r + 1 : 0));
    const leak = leakOf(a, answer, canCheck);
    if (leak) {
      setSessionLeaks((l) => ({ ...l, [leak]: (l[leak] ?? 0) + 1 }));
      const stored = loadLeaks();
      const next = { ...stored, [leak]: (stored[leak] ?? 0) + 1 };
      saveLeaks(next);
      setLeaks(next);
    }
  };

  const order: SpotAction[] = ['fold', 'call', 'raise'];
  useHotkeys(
    (key) => {
      const n = Number(key);
      if (n >= 1 && n <= 3 && !chosen) choose(order[n - 1]);
      else if ((key === 'Enter' || key === ' ') && chosen) deal();
    },
    [chosen, spot, filter],
  );

  const labels = choiceLabels(spot);
  const ok = chosen === answer;

  return (
    <Page title="Fold, check or raise" back="/learn/poker" cheat="poker">
      <div className="row center mb">
        <Seg
          value={filter}
          onChange={changeFilter}
          options={FILTERS.map((f) => ({ value: f, label: f === 'mixed' ? 'Mixed' : STREET_NAME[f] }))}
        />
      </div>

      <div className="scorebar">
        <div className="stats">
          <span className="pill">✅ {score}/{total}</span>
          <span className="pill">🔥 {run} in a row</span>
        </div>
        <label className="small row" style={{ gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={hints} onChange={toggleHints} />
          Show hints
        </label>
      </div>

      <div className="stack">
        <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>
          {promptText(spot)} {canCheck ? 'Check or bet?' : "What's the play?"}
        </div>

        <SpotTable spot={spot} hints={hints} revealed={!!chosen} />

        <div className="choices" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {order.map((a, i) => {
            const cls = chosen ? (a === answer ? 'correct' : a === chosen ? 'wrong' : 'dim') : '';
            return (
              <button key={a} className={`choice ${cls}`} onClick={() => choose(a)} disabled={!!chosen}>
                <span className="key">{i + 1}</span>
                <span>{labels[a]}</span>
              </button>
            );
          })}
        </div>

        {chosen && (
          <div className={`feedback ${ok ? 'ok' : 'no'}`}>
            <div className="head">{ok ? '✅ Correct!' : `❌ The math says ${labels[answer]}.`}</div>
            {spot.kind === 'post' ? <PostExplain spot={spot} chosen={chosen} /> : <PreExplain spot={spot} />}
            {!ok && <LeakNote leak={leakOf(chosen, answer, canCheck)} />}
            <button className="btn primary block mt" onClick={() => deal()} autoFocus>
              Next hand <span className="key">Enter</span>
            </button>
          </div>
        )}

        <SessionLeaks leaks={sessionLeaks} />
        <LifetimeStats spots={progress.spots} leaks={leaks} onReset={() => { saveLeaks({}); setLeaks({}); }} />
      </div>
    </Page>
  );
}

function SessionLeaks({ leaks }: { leaks: Partial<Record<Leak, number>> }) {
  const rows = (Object.entries(leaks) as [Leak, number][]).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return null;
  return (
    <div className="panel">
      <strong>Mistakes this session</strong>
      <div className="stack mt" style={{ gap: 6 }}>
        {rows.map(([k, n]) => (
          <div key={k} className="row between small" style={{ flexWrap: 'nowrap' }}>
            <span style={{ flex: 1, minWidth: 0 }}>{LEAK_INFO[k].name}</span>
            <span className="pill">{n}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const GROUP_ORDER = ['preflop', ...CLASS_ORDER] as const;

function LifetimeStats({ spots, leaks, onReset }: { spots: Record<string, { a: number; c: number }>; leaks: Partial<Record<Leak, number>>; onReset: () => void }) {
  const groups: Record<string, { a: number; c: number; check: { a: number; c: number }; bet: { a: number; c: number } }> = {};
  for (const [k, s] of Object.entries(spots)) {
    if (!k.startsWith('sp:')) continue;
    const [, street, cls, facing] = k.split(':');
    const g = street === 'preflop' ? 'preflop' : cls;
    const row = (groups[g] ??= { a: 0, c: 0, check: { a: 0, c: 0 }, bet: { a: 0, c: 0 } });
    row.a += s.a;
    row.c += s.c;
    if (street !== 'preflop') {
      const sub = facing === 'bet' ? row.bet : row.check;
      sub.a += s.a;
      sub.c += s.c;
    }
  }
  const leakRows = (Object.entries(leaks) as [Leak, number][]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (!Object.keys(groups).length) return null;
  const name = (g: string) => (g === 'preflop' ? 'Preflop' : CLASS_INFO[g as HandClass].name);
  const sub = (label: string, x: { a: number; c: number }) => (x.a ? `${label} ${Math.round((x.c / x.a) * 100)}%` : null);
  return (
    <div className="panel">
      <strong>Your accuracy by hand type</strong>
      <div className="small muted">All-time. Work on the lowest rows: that's where you lose the most.</div>
      <div className="stack mt" style={{ gap: 10 }}>
        {GROUP_ORDER.filter((g) => groups[g]).map((g) => {
          const r = groups[g];
          const acc = r.c / r.a;
          const detail = [sub('facing a bet', r.bet), sub('checked to you', r.check)].filter(Boolean).join(' · ');
          return (
            <div key={g}>
              <div className="row between small">
                <span>
                  <strong>{name(g)}</strong>
                  {g !== 'preflop' && <span className="faint"> ({CLASS_INFO[g as HandClass].example})</span>}
                </span>
                <span>
                  {r.c}/{r.a} · <strong className={acc >= 0.8 ? 'good' : acc < 0.6 ? 'bad' : ''}>{Math.round(acc * 100)}%</strong>
                </span>
              </div>
              <div className="meter">
                <div style={{ width: `${Math.round(acc * 100)}%`, background: acc >= 0.8 ? 'var(--good)' : acc < 0.6 ? 'var(--bad)' : 'var(--gold)' }} />
              </div>
              {detail && <div className="small faint">{detail}</div>}
            </div>
          );
        })}
      </div>
      {leakRows.length > 0 && (
        <>
          <div className="row between mt">
            <strong>Your most common mistakes</strong>
            <button className="btn small" onClick={onReset}>
              Reset
            </button>
          </div>
          <div className="stack" style={{ gap: 6, marginTop: 8 }}>
            {leakRows.map(([k, n]) => (
              <div key={k} className="small">
                <div className="row between" style={{ flexWrap: 'nowrap' }}>
                  <span style={{ flex: 1, minWidth: 0 }}>{LEAK_INFO[k].name}</span>
                  <span className="pill">{n}</span>
                </div>
                <div className="faint">{LEAK_INFO[k].tip}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

