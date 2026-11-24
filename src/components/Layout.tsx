import { type ReactNode, useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { levelInfo, useProgress } from '../lib/progress';
import { Modal } from './ui';
import { RankingsList } from './RankingsList';
import { StrategyChart } from './StrategyChart';

interface PageProps {
  title?: string;
  back?: string;
  wide?: boolean;
  children: ReactNode;
  /** Which quick reference the cheat-sheet button opens. */
  cheat?: 'poker' | 'blackjack';
  /** Extra class on <main>, for full-bleed screens like Practice. */
  mainClass?: string;
}

/** Which top-level mode a path belongs to, for highlighting the nav. */
export function modeOf(pathname: string): 'practice' | 'play' | 'learn' | 'stats' | 'settings' {
  if (pathname === '/' || pathname.startsWith('/daily')) return 'practice';
  if (pathname === '/play' || pathname.startsWith('/play/')) return 'play';
  if (pathname.startsWith('/progress')) return 'stats';
  if (pathname.startsWith('/settings')) return 'settings';
  return 'learn';
}

const NAV = [
  { to: '/', mode: 'practice', label: 'Practice', icon: '🎯' },
  { to: '/play', mode: 'play', label: 'Play', icon: '🃏' },
  { to: '/learn', mode: 'learn', label: 'Learn', icon: '📚' },
  { to: '/progress', mode: 'stats', label: 'Stats', icon: '📈' },
  { to: '/settings', mode: 'settings', label: 'Settings', icon: '⚙️' },
] as const;

export function Page({ title, back, wide, children, cheat, mainClass }: PageProps) {
  const p = useProgress();
  const nav = useNavigate();
  const loc = useLocation();
  const lvl = levelInfo(p.xp);
  const mode = modeOf(loc.pathname);
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    document.title = title ? `${title} · Card Game Guide` : 'Card Game Guide: Practice Blackjack & Poker';
  }, [title]);
  // Go back inside the app when we came from another page here, otherwise to the parent page.
  const goBack = () => (loc.key !== 'default' ? nav(-1) : nav(back ?? '/'));
  return (
    <div className={`app ${p.settings.fourColor ? 'four-color' : ''}`}>
      <header className="topbar">
        <div className="topbar-inner">
          {back !== undefined && (
            <button className="back" onClick={goBack} aria-label="Back">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>
          )}
          <Link to="/" className={`brand ${title ? 'has-title' : ''}`} aria-label="Card Game Guide home">
            <span className="logo" aria-hidden>
              <span>A</span>
            </span>
            <span className="brand-name">Card Game Guide</span>
          </Link>
          {title && <div className="title">{title}</div>}
          <nav className="modenav" aria-label="Modes">
            {NAV.slice(0, 3).map((n) => (
              <NavLink key={n.to} to={n.to} className={mode === n.mode ? 'on' : ''}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="right">
            {cheat && (
              <button className="icon-btn" onClick={() => setSheet(true)} title="Cheat sheet">
                📋 <span className="hide-xs">Cheat sheet</span>
              </button>
            )}
            <Link to="/progress" className="lvl-pill" title={`Level ${lvl.level} ${lvl.title}`}>
              <span className="lvl-ring" style={{ ['--p' as string]: `${Math.round(lvl.frac * 100)}` }}>
                <span>{lvl.level}</span>
              </span>
              <span className="hide-xs">{p.streak > 0 ? `🔥 ${p.streak}` : lvl.title}</span>
            </Link>
            <Link to="/settings" className="icon-btn only-desktop" title="Settings" aria-label="Settings">
              ⚙️
            </Link>
          </div>
        </div>
      </header>
      <main className={`page ${wide ? 'wide' : ''} ${mainClass ?? ''}`}>{children}</main>
      <footer className="footer">
        For learning only. No real money is used. Even perfect play can't beat the house edge in the long run.
        <br />
        If gambling stops being fun, help is available at{' '}
        <a href="https://www.ncpgambling.org/help-treatment/" target="_blank" rel="noreferrer">
          ncpgambling.org
        </a>{' '}
        or 1-800-GAMBLER.
      </footer>
      <nav className="tabbar" aria-label="Main">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} className={mode === n.mode ? 'on' : ''}>
            <span className="ti" aria-hidden>
              {n.icon}
            </span>
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
      {sheet && cheat === 'poker' && (
        <Modal title="Poker hand rankings" onClose={() => setSheet(false)}>
          <RankingsList compact />
        </Modal>
      )}
      {sheet && cheat === 'blackjack' && (
        <Modal title="Blackjack basic strategy" onClose={() => setSheet(false)}>
          <StrategyChart />
        </Modal>
      )}
    </div>
  );
}

export function ScrollToTop() {
  const { pathname } = useLocation();
  // Braces matter: newer browsers return a Promise from scrollTo, and React
  // would treat a returned value as a cleanup function and crash on navigation.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}
