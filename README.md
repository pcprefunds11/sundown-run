# Sundown Run

Downhill longboard racing in the browser. Tuck for speed, slide into the bends, fire the nitro in your hands, dodge traffic, and race 3 laps with up to 4 people online on twelve roads around the world. Works on phones and computers with nothing to install.

**Play: https://sundown-run-9ah.pages.dev**

## Play

| | Keyboard | Phone | Gamepad |
|---|---|---|---|
| Steer | A D or arrows | drag left thumb | left stick |
| Tuck (faster) | W or up | Tuck | RT or A |
| Slide (brake, tighter turns, points) | S, down or Space | Slide | LT or B |
| Nitro | Shift or E (hold) | Nitro (hold) | RB or X |
| Restart / pause / sound | R / Esc / M | pause button | |

- **Race now:** joins you with strangers who want to race, up to 4 riders. Others have 10 seconds to join; it starts sooner when all four places are taken. Computer riders, marked CPU, take the empty places, and all of them when there is no connection.
- **Steering always wins:** come into a bend too fast and steer, and the rider stands up and brakes instead of sliding off. It costs speed, so letting go of Tuck or using Slide in time is still quicker.
- **Riders are solid:** nobody rides through anybody. A touch makes both of you lean away for a moment, and somebody has something to say about it. Only a hard hit at high speed (`bumpFall` and `bumpSpeed` in `src/game/physics.ts`) throws a rider off, and only the one who caused it; the other just wobbles. Nobody falls this way in the first seconds, while everybody is still packed together. Computer riders try to keep their distance.
- **Slides:** one hand goes down on its slide puck, palm flat, and the puck throws sparks. A hand near the road always turns flat and never goes through it (`src/render/hand.ts`, sparks in `src/render/sparks.ts`).
- **Jumps:** pop off the ramp, one hand holds the edge of the board between the feet, once round, let go and land (`src/render/trick.ts`). Short hops go without. It is only for show: the physics know nothing of it, and other players see it from the height alone.
- **Falls:** thrown forward, over the shoulder, a slide on the hip, up on hands and knees, and back on the board. The moments are in `src/render/tumble.ts`.
- **Friends:** *Make a room* gives a code and link. The same 10 seconds begin when the host presses Start. No computer riders here.
- **One against one:** four rivals. Beat one to unlock the next.
- **Laps:** a race is three runs down the hill. Crossing the line takes you back to the top at the same speed, and the music goes up a gear for the last lap.
- **Roads:** every map is a real downhill: about 28% steep on average, always winding, never flat. The one exception is the city avenue of San Francisco, which is straight: there you weave through the traffic.
- **Nitro:** a full tank burns for about 3 seconds and refills by itself in about 20 seconds of riding. Slides and close passes fill it sooner.
- **Close passes:** ride past a car without touching it and the game shows how close it was, in centimetres. Between two cars counts as *Through the gap*.
- **Ramps:** in San Francisco some trucks drive with their loading ramp down. Come from behind, at least 25 mph faster than the truck, and fly over the cars in front of it.
- **Combos:** tricks within 7 seconds of each other multiply, up to ×5. A crash ends the combo.
- **Medals:** gold, silver and bronze times on every map.
- **Riders:** eight to choose from.
- **Music:** energetic dance, bass and synth songs, chosen for each road. The big moment lands on "Go", and the song speeds up on the last lap.
- **Sound:** recordings of real cars rushing by, horns (cars, trucks, three-wheelers and the tram bell), wheels on asphalt, rocket nitro, gulls and eagles, mixed with wind, slides, flapping cloth, crowd and the sea or city of each place. Music and effects have their own volume. On an iPhone it also plays while the phone is in silent mode.
- **Birds:** gulls, doves, macaws, egrets, geese, eagles, kites and storks, each on their own maps. Some fly down the road with you, some circle, some sit on the barrier until you come close.
- **Graphics:** Automatic starts on High, on phones too, and lowers itself only when the device cannot keep up: first the resolution, then contact shading, then Medium or Low. Devices that report 4 GB of memory or less start on Medium. You can also pick a setting in the menu.

| Map | Place | What to expect |
|---|---|---|
| Sunset Coast | California | fast sweepers into the sunset, rocks in the sea |
| Dust Canyon | Arizona | tight bends between red walls |
| Bandarban | Bangladesh | green hills in the morning mist, painted road blocks |
| Chattogram | Bangladesh | hill road above the city and the port |
| Neon Hill | Tokyo | cherry trees above the city lights and the tower |
| Morro Alto | Rio | green hillside over the bay and Sugarloaf |
| Bayview Street | San Francisco | a wide avenue straight down to the bay: traffic both ways, cars parked at the kerb, shops, palms, and ramps to jump off |
| Edelpass | Switzerland | meadows and hairpins under white peaks |
| White Cliffs | Santorini | white village with blue domes over the sea |
| Aurora Pass | Iceland | waterfalls off black cliffs |
| Atlas Road | Morocco | mud-brick towns in the mountains |
| Maple Shore | Nova Scotia | lighthouse road by the ocean |

## Publishing (all on GitHub, no laptop needed)

Every push to `main` runs the tests, builds the game and publishes it with GitHub Pages (`.github/workflows/deploy.yml`).
Publishing starts once the repository is public (GitHub Pages needs that on the free plan) and **Settings → Pages → Source** is set to **GitHub Actions**. While it is private, only the tests and build run.

### Cloudflare (main address, free)

Players use **https://sundown-run-9ah.pages.dev**. It is a Cloudflare **Pages** project connected to this repository: branch `main`, build command `npm run build`, output directory `dist`. `.node-version` sets the Node version and `public/_headers` lets browsers keep the game files. Every push to `main` updates it together with GitHub Pages, and players on either address meet each other in online races.

`wrangler.jsonc` is only for a Cloudflare **Worker** called `sundown-run`, an earlier copy of the game. Pages ignores it. Once that Worker is removed, the file can go too.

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
| `src/game` | Riding physics (`TUNE` holds every handling number), traffic, rivals, scoring, controls, sound (`audio.ts`), music (`tracks.ts` lists the songs in `public/music`, `music.ts` plays them). Recorded effects are cut out of `public/sfx/road.mp3` (`sfx.ts` says where each one lies); wind, cloth and signals are generated. |
| `src/net` | Online rooms and message checks |
| `src/render` | Everything you see. Roads, land, towns, landmarks, birds and weather are generated in code. |
| `src/assets` | Rider and vehicle models, cloth, leaf and ground pictures, map previews. Sources in `CREDITS.md`. |
| `src/ui` | Menus and on-screen display |

**Online play** is peer to peer (WebRTC). The player who opens a room relays messages for the others, so there is no game server to run or pay for. The free public [PeerJS](https://peerjs.com) service is only used to introduce players to each other. To use your own, build with `VITE_PEER_HOST=host:port`. Traffic is worked out from the race clock and a shared seed, so it is identical for everyone without being sent.

Known limits: if the host leaves, the room closes. Each player reports their own time, so times are not cheat-proof. Some strict mobile or office networks block direct connections.

## Music and sound credits

The songs were trimmed, looped and levelled for this game. The same credits are in the game menu; please keep them there.

- **Vengeance Electro, Victory Party, No Time, What We Do, EZDNB3** by [Of Far Different Nature](https://fardifferent.carrd.co), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), from [Loop Box #2](https://opengameart.org/content/huge-loop-box-2-heavy-bass-music-for-action-racing-fighting-rpg-adventure-and-cutscenes) and [Loop Box #4](https://opengameart.org/content/funky-house-bass-heavy-dnb-orchestral-dreamy-pads-hard-electro-loop-box-4)
- **Raving Energy (faster), Vadodora Chill Mix** by Kevin MacLeod ([incompetech.com](https://incompetech.com)), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Maximum Overdrive** by [Bogart VGM](https://www.facebook.com/BogartVGM/), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), from [OpenGameArt.org](https://opengameart.org/content/maximum-overdrive)
- **Eagle calls** by [pla1554alaska](http://www.youtube.com/user/pla1554alaska), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), from [OpenGameArt.org](https://opengameart.org/content/bald-eagle-screams)
- **Rolling wheels** (part of the sound): Office Chair Roll Sfx by Nicole Marie T, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), from [OpenGameArt.org](https://opengameart.org/content/office-chair-roll-sfx-sound-effect), edited
- All other recorded effects are public domain (CC0). Sources: `src/assets/CREDITS.md`.
