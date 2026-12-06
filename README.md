# RocketCraft

**A parametric designer for hobby rockets that runs in the browser.** Move a slider and the 3D rocket, its stability margin, apogee, rail exit speed and ejection delay update instantly. Every number can be traced back to the equation that produced it in the *Physics & formulas* tab.

Built as a companion to [solidprop-sizer](https://github.com/Alvarogonzzalezz/Solidprop-sizer): the same thrust-curve data drives both tools, and RocketCraft's flight solver is cross-checked against solidprop-sizer's independent Python simulator.

## What it does

| Area | What you can set | What you get |
|---|---|---|
| Nose | Conical, tangent ogive, parabolic, Von Kármán; length, material, wall thickness | Mass, CG, Barrowman CP |
| Body | Diameter, length, material, wall thickness, surface finish | Mass, wetted area, friction drag |
| Fins | 3 or 4 fins; root and tip chord, span, sweep, thickness, position | Fin CP and normal-force slope (Barrowman) |
| Mass | Recovery mass and position, nose ballast, or the mass and CG you measured on a scale | CG at liftoff and at burnout |
| Motor | Generic demo motor (illustrative curve), Klima D9 data, or any `.eng` file from thrustcurve.org | Impulse, Isp plausibility check, burn time |
| Flight | Rail length and angle, site altitude, temperature, wind, optional measured Cd | Apogee, max speed and Mach, max g, rail exit speed and angle of attack in the wind |
| Recovery | Ejection delay (auto or any delay of the motor), parachute diameter and Cd | Speed and altitude when the chute opens, descent rate, wind drift, landing distance, recommended chute size |

If the rocket is unstable, RocketCraft tells you how much nose ballast reaches 1.5 calibres. Designs can be shared as a short code (Share design button) and are remembered in the browser.

## Physics (summary)

- **Centre of pressure:** Barrowman (1967). Nose from slender-body theory (CNα = 2, X = L − V/A), fins with fin–body interference for three or four fins.
- **Stability margin:** (X_cp − X_cg) / d, tracked over the whole flight as propellant burns and the CG moves forward.
- **Mass model:** thin shells and plates of the chosen material; propellant burns in proportion to delivered impulse.
- **Drag:** subsonic component build-up: turbulent skin friction limited by surface roughness, base drag (reduced while the motor fires), fin leading and trailing edges, conical nose pressure drag.
- **Trajectory:** 2-DOF point mass, launch rail constraint, flight aligned with the velocity vector, ISA atmosphere, RK4 integration, continued past apogee until ejection.
- **Recovery:** descent rate where parachute drag equals weight, drift = wind × descent time, angle of attack at rail exit = atan(wind / rail speed).

## Verification

`npm test` runs 29 tests (`node --test`). Key results:

| Check | Result |
|---|---|
| Flight solver vs solidprop-sizer `flight.py` (6 cases, both Klima D9 curves, vertical, constant Cd) | apogee and max speed within 0.01 % |
| Vacuum flight with constant thrust vs closed-form solution | < 0.2 % |
| Barrowman nose CP (cone 2/3 L, tangent ogive 0.466 L) | matches |
| Fin normal-force slope vs hand calculation | exact |
| Time-step convergence (halving Δt) | < 0.1 % change in apogee |
| Parachute descent rate and wind drift vs closed-form formulas | exact |
| Suggested nose ballast reaches the target margin when applied | within 1e-6 cal |
| Public D9 file with a wrong propellant mass (9 g, Isp 233 s for black powder) | flagged |

`tests/make_reference.py` regenerates the solidprop-sizer reference cases.

**Not verified yet:** comparison with OpenRocket for the same rocket, and with altimeter data from a real flight. Those are the next steps.

## Limits

Subsonic only (warning above Mach 0.8). No wind or weathercocking. Barrowman ignores body lift. The drag estimate is typically within about ±15 % for hobby rockets; enter a measured Cd if you have one. The parachute is assumed to open fully at once, and the wind is constant with height and only used for drift and rail angle of attack (no weathercocking in the trajectory).

## Run it

```bash
npm test          # run the verification suite
npm run build     # writes dist/index.html, one self-contained page with no dependencies
```

Open `dist/index.html` in any browser. The build also writes `docs/index.html`, which GitHub Pages publishes. The 3D view is a small renderer written for this project, so the page needs no libraries.

## Roadmap

- OpenRocket and flight-data comparison
- Weathercocking in the trajectory and wind profiles
- Transonic drag, boat tails and transitions
- Multi-stage rockets

## How it was built

Designed and validated by Álvaro González Garre, with Claude (Anthropic) as an AI coding assistant. Every formula is referenced in the Physics tab, and every result is checked against independent references in the test suite.

## Demo rocket

The rocket and the F20 motor that open by default are illustrative examples, not a real kit or a real motor. Enter your own dimensions and load a real `.eng` file for a real flight.
