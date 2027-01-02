# Safari Sprint

A small, original kart racer that runs in the browser. Up to four players on their own phones, tablets or laptops join one race with a four-letter room code. Easy computer racers fill the grid up to eight karts.

- **Steer** by tilting the phone or tablet like a steering wheel (held sideways or upright; both layouts work), or with on-screen buttons, or the arrow keys. The small Exit button in the top corner (or Escape) opens "Leave the race?".
- **Guided steering** helps the kart follow the road. Options has four settings: Off, Low, Medium (the default: the player steers into the bends) and High (the kart follows the road by itself and the player only picks a lane). **Auto accelerate** (on by default) means there is nothing to hold down.
- **Items** come from the item boxes on the track: Rocket, Mega Rocket, Bubble, Puddle, Melon, Bees, Rain Cloud and Comet. Hold the Item button to keep an item, let go to use it. Nothing stops a kart for more than about a second.
- **Eight karts in every race:** up to four people, and computer racers fill the rest of the grid.
- **Fruit:** lines of mangoes lie on the road. Each one you carry (up to 10) makes the kart a little faster; a hit shakes two loose.
- **Corner slides:** taking a bend at speed makes the kart slide and throw sparks. The sparks change twice as a boost charges up; when the slide ends the kart gets a short boost. Leaning into the bend charges it faster.
- **Air trick:** in the air off a ramp, the Brake button turns into a Trick button. Tap it and the kart rolls and lands with a longer boost.
- **Speed classes:** the host picks Stroll (gentle), Gallop (the usual speed) or Stampede (fast) in the lobby. Best times are kept for each class.
- **Six tracks:** Savanna Loop (sunny and wide), Jungle Falls (long and flowing), Moonlit Dunes (the twistiest), Coral Coast (a beach with a headland loop), Frosty Peaks (snowy switchbacks and an ice slide) and Sunset Canyon (two loops round the mesas). The three newest also have springs (a bouncy pad one lane wide) and streams (a strip that carries a kart along). A lap is about 1.3 to 1.7 km, so a two-lap race takes about two to two and a half minutes at Gallop. Two laps is the most a race can have. The host (or a player racing alone) picks one in the lobby; guests see the choice change live.
- **Ramps and secret paths:** drive over a ramp to fly for a moment and land with a boost. Drive in the outer part of the road at a hidden path's entrance and the kart is carried along a shortcut. To add a track, copy a file in `src/tracks/` and read the header comment at the top of `savanna-loop.js`.
- Race as one of eight animal racers (Dash the cheetah cub, Peanut the baby elephant and Waddles the penguin are three) in one of six karts (such as the Leaf Buggy, Ice Sled or Safari Jeep). Each racer and kart has its own small strength. Computer racers take the name of the animal they drive.

## Rocket starts, slipstream, cups and records

- **Rocket start:** while the numbers count down, hold Brake (the on-screen Brake button, or Down on a keyboard) and let go just after GO for a burst of speed. With Auto accelerate off, press Gas just after GO instead. Let go too early or too late and the kart simply starts normally. A short hint shows during the countdown until you have done three rocket starts.
- **Slipstream:** drive close behind another kart, in its path, and a small meter near your place fills. When it is full the kart gets a little extra speed until you pull out or pass.
- **Cup:** the host switches on "Cup: all tracks" in the lobby. The group races every track in the order shown on the track cards. Points go by finishing place (10, 8, 6, 5, 4, 3, 2, 1), CPU racers included. The host taps "Next race" after each one; after the last race the final standings show a winner and a cup.
- **Lock room:** once everyone is in, the host taps "Room open" in the lobby to close the door. Nobody new can join that room until it is opened again; a guest whose connection dropped can still come back. Guests see a small "Room locked" note.
- **Best times and trophies:** your best race time and best lap on each track, and a gold, silver or bronze trophy for your best finish (1st, 2nd or 3rd), show on the track cards. They are saved on this device only and are never sent anywhere. The Records button on the title page shows them all for each speed class, with counts of races finished, wins, trophies and cups.
- **Daily play time:** a parent can set a limit on play each day, in 5-minute steps from 5 to 90 minutes, or none (it starts at 15). All time with the game open counts, and a race that has started always finishes. After that the game shows "All done for today!" until the next day. The parents page opens from Options, or from that screen, by tapping Parents and answering a times-table question; it can also add 5 minutes, and has an "Update the game" button that fetches the newest version (records and settings are kept). In the last two minutes a small sun sets at the top of the screen, so the end of play time is not a surprise.

## Play

- **Alone:** open the page, press "Race now", pick a track (it remembers your last choice) and press "Start race".
- **Together:** one player presses "Host a race" and reads out the room code. The others press "Join a race" and type it. See [docs/multiplayer.md](docs/multiplayer.md) for the two ways devices can connect.

## Rich look test

Add `?look=rich` to the address to try karts, drivers and scenery made in Blender on Savanna Loop. It needs a network connection the first time, and without the parameter nothing changes. See [docs/rich-look.md](docs/rich-look.md).

## Work on it

Plain HTML, CSS and JavaScript modules. No framework and no build step.

```
python3 -m http.server 8000     # then open http://localhost:8000
npm install                     # once, for the tests and laptop mode
npm test                        # simulation, multiplayer and relay tests
npm run smoke                   # a host and two guests in a real browser (needs the server above and Playwright)
npm run local                   # laptop mode: serve the game and relay races on your wifi
```

How the code is laid out, and how to add a track, a racer, a kart or an item: [docs/architecture.md](docs/architecture.md).

## Credits

Drawing uses [three.js](https://threejs.org) (MIT), copied into `vendor/` (and its glTF loader into `rich/vendor/`).
