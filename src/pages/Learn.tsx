import { Link, Navigate, useParams } from 'react-router-dom';
import { Page } from '../components/Layout';
import { PlayingCard } from '../components/PlayingCard';
import { ProgressBar, Tile } from '../components/ui';
import { parseCard } from '../lib/cards';
import { BJ_PATH, nextStep, pathProgress, PK_PATH, type Step } from '../lib/paths';
import { levelInfo, today, useProgress } from '../lib/progress';

type GameKey = 'blackjack' | 'poker';

const LAST_KEY = 'cardgameguide:learn-game';
function lastGame(): GameKey {
  try {
    return localStorage.getItem(LAST_KEY) === 'poker' ? 'poker' : 'blackjack';
  } catch {
    return 'blackjack';
  }
}

interface Extra {
  to: string;
  icon: string;
  name: string;
  desc: string;
}

const EXTRAS: Record<GameKey, { drills: Extra[]; deeper: Extra[] }> = {
  blackjack: {
    drills: [
      { to: '/blackjack/practice', icon: '🎯', name: 'Strategy trainer', desc: 'Opening hands only, with "practice my mistakes"' },
      { to: '/blackjack/drill', icon: '⚡', name: 'Speed drill', desc: '60 seconds, as many right as you can' },
      { to: '/blackjack/play', icon: '🃏', name: 'Full table with a coach', desc: 'Bet, play, and get flagged on mistakes' },
      { to: '/blackjack/counting', icon: '🧠', name: 'Card counting basics', desc: 'Hi-Lo values and running-count drill' },
    ],
    deeper: [
      { to: '/blackjack/chart', icon: '🗺️', name: 'Basic strategy chart', desc: 'Tap any square to see why' },
      { to: '/blackjack/odds', icon: '📊', name: 'Why the chart works', desc: 'Dealer bust odds and costly mistakes' },
    ],
  },
  poker: {
    drills: [
      { to: '/poker/spots', icon: '🎲', name: 'Decision lab', desc: 'Fold, check or raise, filtered by street' },
      { to: '/poker/preflop?mode=sprint', icon: '⚡', name: 'Play-or-fold sprint', desc: '60 seconds of preflop calls' },
      { to: '/poker/rankings?tab=race', icon: '🏁', name: 'Rankings race', desc: 'Which hand wins? Beat the clock' },
      { to: '/poker/play', icon: '🃏', name: '6-player table', desc: 'Bots with real styles, plus a live coach' },
    ],
    deeper: [
      { to: '/poker/starting-hands', icon: '✋', name: 'Starting hand chart', desc: 'Every two-card hand by position' },
      { to: '/poker/calculator', icon: '🧮', name: 'Odds calculator', desc: 'Your win chance in any spot' },
    ],
  },
};

const INFO: Record<GameKey, { name: string; blurb: string; cards: string[]; path: Step[]; lessons: string }> = {
  blackjack: {
    name: 'Blackjack',
    blurb: 'Beat the dealer to 21. One chart cuts the house edge to about half a percent.',
    cards: ['As', 'Kh'],
    path: BJ_PATH,
    lessons: '/blackjack/learn',
  },
  poker: {
    name: "Texas Hold'em",
    blurb: 'Make the best five-card hand. Learn which hands to play, when to fold, and how to read the odds.',
    cards: ['Qs', 'Qd'],
    path: PK_PATH,
    lessons: '/poker/learn',
  },
};

export default function Learn() {
  const { game } = useParams();
  const p = useProgress();
  if (game !== undefined && game !== 'blackjack' && game !== 'poker') return <Navigate to="/learn" replace />;
  const g: GameKey = (game as GameKey | undefined) ?? lastGame();
  try {
    localStorage.setItem(LAST_KEY, g);
  } catch {
    /* ignore */
  }
  const info = INFO[g];
  const prog = pathProgress(info.path, p);
  const next = nextStep(info.path, p);
  const lvl = levelInfo(p.xp);
  const dailyDone = p.daily[today()];

  return (
    <Page title={game ? info.name : undefined} back={game ? '/learn' : undefined} cheat={g}>
      <section className="learn-hero">
        <div className="lh-text">
          <div className="eyebrow">Learning mode</div>
          <h1>Master the fundamentals.</h1>
          <p>Short lessons, the charts the pros use, and focused drills. When you're ready, put it to the test in Practice.</p>
        </div>
        <Link to="/" className="btn primary lh-cta">
          🎯 Go practice
        </Link>
      </section>

      <div className="game-switch" role="tablist" aria-label="Choose a game">
        {(['blackjack', 'poker'] as GameKey[]).map((k) => {
          const pr = pathProgress(INFO[k].path, p);
          return (
            <Link key={k} to={`/learn/${k}`} role="tab" aria-selected={g === k} className={`gs-card ${k} ${g === k ? 'on' : ''}`} replace>
              <div className="gs-cards" aria-hidden>
                {INFO[k].cards.map((c, i) => (
                  <span key={c} style={{ marginLeft: i ? -22 : 0, transform: `rotate(${i ? 8 : -6}deg)` }}>
                    <PlayingCard card={parseCard(c)} size="sm" />
                  </span>
                ))}
              </div>
              <div className="gs-body">
                <div className="gs-name">{INFO[k].name}</div>
                <div className="gs-meta">{Math.round(pr * 100)}% of the path done</div>
                <ProgressBar value={pr} />
              </div>
            </Link>
          );
        })}
      </div>

      <div className="learn-grid">
        <div>
          <div className="section-title">
            Your {info.name} path <span className="faint">· {Math.round(prog * 100)}%</span>
          </div>
          <p className="small muted" style={{ marginTop: -4 }}>
            {info.blurb}
          </p>
          <div className="path">
            {info.path.map((s, i) => {
              const d = s.done(p);
              return (
                <Tile
                  key={s.id}
                  to={s.to}
                  step={i + 1}
                  done={d >= 1}
                  next={next?.id === s.id}
                  icon={s.icon}
                  name={s.name}
                  desc={d > 0 && d < 1 ? `${s.desc} · ${Math.round(d * 100)}%` : s.desc}
                />
              );
            })}
          </div>
          {!next && <div className="callout good small mt">🎓 Path complete. Keep it sharp in Practice mode, where every hand is a new situation.</div>}
        </div>

        <div>
          <div className="section-title">Drills & games</div>
          <div className="stack">
            {EXTRAS[g].drills.map((x) => (
              <Tile key={x.to} {...x} />
            ))}
          </div>
          <div className="section-title">Reference</div>
          <div className="stack">
            <Tile to={info.lessons} icon="📖" name="All lessons" desc="Jump to any lesson, in any order" />
            {EXTRAS[g].deeper.map((x) => (
              <Tile key={x.to} {...x} />
            ))}
            <Tile to="/glossary" icon="🔤" name="Glossary" desc="Every term explained simply" />
          </div>
        </div>
      </div>

      <div className="section-title">Keep it going</div>
      <div className="grid-2">
        <Tile
          to="/daily"
          icon="📅"
          name="Daily challenge"
          desc={dailyDone !== undefined ? `Done today: ${dailyDone}/10. Back tomorrow for your streak.` : '10 mixed questions from both games, about 3 minutes'}
          right={<span className="check">{dailyDone !== undefined ? '✅' : '▶️'}</span>}
        />
        <Tile to="/progress" icon="📈" name={`Level ${lvl.level} · ${lvl.title}`} desc={`${p.xp} XP · weak spots and accuracy by skill`} />
      </div>
    </Page>
  );
}
