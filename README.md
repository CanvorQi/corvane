# Corvane

**Version 0.1** by Bihune Games

A retro 3D getaway-driving game for the browser: an old European river town, cars that slide, and police who hold a grudge. Low resolution, jittery vertices and dithered 15-bit colour, in the spirit of late-90s console driving games.

No libraries and no build step. Rendering is plain WebGL2; the city, textures, models, sound and music are generated in code, and the studio logo is the only image in the game. A service worker (`sw.js`) makes it installable and playable offline.

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Accelerate / brake, reverse | W / S or Up / Down | RT / LT |
| Steer | A / D or Left / Right | Left stick |
| Handbrake (drift) | Space | B / RB |
| Camera | C | Y |
| Look back | V | |
| City map with route | M | Back |
| Music / all sound | B / N | |
| Pause | Esc or P | Start |

Touch buttons appear on phones and tablets; tap the radar to open the city map.

## How it plays

- **Courier**: collect the package, then beat the clock.
- **Getaway**: pick up the crew, lose the police, reach the safe house.
- **Takedown**: ram the red car until it stops.
- **Race**: reach every checkpoint before the clock runs out.
- **Tail**: follow a car without getting noticed or left behind.
- **Test ride**: scare your passenger with drifts, speed and near misses.
- **Steal**: take a parked supercar and deliver it undamaged.
- **Bait**: stay ahead of the police until time is up.
- **Free ride**: just the city.

There are twelve jobs, and they get harder each time round. Spend your pay in the **garage** on eighteen more cars, from a tiny city car to a mid-engined supercar. Each one drives differently.

The cars are inspired by classic European shapes, but every make, model and badge is fictional.

The camera swings round to look behind the car while you reverse.

Side alleys closed to traffic are shortcuts, and good places to lose the police.

Speeding, running red lights and crashing raise your wanted level (the stars), but only if a police car sees you. In a chase, break line of sight: the police search around the last place they saw you. Stop while they are next to you and you are busted.

## Run locally

Service workers and modules need a web server, so opening `index.html` directly will not work:

```
npx serve
```

## Publish on GitHub Pages

Push the files to a repository, then choose **Settings > Pages > Deploy from a branch > main / (root)**.

When you add or remove files, update the list in `sw.js` and bump its cache version. The version shown on the title screen is `VERSION` in `js/main.js`.

## Tests

```
node --test
```
