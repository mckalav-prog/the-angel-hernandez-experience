# The Angel Hernandez Experience

A hyper-realistic MLB home-plate umpire simulator featuring calibrated 3D Statcast pitch physics, dynamic catcher framing, custom umpire call audio, reactive stadium crowd noise & hecklers, and a 16-bit retro arcade splash screen.

## Features
- **Retro 16-Bit Pixelated Splash Screen:** Funky computerized chiptune synth soundtrack and 5-second stepped loading bar.
- **Photorealistic Umpire-Cam Ballpark:** Dual RHB/LHB sunlit stadium views calibrated 1:1 to the physical 17-inch home plate and pitcher release point.
- **True Statcast Physics:** 6 MLB pitch types (4-Seam, Sinker, Sweeper, 12-6 Curve, Circle Change, Cutter) with RHP/LHP break physics and the official 1.45" ball-edge strike zone rule.
- **Full Ballpark Audio:** Continuous ambient baseball crowd, custom recorded Ball/Strike calls, dynamic cheering on right calls, booing on missed calls, and furious crowd insults when you miss two in a row.
- **Slow-Mo Replay & `@UmpScorecards` Analytics:** 25% slow-motion 3D wireframe replay with plate-crossing freeze-frame and full post-game zone plot + letter grade.

## Controls
- `Space` — Pitch / Dismiss overlay
- `B` — Call Ball
- `S` — Call Strike
- `R` — Slow-Mo Replay (25%)
- `Z` — Toggle Faint Zone Corner Ticks (Pro vs Ticks)
- `M` — Toggle Umpire Mask Frame
- `V` — Toggle Voiced Crowd Hecklers
- `C` — Open Umpire Scorecard
- `E` — Eject Heckler (during 2-miss crowd meltdown)

## Local Development
```bash
npm install
npm run dev
```

## Testing & Production Build
```bash
npm test
npm run build
```
