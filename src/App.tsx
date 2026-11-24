import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ScrollToTop } from './components/Layout';
import Practice from './pages/Practice';

const Learn = lazy(() => import('./pages/Learn'));
const PlaySetup = lazy(() => import('./pages/play/PlaySetup'));
const PlayHoldem = lazy(() => import('./pages/play/PokerGame'));
const PlayBlackjack = lazy(() => import('./pages/play/BlackjackGame'));
const BjLearn = lazy(() => import('./pages/blackjack/Learn'));
const BjChart = lazy(() => import('./pages/blackjack/Chart'));
const BjPractice = lazy(() => import('./pages/blackjack/Practice'));
const BjDrill = lazy(() => import('./pages/blackjack/Drill'));
const BjPlay = lazy(() => import('./pages/blackjack/Play'));
const BjCounting = lazy(() => import('./pages/blackjack/Counting'));
const BjOdds = lazy(() => import('./pages/blackjack/Odds'));
const PkLearn = lazy(() => import('./pages/poker/Learn'));
const PkRankings = lazy(() => import('./pages/poker/Rankings'));
const PkStarting = lazy(() => import('./pages/poker/StartingHands'));
const PkPreflop = lazy(() => import('./pages/poker/Preflop'));
const PkShowdown = lazy(() => import('./pages/poker/Showdown'));
const PkDraws = lazy(() => import('./pages/poker/Draws'));
const PkPotOdds = lazy(() => import('./pages/poker/PotOdds'));
const PkPlay = lazy(() => import('./pages/poker/Play'));
const PkCalc = lazy(() => import('./pages/poker/Calculator'));
const PkSpots = lazy(() => import('./pages/poker/Spots'));
const Daily = lazy(() => import('./pages/Daily'));
const Glossary = lazy(() => import('./pages/Glossary'));
const ProgressPage = lazy(() => import('./pages/ProgressPage'));
const Settings = lazy(() => import('./pages/Settings'));
const NotFound = lazy(() => import('./pages/NotFound'));

export default function App() {
  return (
    <>
      <ScrollToTop />
      <ErrorBoundary>
        <Suspense fallback={<div className="loading-screen"><div className="loader" aria-hidden /><span>Shuffling…</span></div>}>
          <Routes>
            <Route path="/" element={<Practice />} />
            <Route path="/practice" element={<Navigate to="/" replace />} />
            <Route path="/play" element={<PlaySetup />} />
            <Route path="/play/holdem" element={<PlayHoldem />} />
            <Route path="/play/blackjack" element={<PlayBlackjack />} />
            <Route path="/play/*" element={<Navigate to="/play" replace />} />
            <Route path="/learn" element={<Learn />} />
            <Route path="/learn/:game" element={<Learn />} />
            <Route path="/blackjack" element={<Navigate to="/learn/blackjack" replace />} />
            <Route path="/blackjack/learn" element={<BjLearn />} />
            <Route path="/blackjack/chart" element={<BjChart />} />
            <Route path="/blackjack/practice" element={<BjPractice />} />
            <Route path="/blackjack/drill" element={<BjDrill />} />
            <Route path="/blackjack/play" element={<BjPlay />} />
            <Route path="/blackjack/counting" element={<BjCounting />} />
            <Route path="/blackjack/odds" element={<BjOdds />} />
            <Route path="/poker" element={<Navigate to="/learn/poker" replace />} />
            <Route path="/poker/learn" element={<PkLearn />} />
            <Route path="/poker/rankings" element={<PkRankings />} />
            <Route path="/poker/starting-hands" element={<PkStarting />} />
            <Route path="/poker/preflop" element={<PkPreflop />} />
            <Route path="/poker/showdown" element={<PkShowdown />} />
            <Route path="/poker/draws" element={<PkDraws />} />
            <Route path="/poker/pot-odds" element={<PkPotOdds />} />
            <Route path="/poker/play" element={<PkPlay />} />
            <Route path="/poker/calculator" element={<PkCalc />} />
            <Route path="/poker/spots" element={<PkSpots />} />
            <Route path="/daily" element={<Daily />} />
            <Route path="/glossary" element={<Glossary />} />
            <Route path="/progress" element={<ProgressPage />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </>
  );
}
