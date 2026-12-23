# Sundown Run

Downhill longboard racing in the browser. Tuck for speed, slide into the bends, dodge traffic, and race up to 8 people online. Works on phones and computers with nothing to install.

## Play

| | Keyboard | Phone | Gamepad |
|---|---|---|---|
| Steer | A D or arrows | drag left thumb | left stick |
| Tuck (faster) | W or up | Tuck | RT or A |
| Slide (brake, tighter turns, points) | S, down, Shift or Space | Slide | LT or B |
| Restart / pause / sound | R / Esc / M | pause button | |

- **Solo:** four rivals. Beat one to unlock the next.
- **Online:** *Quick race* finds a public room and starts by itself with two riders. *Make a room* gives a code and link for friends.
- **Courses:** the coast and the canyon.

## Publishing (all on GitHub, no laptop needed)

Every push to `main` runs the tests, builds the game and publishes it with GitHub Pages (`.github/workflows/deploy.yml`).
Publishing starts once the repository is public (GitHub Pages needs that on the free plan) and **Settings → Pages → Source** is set to **GitHub Actions**. While it is private, only the tests and build run.

## Development

```
npm install
npm run dev      # http://localhost:5173
npm test         # rules, rivals, network messages
npm run build
```

`/look.html?course=canyon&s=300&pose=slide` renders one fixed moment, for checking visuals (dev server only).

## How it fits together

| Folder | What it does |
|---|---|
| `src/core` | Courses and road geometry. No graphics. |
| `src/game` | Riding physics (`TUNE` holds every handling number), traffic, rivals, scoring, controls, sound |
| `src/net` | Online rooms and message checks |
| `src/render` | Everything you see. All models and textures are generated in code, so there are no asset files. |
| `src/ui` | Menus and on-screen display |

**Online play** is peer to peer (WebRTC). The player who opens a room relays messages for the others, so there is no game server to run or pay for. The free public [PeerJS](https://peerjs.com) service is only used to introduce players to each other. To use your own, build with `VITE_PEER_HOST=host:port`. Traffic is worked out from the race clock and a shared seed, so it is identical for everyone without being sent.

Known limits: if the host leaves, the room closes. Each player reports their own time, so times are not cheat-proof. Some strict mobile or office networks block direct connections.
