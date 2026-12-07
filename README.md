# 🏮 Lantern & Lode

**A new cave every day, the same for every gnome. Plan a route, take the treasure, climb out before the lantern dies. The cave, the referee and the leaderboard all live on gno.land.**

- **Play:** https://lantern-lode.vercel.app *(web app, Adena wallet)*
- **Realm:** [`gno.land/r/g1uepjxe025jhquq7laee2qvnrp2kv2mp7uwc6ml/lode`](https://onyx.testnets.gno.land/r/g1uepjxe025jhquq7laee2qvnrp2kv2mp7uwc6ml/lode) on the Onyx testnet (`onyx-1`)
- **Deployed:** block 1,698,915, tx `8qrkl/4dznBudg5qlRIz1/mhorfuJ7uP+BkR1WXB37g=`
- Built for the Gnome Tavern hackathon.

## The game

Each UTC day the realm generates a 9×9 cave from the day number. Everyone gets the same one.

| | |
|---|---|
| 🏮 | You start at the lantern hook on the left wall with **20 oil**. Every step burns 1. |
| 🟫 | Rock. You carry **2 pick swings**: walking into rock breaks it, for 3 oil. |
| 💎 | Gem, **+10** |
| 🔮 | Geode, buried in a rock face: dig for it, **+30** |
| 🏺 | Oil flask, **+6 oil** |
| 🪜 | The ladder out. Your route must end here. |

**Score = treasure + 2 × oil left.** Run out of oil and the lantern goes out: no score, but it still counts as a try. Your best run of the day counts, and a tie goes to the earlier run, so copying someone else's route from the chain never beats them.

Every cave is guaranteed escapable: the generator carves a path and then checks that the shortest way out (without digging) is 9 to 14 steps, so there's always oil to spare for treasure. Good routes trade gems against oil, and decide whether a pick swing is worth 3 oil.

## How it works on gno.land

```
realm/                      gno.land/r/<deployer>/lode
  engine.gno                deterministic cave generator (splitmix64) + route simulator
  lode.gno                  Submit(route): replays the route, records the run, daily board,
                            player records and streaks; JSON views for the app
  render.gno                gnoweb pages: today's cave as emoji, the board, runs, players
  *_test.gno                rules, ranking, refusals, pages
web/                        static web app, no backend
  engine.js                 line-for-line port of engine.gno (instant route preview)
  app.js                    canvas cave, keyboard/swipe input, Adena wallet, chain reads
  engine.test.mjs           the same test vectors as engine_test.gno
  solver.mjs                finds the best route for a cave (balance checks, test vectors)
```

- **One transaction per run.** You plan the whole route locally (the app replays it instantly), then send it with `Submit(route)`. The realm re-runs it against the day's cave and is the only referee.
- **The cave isn't stored**, it's recomputed from the day number, so every past day can be replayed: `:day/<n>`, `:run/<id>`.
- **gnoweb is a full client.** The realm's `Render` draws the cave and board in Markdown, and a TxLink (`$help&func=Submit`) lets anyone play from gnoweb with Adena or gnokey.
- **The web app reads the chain directly** (`vm/qeval` on the public RPC: `StateJSON()`, `BoardJSON(day)`, `PlayerJSON(addr)`) and signs with Adena's `DoContract`.

### gnoweb pages

| Path | Shows |
|---|---|
| `/r/<deployer>/lode` | today's cave, how to play, today's board |
| `:day/<n>` | any day's cave and board |
| `:run/<id>` | one run, its path drawn on the cave |
| `:player/<g1…>` | runs, escapes, best score, daily streak |

## Run it yourself

```bash
# realm tests (gno toolchain v1.8)
cd realm && gno test -v .

# app tests and the solver
node web/engine.test.mjs
node web/solver.mjs            # best routes for today and tomorrow

# app, locally (any static server)
cd web && python -m http.server 5190
```

Deploy (`gnokey`, your own key):

```bash
gnokey maketx addpkg -pkgpath "gno.land/r/<your-g1-address>/lode" -pkgdir realm \
  -gas-fee 10000000ugnot -gas-wanted 50000000 \
  -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <your-key>
```

Then set `pkgPath` in `web/config.js` and `module` in `realm/gnomod.toml` to the same path.

## License

MIT
