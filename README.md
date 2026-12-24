# Sundown Run

Downhill longboard racing in the browser. Tuck for speed, slide into the bends, fire the nitro in your hands, dodge traffic, and race 3 laps with up to 4 people online on twelve roads around the world. Works on phones and computers with nothing to install.

## Play

| | Keyboard | Phone | Gamepad |
|---|---|---|---|
| Steer | A D or arrows | drag left thumb | left stick |
| Tuck (faster) | W or up | Tuck | RT or A |
| Slide (brake, tighter turns, points) | S, down or Space | Slide | LT or B |
| Nitro | Shift or E (hold) | Nitro (hold) | RB or X |
| Restart / pause / sound | R / Esc / M | pause button | |

- **Race now:** joins you with strangers who want to race, up to 4 riders. Others have 10 seconds to join; it starts sooner when all four places are taken. Computer riders, marked CPU, take the empty places, and all of them when there is no connection.
- **Friends:** *Make a room* gives a code and link. The same 10 seconds begin when the host presses Start. No computer riders here.
- **One against one:** four rivals. Beat one to unlock the next.
- **Laps:** a race is three runs down the hill. Crossing the line takes you back to the top at the same speed, and the music goes up a gear for the last lap.
- **Roads:** every map is a real downhill: about 28% steep on average, always winding, never flat.
- **Nitro:** a full tank burns for about 3 seconds and refills by itself in about 20 seconds of riding. Slides and close passes fill it sooner.
- **Combos:** tricks within 7 seconds of each other multiply, up to ×5. A crash ends the combo.
- **Medals:** gold, silver and bronze times on every map.
- **Riders:** eight to choose from.
- **Music:** every map has its own tune, relaxed in the menu and fast on the road, with local colour such as bamboo flute in Bandarban and dotara and tabla in Chattogram. The beat lands on "Go" and opens up with speed and nitro.
- **Sound:** wind, wheels, slides, flapping cloth, passing cars with horns, crowd, and the sea, rain, wind or birds of each place. Music and effects have their own volume. On an iPhone it also plays while the phone is in silent mode.
- **Graphics:** Automatic starts on High, on phones too, and lowers itself only when the device cannot keep up: first the resolution, then contact shading, then Medium or Low. Devices that report 4 GB of memory or less start on Medium. You can also pick a setting in the menu.

| Map | Place | What to expect |
|---|---|---|
| Sunset Coast | California | fast sweepers above the sea |
| Dust Canyon | Arizona | tight bends between rock walls |
| Bandarban | Bangladesh | hill road above the clouds |
| Chattogram | Bangladesh | city streets down to the port |
| Neon Hill | Tokyo | rainy night |
| Morro Alto | Rio | painted hillside houses |
| Fog Street | San Francisco | crooked street between steep blocks, the red bridge ahead |
| Edelpass | Switzerland | green pass below the snow |
| White Cliffs | Santorini | white villages over the sea |
| Aurora Pass | Iceland | snow under the northern lights |
| Atlas Road | Morocco | red desert mountains |
| Maple Shore | Nova Scotia | autumn forest by the ocean |

## Publishing (all on GitHub, no laptop needed)

Every push to `main` runs the tests, builds the game and publishes it with GitHub Pages (`.github/workflows/deploy.yml`).
Publishing starts once the repository is public (GitHub Pages needs that on the free plan) and **Settings → Pages → Source** is set to **GitHub Actions**. While it is private, only the tests and build run.

## Development

```
npm install
npm run dev      # http://localhost:5173
npm test         # rules, rivals, nitro, medals, every road, the tunes, network messages
npm run build
```

`/look.html?course=bandarban&s=300&pose=boost` renders one fixed moment, for checking visuals (dev server only).

## How it fits together

| Folder | What it does |
|---|---|
| `src/core` | The twelve maps (`courses.ts` holds each one's road, light, weather, plants, town and traffic) and road geometry. No graphics. |
| `src/game` | Riding physics (`TUNE` holds every handling number), traffic, rivals, scoring, controls, sound (`audio.ts`), music (`songs.ts` holds the notes, `music.ts` plays them). No recordings: everything is generated. |
| `src/net` | Online rooms and message checks |
| `src/render` | Everything you see. Roads, land, towns, vehicles and weather are generated in code. |
| `src/assets` | Rider models, cloth, leaf and ground pictures, map previews. Sources in `CREDITS.md`. |
| `src/ui` | Menus and on-screen display |

**Online play** is peer to peer (WebRTC). The player who opens a room relays messages for the others, so there is no game server to run or pay for. The free public [PeerJS](https://peerjs.com) service is only used to introduce players to each other. To use your own, build with `VITE_PEER_HOST=host:port`. Traffic is worked out from the race clock and a shared seed, so it is identical for everyone without being sent.

Known limits: if the host leaves, the room closes. Each player reports their own time, so times are not cheat-proof. Some strict mobile or office networks block direct connections.
