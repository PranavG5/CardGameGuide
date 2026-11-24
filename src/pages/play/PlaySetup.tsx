import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Page } from '../../components/Layout';
import { PlayingCard } from '../../components/PlayingCard';
import { parseCard } from '../../lib/cards';
import {
  DIFFICULTY_INFO, gamePath, LENGTH_INFO, loadLast, MAX_OPPONENTS, saveLast,
  type Difficulty, type Length, type PlayConfig, type PlayGame,
} from '../../lib/play/config';

const GAMES: { id: PlayGame; name: string; blurb: string; cards: string[] }[] = [
  { id: 'holdem', name: "Texas Hold'em", blurb: 'Knockout game against up to 5 bots. Last one with chips wins.', cards: ['As', 'Kd'] },
  { id: 'blackjack', name: 'Blackjack tournament', blurb: 'You and up to 4 bots vs the dealer. Most money after the last round wins.', cards: ['Ah', 'Js'] },
];

export default function PlaySetup() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const game: PlayGame = params.get('game') === 'blackjack' ? 'blackjack' : 'holdem';
  const [cfgs, setCfgs] = useState<Record<PlayGame, PlayConfig>>(() => ({ holdem: loadLast('holdem'), blackjack: loadLast('blackjack') }));
  const c = cfgs[game];
  const set = (patch: Partial<PlayConfig>) => setCfgs((all) => ({ ...all, [game]: { ...all[game], ...patch } }));

  const start = (cfg: PlayConfig) => {
    saveLast(cfg);
    nav(gamePath(cfg));
  };

  return (
    <Page title="Play" wide>
      <section className="learn-hero play-hero">
        <div className="lh-text">
          <div className="eyebrow">Play mode</div>
          <h1>Sit down and play.</h1>
          <p>Full games against bots. No money, no sign-up, nothing at stake. Leave whenever you want.</p>
        </div>
        <button className="btn primary lh-cta" onClick={() => start(c)}>
          ▶ Quick game
        </button>
      </section>

      <div className="game-switch">
        {GAMES.map((g) => (
          <button
            key={g.id}
            className={`gs-card ${game === g.id ? 'on' : ''}`}
            onClick={() => setParams(g.id === 'holdem' ? {} : { game: g.id }, { replace: true })}
            aria-pressed={game === g.id}
            style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit' }}
          >
            <div className="gs-cards" aria-hidden>
              {g.cards.map((cd, i) => (
                <span key={cd} style={{ marginLeft: i ? -22 : 0, transform: `rotate(${i ? 8 : -6}deg)` }}>
                  <PlayingCard card={parseCard(cd)} size="sm" />
                </span>
              ))}
            </div>
            <div className="gs-body">
              <div className="gs-name">{g.name}</div>
              <div className="gs-meta">{g.blurb}</div>
            </div>
          </button>
        ))}
      </div>

      <div className="setup">
        <div className="setup-block">
          <div className="section-title">Difficulty</div>
          <div className="opt-grid three">
            {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
              <button key={d} className={`opt ${c.difficulty === d ? 'on' : ''} lvl-${d}`} onClick={() => set({ difficulty: d })} aria-pressed={c.difficulty === d}>
                <span className="opt-name">{DIFFICULTY_INFO[d].name}</span>
                <span className="opt-desc">{DIFFICULTY_INFO[d][game]}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="setup-block">
          <div className="section-title">Game length</div>
          <div className="opt-grid three">
            {(['quick', 'standard', 'long'] as Length[]).map((l) => (
              <button key={l} className={`opt ${c.length === l ? 'on' : ''}`} onClick={() => set({ length: l })} aria-pressed={c.length === l}>
                <span className="opt-name">{LENGTH_INFO[game][l].name}</span>
                <span className="opt-desc">{LENGTH_INFO[game][l].desc}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="setup-row">
          <div className="setup-block">
            <div className="section-title">Opponents</div>
            <div className="stepper">
              <button onClick={() => set({ opponents: Math.max(1, c.opponents - 1) })} disabled={c.opponents <= 1} aria-label="Fewer opponents">
                −
              </button>
              <div>
                <strong>{c.opponents}</strong> bot{c.opponents > 1 ? 's' : ''}
              </div>
              <button onClick={() => set({ opponents: Math.min(MAX_OPPONENTS[game], c.opponents + 1) })} disabled={c.opponents >= MAX_OPPONENTS[game]} aria-label="More opponents">
                +
              </button>
            </div>
            <div className="small faint" style={{ marginTop: 6 }}>
              {game === 'holdem' ? (c.opponents === 1 ? 'Heads-up: you play every hand.' : 'More players means stronger hands win.') : 'Bots sit beside you and play the same dealer.'}
            </div>
          </div>
          <div className="setup-block">
            <div className="section-title">Bot speed</div>
            <div className="seg">
              <button className={c.speed === 'relaxed' ? 'on' : ''} onClick={() => set({ speed: 'relaxed' })}>
                Relaxed
              </button>
              <button className={c.speed === 'fast' ? 'on' : ''} onClick={() => set({ speed: 'fast' })}>
                Fast
              </button>
            </div>
          </div>
        </div>

        <div className="setup-block">
          <div className="section-title">Coaching</div>
          <div className="panel" style={{ paddingTop: 4, paddingBottom: 4 }}>
            <label className="switch">
              <div>
                <div style={{ fontWeight: 700 }}>Explain every hand I lose</div>
                <div className="small muted">After a losing hand, see each decision you made, what the math preferred, and whether it was a mistake or just bad luck.</div>
              </div>
              <input type="checkbox" checked={c.explain} onChange={(e) => set({ explain: e.target.checked })} />
            </label>
            <label className="switch">
              <div>
                <div style={{ fontWeight: 700 }}>Flag mistakes as I play</div>
                <div className="small muted">A quick note pops up right after a decision the coach disagrees with.</div>
              </div>
              <input type="checkbox" checked={c.flag} onChange={(e) => set({ flag: e.target.checked })} />
            </label>
            <label className="switch">
              <div>
                <div style={{ fontWeight: 700 }}>Show the coach's tip on my turn</div>
                <div className="small muted">Highlights the recommended play before you choose. Great for your first games.</div>
              </div>
              <input type="checkbox" checked={c.tips} onChange={(e) => set({ tips: e.target.checked })} />
            </label>
          </div>
        </div>

        <button className="btn primary block start-btn" onClick={() => start(c)}>
          Start {game === 'holdem' ? "Hold'em" : 'blackjack'} game ▶
        </button>
        <p className="small faint center">
          Games are just for fun and practice. Nothing is saved except XP and your stats. Want the fundamentals first? Try <Link to="/learn">Learning mode</Link>.
        </p>
      </div>
    </Page>
  );
}
