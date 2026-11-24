# Card Game Guide

A trainer for **Blackjack** and **Texas Hold'em**. No sign-up, no real money. Progress is saved in the browser.

The site has two modes:

- **Practice** (the home page, `/`): log on and get a completely random decision from either game, graded instantly with the reasoning and the math. Opening blackjack hands, hands after drawing, insurance and even money (with and without a count), table and bankroll choices, Hold'em preflop and flop/turn/river spots against simulated ranges, pot-odds calls and showdown reads. Filter by game, track your streak and accuracy, and jump to the lesson behind any mistake.
- **Play** (`/play`): full games against bots, no stakes. Texas Hold'em knockout (up to 5 bots, rising blinds, last one with chips wins) or a blackjack tournament (you and up to 4 bots vs the dealer, most money after the last round wins). Before each game choose difficulty (easy, medium, hard bots), length, number of opponents and bot speed, plus coaching options: explain every hand you lose (each decision vs. the math, and whether it was a mistake or bad luck), flag mistakes as you play, or show the coach's tip on your turn. "Quick game" starts instantly with your last settings.
- **Learn** (`/learn`): every lesson, chart, drill, full-table game and reference tool, organized into a guided path per game.

## What's inside Learn mode

**Blackjack** and **Texas Hold'em** players. No sign-up, no real money. Progress is saved in the browser.

## What's inside

**Blackjack**
- 7 bite-size lessons with a quick check on each idea
- Interactive basic strategy chart (tap any square to see why), adjustable for dealer hits/stands soft 17, surrender, and double after split
- Practice hands with instant feedback: the reason, the chart cell, and the long-run result of every option in dollars per $100 bet
- 60-second speed drill (memory game) with mistake review
- Full blackjack table with a coach that flags mistakes, optional hints, splits/doubles/insurance/surrender, and a 6-deck shoe
- "Why the chart works": dealer outcome odds by upcard and what common mistakes cost
- Card counting intro with Hi-Lo value drill and running-count drill

**Texas Hold'em**
- 8 lessons: rules, betting rounds, actions, position, starting hands, reading the flop, outs and pot odds, beginner mistakes
- Hand rankings: cheat sheet, "which wins?", name-that-hand (5 and 7 cards), timed rankings race
- Starting hand chart (13×13) filtered by position, plus a hand-group memory quiz
- Preflop practice by seat and action, plus a 60-second play-or-fold sprint
- "Who wins?" showdown reading with kicker explanations
- Draws and outs trainer with the rule of 2 and 4
- Pot odds trainer (find the price, call or fold)
- 6-player table vs. bots with different styles and a live coach (hand strength, win chance, pot odds, suggested action)
- Odds calculator

**Everywhere**
- Guided learning path per game, XP/levels, daily streak, daily 10-question challenge
- Spaced repetition: missed spots come back until you get them right twice in a row ("Practice my mistakes")
- Progress page with weak spots and accuracy by skill
- Glossary, cheat-sheet button on every game page, four-color deck option, keyboard shortcuts, mobile-first layout

## Development

```bash
npm install
npm run dev      # local dev server
npm test         # logic tests (hand evaluator, strategy vs. EV math, engines)
npm run build    # typecheck + production build to dist/
```

Built with Vite, React and TypeScript. Deployed on Vercel as a static single-page app (`vercel.json` rewrites all routes to `index.html`).

## How the advice is checked

- The blackjack chart is verified in tests against an independent infinite-deck expected-value calculation for every starting hand. The only disagreements are three near-ties (under 1% EV), the known 6-deck vs. infinite-deck differences.
- A 20,000-hand blackjack simulation and a 150-hand poker bot simulation check engine accounting (chips are conserved, side pots split correctly).
- Poker win chances are Monte Carlo estimates; opponents' ranges are narrowed based on whether they raised or called before the flop.

For learning only. Even perfect play can't overcome the house edge in the long run.
