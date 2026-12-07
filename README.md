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

### Launch sim (v0.4)

Press play and watch the flight: a side view of the whole trajectory (or a follow camera) with the wind profile, plus a chase camera that shows the rocket at its true pitch angle with the airflow, CG, CP and angle of attack.

- **Stability what-if:** drag the static margin from −1 to 6 calibres. It is reached the way you would build it (v0.7): nose weight to raise it, tail weight near the motor to lower it, and the simulation flies that heavier rocket. Low margins wobble, veer or crash; high margins fly straight in calm air but cost apogee and turn hard into any crosswind.
- **Wind:** speed at 10 m, gusts (none to strong, repeatable pattern), terrain that sets how the wind grows with height.
- **Weather:** temperature, sea-level pressure, humidity, site altitude; presets from "Calm morning" to "At the wind limit" (NAR/Tripoli 20 mph warning).
- **Build quality (v0.5):** thrust misalignment (bench tests on small F motors measured 0–4°, worst at ignition) and fin misalignment, plus rail tip-off when the front guide leaves the rail. "Launch again" changes their direction and the gusts. With a low margin these kicks make the rocket wobble, veer or tumble; with a high margin it corrects fast but turns into the wind.
- **Ejection (v0.5):** the chute comes out at burnout + the delay you set, whatever the rocket is doing. The canopy fills in t_f = n·D/V (n ≈ 8); the opening load is compared with what the chute and shock cord can take, and a chute opened too fast tears.
- **20 launches (v0.6):** every launch draws its own gusts and its own thrust and fin misalignment (log-normal around the set value, as measured motors vary). The report shows how many flights were good, veered, tumbled, tore the chute or crashed, with the landing points on the ground; click a launch to watch it. A low-margin rocket can climb a few metres, loop and power into the ground.
- **Margin study (v0.6):** each margin from −0.25 to 6 cal launched 10 times in the same weather: chance of a good flight, a veered flight and a crash.
- **Compare:** pin up to three flights; they replay as ghosts next to yours.
- **Margin study:** apogee and landing distance for margins from 0.25 to 6 cal in the same weather.

If the rocket is unstable, RocketCraft tells you how much nose ballast reaches 1.5 calibres. Designs can be shared as a short code (Share design button) and are remembered in the browser.

## Physics (summary)

- **Centre of pressure:** Barrowman (1967). Nose from slender-body theory (CNα = 2, X = L − V/A), fins with fin–body interference for three or four fins.
- **Stability margin:** (X_cp − X_cg) / d, tracked over the whole flight as propellant burns and the CG moves forward.
- **Mass model:** thin shells and plates of the chosen material; propellant burns in proportion to delivered impulse.
- **Drag:** subsonic component build-up: turbulent skin friction limited by surface roughness, base drag (reduced while the motor fires), fin leading and trailing edges, conical nose pressure drag.
- **Trajectory:** 2-DOF point mass, launch rail constraint, flight aligned with the velocity vector, ISA atmosphere, RK4 integration, continued past apogee until ejection.
- **Launch sim (3-DOF):** x, z and pitch. Nose and fins each get a normal force CNα·½ρA|u|u_n from their local airflow (wind plus the rocket's own rotation), body cross-flow drag for large angles, jet damping; mass, CG and pitch inertia from the parts and the burning motor. Rail, free flight and parachute phases, RK4 with Δt = 2 ms.
- **Wind and weather:** power-law wind profile (exponent by terrain), gusts as a seeded sum of sines with a von Kármán-like spectrum, moist-air density (Magnus formula), pressure scaling.
- **Recovery:** descent rate where parachute drag equals weight, drift = wind × descent time, angle of attack at rail exit = atan(wind / rail speed).

## Verification

`npm test` runs 48 tests (`node --test`). Key results:

| Check | Result |
|---|---|
| Flight solver vs solidprop-sizer `flight.py` (6 cases, both Klima D9 curves, vertical, constant Cd) | apogee and max speed within 0.01 % |
| Vacuum flight with constant thrust vs closed-form solution | < 0.2 % |
| Barrowman nose CP (cone 2/3 L, tangent ogive 0.466 L) | matches |
| Fin normal-force slope vs hand calculation | exact |
| Time-step convergence (halving Δt) | < 0.1 % change in apogee |
| Parachute descent rate and wind drift vs closed-form formulas | exact |
| Suggested nose ballast reaches the target margin when applied | within 1e-6 cal |
| Launch sim with no wind vs the 2-DOF solver | apogee within 0.3 % |
| Pitch oscillation period vs linear theory (ω_n = √(C1/I), ζ) | within 12 % |
| Gust intensity and repeatability | σ within 15 %, same seed gives the same flight |
| Parachute drift vs the integrated wind along the descent | within 3 % |
| Weathercocking grows with margin; CP ahead of CG tumbles | yes |
| Thrust misalignment turns a low-margin rocket more; tilted rail gives tip-off | yes |
| Ejection at burnout tears a standard chute; near apogee it opens softly | yes |
| Margin reached with real ballast; overstable rocket climbs less and turns more into the wind | yes |
| Unstable rocket crashes before ejection; crash rate falls as margin grows | yes |
| Public D9 file with a wrong propellant mass (9 g, Isp 233 s for black powder) | flagged |

`tests/make_reference.py` regenerates the solidprop-sizer reference cases.

**Not verified yet:** comparison with OpenRocket for the same rocket, and with altimeter data from a real flight. Those are the next steps.

## Limits

Subsonic only (warning above Mach 0.8). The flight card uses the 2-DOF solver; weathercocking and gusts are in the Launch sim, which is planar (wind in the plane of flight, no roll or yaw). Barrowman ignores body lift. The drag estimate is typically within about ±15 % for hobby rockets; enter a measured Cd if you have one. In the Launch sim the canopy fills in n·D/V and the tear limit is a rough rating, not a measured strength; on the flight card the chute opens at once. Imperfections act only in the plane of flight (no roll or coning).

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
