# Safari Sprint

A small, original kart racer that runs in the browser. Up to four players on their own phones, tablets or laptops join one race with a four-letter room code. Empty seats are filled by easy computer racers.

- **Steer** by tilting the phone or tablet like a steering wheel (held sideways or upright; both layouts work), or with on-screen buttons, or the arrow keys. The small Exit button in the top corner (or Escape) opens "Leave the race?".
- **Guided steering** (on by default) keeps the kart on the road; the player only picks a lane. **Auto accelerate** (on by default) means there is nothing to hold down.
- **Items** come from the item boxes on the track: Rocket, Mega Rocket, Bubble, Puddle, Melon, Bees, Rain Cloud and Comet. Hold the Item button to keep an item, let go to use it. Nothing stops a kart for more than about a second.
- Race a sunny savanna loop as one of four animal racers (Dash the cheetah cub, Peanut the baby elephant, Waddles the penguin, Bandit the raccoon) in a Leaf Buggy, Log Racer or Ice Sled. Computer racers take the name of the animal they drive.

## Play

- **Alone:** open the page and press "Race now".
- **Together:** one player presses "Host a race" and reads out the room code. The others press "Join a race" and type it. See [docs/multiplayer.md](docs/multiplayer.md) for the two ways devices can connect.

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

Drawing uses [three.js](https://threejs.org) (MIT), copied into `vendor/`.
