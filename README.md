# Stonewise

*Strategy Game Trainer* (formerly "Game Training Sim.pente")

A training app for the game of Pente: practice bots at five levels, a live coach that points out threats and chances, and variants that each target a specific skill. It runs in the browser on phone and desktop, with light and dark themes.

**Play:** https://rikerstorm34.github.io/Sim.pente-/

## What's in it

- **Play a bot:** Pip (Novice), Juno (Apprentice), Ludo (Tactician), Vega (Strategist) and Orion (Master). The upper levels search for forced wins made of continuous five-threats, and stop yours.
- **Coach:** warns you about open pairs, win threats and open threes, flags capture chances, and checks a move you're previewing before you place it. Quiet by default: notes stay hidden until you tap to see them. Hints on request.
- **Lessons:** 11 units, 41 lessons (rules, shapes, captures, initiative, openings, threat sequences, endgame, a lesson for every variant, and master ideas such as keystones and quiet moves). Each lesson explains an idea, then gives puzzles that get harder, some of them several moves long, and ends with a practice game against a bot; winning it completes the lesson. Advanced lessons put you on a random side so you practise both colours. Puzzles are set on busy, game-like boards so you learn to spot patterns in real positions.
- **Puzzles:** a trainer with about 700 puzzles (positions from the 1983 World Championship every lesson puzzle, and wins you missed in your own games), sorted by theme and level, with missed puzzles coming back until you solve them. Each time a puzzle comes back it can look different (rotated, mirrored or with colours swapped) while testing the same idea.
- **1983 World Championship:** 109 games from the 1983 World Pente Championship to replay with the engine's analysis, follow either player, and play on from any position, plus statistics on what separated winners from losers (habits, shapes, board heatmaps, openings, players), an opening explorer, and lesson units on the masters' positions and openings. Game records (moves and results only) are from the U.S. Pente Association booklet *Championship Pente*.
- **Game review:** every game is saved (the newest 5000 can be opened; older ones still count in your stats). Open any one to replay it move by move. The analysis rates each move (Best to Blunder) and explains it in plain words. It also draws your winning chances through the game, picks out the key moments with a "Retry from here" button, and sums up what to work on. Retries are kept as variations of the original game, not as new games.
- **Statistics:** win rate, streaks, results by opponent, variant and side, how you win and lose, and capture counts, built up from every game.
- **Patterns & openings:** your play style, the shapes you build and how the bots answer them, and your openings as Gold and Blue with win rates and the bots' replies.
- **Phone-friendly input:** tap to preview a move, then confirm. With a mouse, just click.
- **Fourteen variants,** each with plain-language rules and what it trains: Pente, Keryo-Pente, Gomoku, G-Pente, Boat-Pente, Poof-Pente, Double Five, Five + Captures, D-Pente, DK-Pente and Swap2 (one player sets up the opening, the other picks a side), Connect6 (two stones a turn, six in a row), Renju (15×15, with limits on the first player) and Ninuki-Renju (the Japanese game Pente grew from).
- Undo, resign, move list, game saved automatically, recent results on the home screen.


## Reversi, Hex and Go

Two more games, each in its own section (switch games with the bar under the header), with nothing shared with Pente except the look:

- **Reversi** (Othello rules): bots at five levels (the top ones play the endgame perfectly), a coach for corners, X- and C-squares, mobility and parity, 6 units of lessons (14 lessons), about 650 engine-checked puzzles (exact endgames among them), game records with move-by-move analysis, and stats on corners, mobility and openings.
- **Hex** on 7×7, 9×9 and 11×11 boards, with the optional swap rule: bots at five levels (Monte Carlo search at the top), a coach for bridges, blocks and the race to connect, 6 units of lessons (12 lessons), about 500 puzzles (finish, block, save the bridge, double threats, unbreakable chains), game records with analysis, and stats on bridges, blocking and board sizes.
- **Go** on the 9×9 board, with area or territory scoring and optional handicap stones for you or the bot: bots at five levels (Monte Carlo search), a coach for ataris, captures, liberties and ko, a counting screen where you mark dead stones, 11 units of lessons (from the first capture to counting), about 390 puzzles checked by a reading solver (captures, ladders and nets, saving stones, double atari, life and death), game records with analysis, stats, and classic games: 69 professional 9×9 games to analyse and play on from, and 470 games of Honinbo Shusaku to replay.

Classic Go game records come from A.E. Brouwer's collection (https://homepages.cwi.nl/~aeb/go/games/), which its compiler places in the public domain; only moves, players, dates and results are used.

## Saving progress

There are no accounts. Progress is saved in the browser (localStorage), and, once the online save is set up, also online under a random **save code** that each browser makes for itself (e.g. `7KQ2-M9XD-4HWT-PZ3A`). Players see their code and a personal link on the "Your progress" page (`#/data`); entering the code or opening the link on another device brings the progress there. Before anything leaves the device it is compressed and encrypted with a key made from the code, and the service only receives a one-way fingerprint of the code, so the service (and its owner) can't read anyone's progress, and no names, emails or IP addresses are stored. If two devices change progress between saves, the two versions are combined (games joined, best lesson stars and puzzle records kept). Backup files (download/restore) work with or without the online save.

### Online saving: one-time setup (free Cloudflare account)

The site itself (GitHub Pages) can't store anything, so the online copies live in a small free Cloudflare service. Only the owner of this project does this, once; players never sign up for anything.

1. Sign up at https://dash.cloudflare.com/sign-up (free plan) and verify your email.
2. **Make the database.** In the left menu open **Storage & databases → D1 SQL database**, click **Create database**, name it `simpente-saves`, click **Create**.
3. **Make the service.** In the left menu open **Compute → Workers & Pages**, click **Create**, choose **Start with Hello World!**, name it `simpente-save`, and click **Deploy**. (The first time, Cloudflare asks you to pick a `workers.dev` subdomain: any name is fine.)
4. **Put in the code.** On the new Worker's page click **Edit code**. Delete everything in the editor, paste the whole of [`worker/cloud-save.js`](worker/cloud-save.js), and click **Deploy**.
5. **Connect the database.** Back on the Worker's page, open **Bindings** (or **Settings → Bindings**), click **Add binding**, choose **D1 database**, set **Variable name** to exactly `DB`, pick `simpente-saves`, and click **Add binding** (then **Deploy** if asked).
6. **Check it.** Open the Worker's address (shown on its page, like `https://simpente-save.yourname.workers.dev`). It should say `{"ok":true,"service":"sim.pente online save"}`.
7. Put that address in [`js/cloud-config.js`](js/cloud-config.js) as `CLOUD_URL` (or send it to whoever maintains the code). The address is safe to share; no passwords or keys are involved.

The free plan allows 100,000 saves a day and 5 GB in total, and it never charges: if a daily limit were ever reached, saving online would pause until midnight (UTC) while progress stays safe in each browser. To see usage, open the database's **Metrics** tab. If the app is ever moved to another web address, add it to `ALLOWED` at the top of `worker/cloud-save.js` and deploy again.

For local testing, `node tools/cloud-dev-server.mjs` runs the same service with an in-memory database on http://localhost:8787.

## Fonts

Marcellus, Inter and JetBrains Mono are stored in `fonts/` (from the Fontsource packages, SIL Open Font License, see `fonts/OFL-*.txt`), so the app makes no requests to Google or any other font service.

## Running it locally

It's a static site with no build step. Serve the folder with any web server, e.g.

```
python3 -m http.server 8000
```

then open http://localhost:8000. (Opening `index.html` directly from disk won't work, because browsers block JavaScript modules on `file://`.)

## Tests

```
npm test
```

Uses Node's built-in test runner (Node 18+); there are no dependencies to install.

## Project layout

| Path | What it is |
|---|---|
| `index.html` | Page shell: header, tab bar, theme bootstrapping |
| `css/styles.css` | All styles; light/dark themes are CSS variables |
| `js/rules.js` | Rules engine: moves, captures, fives, every variant's win rules, undo |
| `js/variants.js` | Variant configs plus their rules text and "what it trains" |
| `js/ai.js` | The bots: threat search (VCF), alpha-beta with a time budget, five levels |
| `js/openings.js` | Choose-your-side openings (D-Pente, DK-Pente, Swap2): turn order, choices, bot set-ups |
| `js/connect6.js` | Connect6 bot, coach helpers and review analysis |
| `js/games/shell.js` | Shared screens for the Reversi, Hex and Go sections (home, play, lessons, puzzles, records, review, stats) |
| `js/go/` | Go: rules, bots, reading solver, lessons, puzzles, classic games |
| `js/games/worker.js` | Runs the Reversi, Hex and Go bots and analysis off the main thread |
| `js/reversi/`, `js/hex/` | Rules, bots, coach, lessons, puzzle banks and board drawing for each game |
| `tools/reversi-puzzles.mjs`, `tools/hex-puzzles.mjs` | Generate the puzzle banks from bot games |
| `js/history.js` | The saved game archive (compact storage, 5000 openable games, variations) |
| `js/stats.js` | Statistics computed from the saved game archive |
| `js/patterns.js` | Play style, shape and opening analytics |
| `js/lessons.js`, `js/lessons-more.js` | Lesson content (units, lessons, puzzles, practice games) |
| `js/lesson-boards.js` | Generated extra stones for busy puzzle boards (`node tools/dress-puzzles.mjs`) |
| `js/lesson-engine.js` | Puzzle setup and goal checking |
| `js/review.js` | Game review: move ratings, explanations, key moments, focus areas |
| `js/ai-worker.js` | Runs the bot in a Web Worker so the page stays responsive |
| `js/coach.js` | The in-game coach's notes and move-preview warnings |
| `js/board.js` | SVG board rendering and tap/click handling |
| `js/app.js` | Screens (home, setup, variants, game), game flow, saving |
| `tests/` | Rules and bot tests |

Pente® is a trademark of Hasbro, Inc. This is an independent, non-commercial training tool and is not affiliated with or endorsed by Hasbro.
Othello® is a registered trademark of MegaHouse Corporation; the app's Reversi section uses the standard rules of the game and is not affiliated with MegaHouse or the World Othello Federation. Hex is a public-domain game invented by Piet Hein and John Nash.
