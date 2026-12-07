// RocketCraft verification suite. Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const motorFile = (f) => fs.readFileSync(path.join(here, '..', 'motors', f), 'utf8');
const D9 = E.parseEng(motorFile('klima_d9_manufacturer_2014.eng'));
const D9h = E.parseEng(motorFile('klima_d9_holger_2026.eng'));
const clone = (o) => JSON.parse(JSON.stringify(o));
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

// A synthetic motor with constant thrust and negligible propellant: closed-form flight.
function constantMotor(F, tb, mProp = 1e-9, mTotal = 0.01) {
  return E.makeMotor({ name: 'CONST', diameter: 0.018, length: 0.07, delays: '0', mProp, mTotal, maker: 'test',
    time: [0, 1e-6, tb - 1e-6, tb], thrust: [0, F, F, 0] });
}

// ------------------------------------------------------------ motors
test('.eng parsing reproduces the header and the curve', () => {
  assert.equal(D9.name, 'D9');
  assert.equal(D9.diameter, 0.018);
  assert.equal(D9.length, 0.07);
  assert.equal(D9.mProp, 0.0161);
  assert.equal(D9.time[0], 0); // (0,0) prepended
  assert.deepEqual(D9.delayList, [0, 3, 5, 7]);
  assert.ok(rel(D9.impulse, 19.96) < 0.005, `impulse ${D9.impulse}`);
});

test('impulse integration is exact for piecewise-linear thrust', () => {
  const m = constantMotor(10, 2);
  assert.ok(rel(m.impulse, 20) < 1e-5);
  assert.ok(rel(E.motorImpulseAt(m, 1), 10) < 1e-5);
});

test('propellant burns in proportion to delivered impulse', () => {
  assert.equal(E.motorPropMass(D9, 0), D9.mProp);
  assert.ok(E.motorPropMass(D9, D9.burnTime) < 1e-12);
  const half = E.motorPropMass(D9, 1.0);
  assert.ok(rel(half, D9.mProp * (1 - E.motorImpulseAt(D9, 1.0) / D9.impulse)) < 1e-12);
});

test('Isp plausibility flags the wrong propellant mass in the Holger D9 file', () => {
  assert.equal(E.motorIspCheck(D9).ok, true); // 126 s, black powder
  assert.equal(E.motorIspCheck(D9h).ok, false); // 233 s with 9 g: impossible for black powder
});

// ------------------------------------------------------------ geometry & mass
test('nose integrals match closed forms for a cone', () => {
  const L = 0.12, R = 0.02;
  const n = E.noseIntegrals('conical', L, R);
  assert.ok(rel(n.V, (Math.PI * R * R * L) / 3) < 1e-6);
  assert.ok(rel(n.A, Math.PI * R * Math.hypot(R, L)) < 1e-6);
  assert.ok(rel(n.xA, (2 / 3) * L) < 1e-4); // lateral surface centroid of a cone
});

test('all nose profiles start at the tip and end at the body radius', () => {
  for (const s of Object.keys(E.NOSE_SHAPES)) {
    assert.ok(Math.abs(E.noseRadius(s, 0.1, 0.02, 0)) < 1e-9, s);
    assert.ok(Math.abs(E.noseRadius(s, 0.1, 0.02, 0.1) - 0.02) < 1e-9, s);
  }
});

test('body tube mass matches the hollow cylinder formula', () => {
  const d = clone(E.DEFAULT_DESIGN);
  const tube = E.massItems(d).find((i) => i.name === 'Body tube');
  const R = d.body.diameter / 2, r = R - d.body.thickness;
  const expected = E.MATERIALS[d.body.material].rho * Math.PI * (R * R - r * r) * d.body.length;
  assert.ok(rel(tube.m, expected) < 1e-12);
});

test('CG of the components is their mass-weighted mean', () => {
  const items = [{ m: 1, x: 0 }, { m: 3, x: 1 }];
  assert.deepEqual(E.sumMass(items), { m: 4, x: 0.75 });
});

test('a weighed rocket overrides the component estimate', () => {
  const d = clone(E.DEFAULT_DESIGN);
  d.measured = { enabled: true, mass: 0.1, cg: 0.25 };
  assert.deepEqual(E.dryMass(d), { m: 0.1, x: 0.25, measured: true });
});

test('burnout moves the CG forward (motor at the tail loses mass)', () => {
  const d = clone(E.DEFAULT_DESIGN);
  const a = E.massAt(d, D9, 0), b = E.massAt(d, D9, D9.burnTime);
  assert.ok(b.cg < a.cg);
  assert.ok(rel(a.m - b.m, D9.mProp) < 1e-9);
});

// ------------------------------------------------------------ Barrowman
test('Barrowman nose CP: 2/3 L for a cone and 0.466 L for a tangent ogive', () => {
  const d = clone(E.DEFAULT_DESIGN);
  d.nose.shape = 'conical';
  assert.ok(rel(E.barrowman(d).xNose, (2 / 3) * d.nose.length) < 1e-4);
  d.nose.shape = 'ogive';
  d.nose.length = 5 * d.body.diameter; // the 0.466 value is tabulated for slender ogives
  assert.ok(Math.abs(E.barrowman(d).xNose / d.nose.length - 0.466) < 0.004);
});

test('Barrowman fin term matches a hand calculation', () => {
  const d = clone(E.DEFAULT_DESIGN);
  const f = d.fins, R = d.body.diameter / 2;
  const lf = Math.sqrt(f.span ** 2 + (f.sweep + f.tip / 2 - f.root / 2) ** 2);
  const cn = (1 + R / (f.span + R)) * (4 * f.count * (f.span / d.body.diameter) ** 2) /
    (1 + Math.sqrt(1 + (2 * lf / (f.root + f.tip)) ** 2));
  const b = E.barrowman(d);
  assert.ok(rel(b.cnFins, cn) < 1e-12);
});

test('bigger fins move the CP aft and raise the stability margin', () => {
  const d = clone(E.DEFAULT_DESIGN);
  const r0 = E.simulate(d, D9).metrics;
  d.fins.span *= 1.3;
  const r1 = E.simulate(d, D9).metrics;
  assert.ok(r1.xcp > r0.xcp);
  assert.ok(r1.stability0 > r0.stability0);
});

test('nose ballast moves the CG forward', () => {
  const d = clone(E.DEFAULT_DESIGN);
  const s0 = E.simulate(d, D9).metrics.stability0;
  d.masses.ballast = 0.01;
  assert.ok(E.simulate(d, D9).metrics.stability0 > s0);
});

// ------------------------------------------------------------ drag
test('estimated Cd of the demo rocket is in the usual hobby range', () => {
  const d = clone(E.DEFAULT_DESIGN);
  const g = E.geometry(d);
  const { cd } = E.dragCoefficient(d, g, 60, E.atmosphere(0), false, D9);
  assert.ok(cd > 0.3 && cd < 0.8, `cd ${cd}`);
});

test('smoother finish means less friction drag', () => {
  const d = clone(E.DEFAULT_DESIGN);
  const g = E.geometry(d);
  d.finish = 'rough';
  const a = E.dragCoefficient(d, g, 60, E.atmosphere(0), false, D9).parts.friction;
  d.finish = 'polished';
  const b = E.dragCoefficient(d, g, 60, E.atmosphere(0), false, D9).parts.friction;
  assert.ok(b < a);
});

// ------------------------------------------------------------ atmosphere
test('ISA sea level values', () => {
  const a = E.atmosphere(0);
  assert.ok(rel(a.rho, 1.225) < 1e-3);
  assert.ok(rel(a.a, 340.3) < 1e-3);
  assert.ok(rel(E.atmosphere(1000).rho, 1.1117) < 2e-3);
});

// ------------------------------------------------------------ trajectory
test('vacuum flight with constant thrust matches the closed-form solution', () => {
  const d = clone(E.DEFAULT_DESIGN);
  d.cdOverride = 0; d.launch.angleDeg = 0; d.launch.railLength = 0.01;
  d.measured = { enabled: true, mass: 0.09, cg: 0.3 };
  const F = 10, tb = 1.5;
  const m = constantMotor(F, tb);
  const mass = 0.09 + m.mTotal;
  const a = F / mass - E.G0;
  const vb = a * tb, hb = 0.5 * a * tb * tb;
  const apo = hb + (vb * vb) / (2 * E.G0);
  const r = E.simulate(d, m, { dt: 0.0005 }).metrics;
  assert.ok(rel(r.apogee, apo) < 2e-3, `apogee ${r.apogee} vs ${apo}`);
  assert.ok(rel(r.tApogee, tb + vb / E.G0) < 2e-3);
});

test('a rocket heavier than its motor thrust never leaves the pad', () => {
  const d = clone(E.DEFAULT_DESIGN);
  d.measured = { enabled: true, mass: 5, cg: 0.3 };
  assert.equal(E.simulate(d, D9).metrics.liftedOff, false);
});

test('solver-to-solver: agrees with solidprop-sizer flight.py (vertical, constant Cd)', () => {
  const refs = JSON.parse(fs.readFileSync(path.join(here, 'reference_solidprop.json'), 'utf8'));
  for (const c of refs) {
    const motor = E.parseEng(motorFile(c.motor));
    const d = clone(E.DEFAULT_DESIGN);
    d.body.diameter = c.diameter;
    d.cdOverride = c.cd;
    d.launch = { railLength: 1.0, angleDeg: 0, siteAlt: 0, dT: 0 };
    d.measured = { enabled: true, mass: c.m_dry, cg: 0.3 };
    const r = E.simulate(d, motor, { dt: 0.001 }).metrics;
    assert.ok(rel(r.apogee, c.apogee) < 0.005, `${c.motor} ${c.m_dry}: apogee ${r.apogee} vs ${c.apogee}`);
    assert.ok(rel(r.maxV, c.max_velocity) < 0.005, `vmax ${r.maxV} vs ${c.max_velocity}`);
    assert.ok(rel(r.tApogee, c.t_apogee) < 0.01, `t_apo ${r.tApogee} vs ${c.t_apogee}`);
    assert.ok(rel(r.railExitV, c.rail_exit_velocity) < 0.01, `rail ${r.railExitV} vs ${c.rail_exit_velocity}`);
  }
});

test('tilting the rail lowers the apogee and adds downrange distance', () => {
  const d = clone(E.DEFAULT_DESIGN);
  d.launch.angleDeg = 0;
  const v = E.simulate(d, D9).metrics;
  d.launch.angleDeg = 15;
  const t = E.simulate(d, D9).metrics;
  assert.ok(t.apogee < v.apogee);
  assert.ok(t.downrange > v.downrange);
});

test('the recommended delay is the available delay closest to the ideal one', () => {
  const r = E.simulate(clone(E.DEFAULT_DESIGN), D9).metrics;
  const best = D9.delayList.reduce((b, x) => (Math.abs(x - r.idealDelay) < Math.abs(b - r.idealDelay) ? x : b));
  assert.equal(r.delay, best);
});

test('time step convergence: halving dt changes the apogee by less than 0.1 %', () => {
  const d = clone(E.DEFAULT_DESIGN);
  const a = E.simulate(d, D9, { dt: 0.002 }).metrics.apogee;
  const b = E.simulate(d, D9, { dt: 0.001 }).metrics.apogee;
  assert.ok(rel(a, b) < 1e-3);
});

// ------------------------------------------------------------ sharing
test('share links round-trip the whole design', () => {
  const d = clone(E.DEFAULT_DESIGN);
  d.name = 'Prueba con ñ y acentos á';
  assert.deepEqual(E.decodeDesign(E.encodeDesign(d)), d);
});

// ------------------------------------------------------------ recovery, wind, ballast (v0.2)
test('parachute descent rate matches the drag-equals-weight formula', () => {
  const d = clone(E.DEFAULT_DESIGN);
  const r = E.simulate(d, D9);
  const mBo = E.massAt(d, D9, D9.burnTime).m;
  const rho = E.siteAtmosphere(d.launch, r.recovery.deployAlt / 2).rho;
  const A = Math.PI * d.recovery.chuteDia ** 2 / 4;
  assert.ok(rel(r.recovery.descentRate, Math.sqrt(2 * mBo * E.G0 / (rho * d.recovery.chuteCd * A))) < 1e-9);
  assert.ok(rel(r.recovery.drift, d.launch.wind * r.recovery.deployAlt / r.recovery.descentRate) < 1e-9);
});

test('deploying at the ideal delay is slower than deploying 2 s late', () => {
  const d = clone(E.DEFAULT_DESIGN);
  d.launch.angleDeg = 0;
  const ideal = E.simulate(d, D9).metrics.idealDelay;
  d.recovery.delay = ideal;
  const vIdeal = E.simulate(d, D9).recovery.deployV;
  d.recovery.delay = ideal + 2;
  const vLate = E.simulate(d, D9).recovery.deployV;
  assert.ok(vIdeal < 2, `at apogee ${vIdeal}`);
  assert.ok(vLate > 15, `late ${vLate}`);
});

test('a bigger parachute lands slower', () => {
  const d = clone(E.DEFAULT_DESIGN);
  const a = E.simulate(d, D9).recovery.descentRate;
  d.recovery.chuteDia *= 1.5;
  assert.ok(E.simulate(d, D9).recovery.descentRate < a);
});

test('wind angle of attack at rail exit is atan(wind / v_rail)', () => {
  const d = clone(E.DEFAULT_DESIGN);
  d.launch.wind = 5;
  const m = E.simulate(d, D9).metrics;
  assert.ok(Math.abs(m.windAoA - Math.atan(5 / m.railExitV) * 180 / Math.PI) < 1e-9);
});

test('the suggested nose ballast reaches the target stability margin', () => {
  const d = clone(E.DEFAULT_DESIGN);
  const mb = E.ballastFor(d, D9, 3.5);
  assert.ok(mb > 0);
  d.masses.ballast = mb;
  assert.ok(Math.abs(E.simulate(d, D9).metrics.stability0 - 3.5) < 1e-6);
  assert.equal(E.ballastFor(d, D9, 1.0), 0); // already stable enough
});

// ------------------------------------------------------------ 3-DOF launch simulation
const F20 = E.parseEng(motorFile('generic_f20_demo.eng'));
const perfect = (d) => { d.build = { thrustMis: 0, finMis: 0 }; return d; };
const calm = (d) => { d.launch.wind = 0; d.launch.gust = 'none'; d.launch.angleDeg = 0; return perfect(d); };

test('humid air is lighter, and pressure scales density', () => {
  const dry = E.atmosphere(0, 15, 1, 0), wet = E.atmosphere(0, 15, 1, 100);
  assert.ok(wet.rho < dry.rho && wet.rho > dry.rho * 0.97, `${wet.rho} vs ${dry.rho}`);
  assert.ok(rel(E.atmosphere(0, 0, 0.98, 0).rho, 0.98 * 1.225) < 0.002);
});

test('3-DOF, no wind, vertical rail: same apogee as the 2-DOF solver', () => {
  const d = calm(clone(E.DEFAULT_DESIGN));
  const a2 = E.simulate(d, F20, { dt: 0.002 }).metrics.apogee;
  const r = E.flySim(d, F20, { delay: 6 }).metrics;
  assert.ok(rel(r.apogee, a2) < 0.003, `${r.apogee} vs ${a2}`);
  assert.ok(r.maxAlpha < 0.5, `alpha ${r.maxAlpha}`);
});

test('wind power law gives the reference speed at 10 m and more wind higher up', () => {
  const d = clone(E.DEFAULT_DESIGN); d.launch.wind = 5; d.launch.gust = 'none';
  const w = E.windModel(d.launch);
  assert.ok(Math.abs(w.at(10, 3).w - 5) < 1e-9);
  assert.ok(rel(w.at(100, 0).w, 5 * Math.pow(10, w.p)) < 1e-9);
});

test('gusts: requested intensity, and repeatable for the same seed', () => {
  const d = clone(E.DEFAULT_DESIGN); d.launch.wind = 6; d.launch.gust = 'moderate';
  const w = E.windModel(d.launch);
  let s = 0, s2 = 0, n = 0;
  for (let t = 0; t < 2000; t += 0.25) { const g = w.at(50, t).gust; s += g; s2 += g * g; n++; }
  const sd = Math.sqrt(s2 / n - (s / n) ** 2);
  assert.ok(rel(sd, 0.2 * 6) < 0.15, `sigma ${sd}`);
  const a = E.flySim(d, F20, { delay: 6 }).metrics.landingX, b = E.flySim(d, F20, { delay: 6 }).metrics.landingX;
  assert.equal(a, b);
  d.launch.seed = 7;
  assert.notEqual(E.flySim(d, F20, { delay: 6 }).metrics.landingX, a);
});

test('linearised pitch moment: restoring slope C1 and aerodynamic damping C2', () => {
  // the solver's moment for a small angle of attack and a small pitch rate matches C1·α and C2·ω
  const d = calm(clone(E.DEFAULT_DESIGN));
  const V = 60, t = 2.5;
  const pc = E.pitchCoefficients(d, F20, t, V, 0);
  // the solver itself: state flying upward at V, nose tilted by α, no rotation, then rotating at ω
  const g = E.geometry(d), b = E.barrowman(d, g), rho = E.siteAtmosphere(d.launch, 0).rho;
  const a = 0.01;
  const Mstat = -(b.cnNose * (b.xNose - pc.cg) + b.cnFins * (b.xFins - pc.cg)) * 0.5 * rho * g.aRef * V * V * Math.sin(a);
  assert.ok(rel(-Mstat / a, pc.C1) < 0.001);
  assert.ok(pc.C1 > 0 && pc.zeta > 0.02 && pc.zeta < 0.5, `zeta ${pc.zeta}`);
  assert.ok(pc.C2A > 0);
});

test('oscillation after a gust-free crosswind kick has the predicted frequency', () => {
  // constant thrust equal to weight + drag keeps the speed nearly steady; compare the pitch period
  const d = calm(clone(E.DEFAULT_DESIGN));
  d.launch.wind = 4; d.launch.terrain = 'water';
  const r = E.flySim(d, F20, { delay: 6, sample: 0.001 });
  const s = r.series, tb = F20.burnTime;
  // zero crossings of the pitch rate during the boost after rail exit
  const z = [];
  for (let i = 1; i < s.t.length; i++) if (s.t[i] > r.metrics.railExitT + 0.02 && s.t[i] < tb && s.om[i - 1] * s.om[i] < 0) z.push(s.t[i]);
  assert.ok(z.length >= 3, 'oscillates');
  const period = 2 * (z[2] - z[1]);
  const tm = (z[1] + z[2]) / 2; const k = s.t.findIndex((x) => x >= tm);
  const pc = E.pitchCoefficients(d, F20, tm, s.v[k], s.z[k]);
  const Tpred = (2 * Math.PI) / (pc.wn * Math.sqrt(1 - pc.zeta * pc.zeta));
  assert.ok(rel(period, Tpred) < 0.12, `period ${period} vs ${Tpred}`);
});

test('a stable rocket turns into the wind, more so with more margin', () => {
  const d = calm(clone(E.DEFAULT_DESIGN)); d.launch.wind = 6;
  const lo = E.flySim(d, F20, { delay: 6, cgShift: E.cgShiftForMargin(d, F20, 1) }).metrics;
  const hi = E.flySim(d, F20, { delay: 6, cgShift: E.cgShiftForMargin(d, F20, 4) }).metrics;
  assert.ok(lo.weathercock < 0 && hi.weathercock < lo.weathercock, `${lo.weathercock} ${hi.weathercock}`);
  assert.ok(hi.apogee < lo.apogee && hi.xApogee < lo.xApogee);
  assert.ok(!lo.tumbled && !hi.tumbled);
});

test('CP ahead of the CG: the rocket tumbles', () => {
  const d = clone(E.DEFAULT_DESIGN); d.launch.wind = 3;
  const r = E.flySim(d, F20, { delay: 6, cgShift: E.cgShiftForMargin(d, F20, -0.5) });
  assert.ok(r.metrics.tumbled && r.metrics.apogee < 150);
  assert.match(E.flightStory(r, d).title, /Tumbles|ground|Crashes/);
});

test('virtual CG shift gives the requested liftoff margin', () => {
  const d = clone(E.DEFAULT_DESIGN);
  const r = E.flySim(d, F20, { delay: 6, cgShift: E.cgShiftForMargin(d, F20, 1.2) });
  assert.ok(Math.abs(r.metrics.stability0 - 1.2) < 1e-9);
});

test('under the parachute in steady wind: drift = wind × descent time', () => {
  const d = perfect(clone(E.DEFAULT_DESIGN)); d.launch.wind = 4; d.launch.gust = 'none'; d.launch.terrain = 'water'; d.launch.angleDeg = 0;
  const r = E.flySim(d, F20, { delay: 6 });
  const s = r.series, dep = r.metrics.deploy;
  // integrate the local wind along the descent: the canopy moves with the air once it has slowed down
  let drift = 0;
  for (let i = 1; i < s.t.length; i++) if (s.t[i] > dep.t + 3) drift += s.wind[i] * (s.t[i] - s.t[i - 1]);
  const i3 = s.t.findIndex((x) => x > dep.t + 3);
  const moved = r.metrics.landingX - s.x[i3];
  assert.ok(rel(moved, drift) < 0.03, `${moved} vs ${drift}`);
});

test('rail tip-off: a tilted rail starts the rocket pitching; a vertical one does not', () => {
  const d = calm(clone(E.DEFAULT_DESIGN));
  assert.ok(Math.abs(E.flySim(d, F20, { delay: 6 }).metrics.tipOffRate) < 1e-6);
  d.launch.angleDeg = 10;
  assert.ok(E.flySim(d, F20, { delay: 6 }).metrics.tipOffRate > 0.5);
});

test('thrust misalignment turns a low-margin rocket more than a high-margin one', () => {
  const d = calm(clone(E.DEFAULT_DESIGN)); d.build = { thrustMis: 0.5, finMis: 0 };
  const lo = E.flySim(d, F20, { delay: 6, cgShift: E.cgShiftForMargin(d, F20, 0.8) }).metrics;
  const hi = E.flySim(d, F20, { delay: 6, cgShift: E.cgShiftForMargin(d, F20, 4) }).metrics;
  assert.ok(Math.abs(lo.weathercock) > 2 * Math.abs(hi.weathercock), `${lo.weathercock} vs ${hi.weathercock}`);
});

test('ejection timing: at burnout the chute opens fast and tears; near apogee it opens gently', () => {
  const d = clone(E.DEFAULT_DESIGN);
  const early = E.flySim(d, F20, { delay: 0 }).metrics, good = E.flySim(d, F20, { delay: 6 }).metrics;
  assert.ok(early.deploy.beforeApogee && early.deploy.vRel > 100);
  assert.ok(early.torn && early.landed.v > 2 * good.landed.v, 'torn chute, hard landing');
  assert.ok(!good.torn && good.shock.F < 20 && good.landed.v < 7);
  // fill time t_f = n·D/V with n = 8
  assert.ok(rel(early.deploy.tFill, Math.max(0.03, (8 * d.recovery.chuteDia) / early.deploy.vRel)) < 1e-9);
});

test('a stronger recovery system survives the same early ejection', () => {
  const d = clone(E.DEFAULT_DESIGN); d.recovery.strength = 2000;
  const m = E.flySim(d, F20, { delay: 0 }).metrics;
  assert.ok(!m.torn && m.shock.F > 300);
});

test('each launch draws its own misalignment around the set value', () => {
  const d = clone(E.DEFAULT_DESIGN); const seen = new Set();
  for (let s = 1; s <= 8; s++) { d.launch.seed = s; seen.add(E.flySim(d, F20, { delay: 6, sample: 0.1 }).metrics.actual.thrustMis.toFixed(3)); }
  assert.ok(seen.size >= 7);
});

test('crash: an unstable rocket hits the ground before ejection, under power or falling', () => {
  const d = clone(E.DEFAULT_DESIGN); d.launch.wind = 3;
  const r = E.dispersion(d, F20, { n: 10, delay: 6, cgShift: E.cgShiftForMargin(d, F20, -0.3) });
  assert.ok(r.count.crash >= 8, JSON.stringify(r.count));
  d.launch.seed = r.runs.find((x) => x.outcome === 'crash').seed;
  const m = E.flySim(d, F20, { delay: 6, cgShift: E.cgShiftForMargin(d, F20, -0.3) }).metrics;
  assert.ok(m.impact && m.impact.v > 10 && m.apogee < 150);
  assert.match(E.flightStory({ metrics: m }, d).title, /ground|Crashes/);
});

test('dispersion: crashes fall as margin grows; a well-margined rocket flies well', () => {
  const d = clone(E.DEFAULT_DESIGN); d.launch.wind = 3;
  const c = (sm) => E.dispersion(d, F20, { n: 10, delay: 6, cgShift: E.cgShiftForMargin(d, F20, sm) }).count;
  const a = c(0), b = c(0.3), g = c(1.5);
  assert.ok(a.crash >= b.crash && b.crash >= g.crash, `${a.crash} ${b.crash} ${g.crash}`);
  assert.ok(g.good >= 9 && g.crash === 0);
});

test('margin ballast: the added weight gives exactly the target margin', () => {
  const d = clone(E.DEFAULT_DESIGN);
  for (const sm of [0.5, 4]) {
    const b = E.marginBallast(d, F20, sm);
    assert.equal(b.where, sm < 2.25 ? 'tail' : 'nose');
    const m = E.flySim(d, F20, { delay: 6, ballast: b }).metrics;
    assert.ok(Math.abs(m.stability0 - sm) < 1e-6, `${m.stability0}`);
    assert.ok(rel(m.mass0 - b.m, E.massAt(d, F20, 0).m) < 1e-9);
  }
});

test('overstable for real: nose weight costs apogee and the rocket turns more into a crosswind', () => {
  const d = perfect(clone(E.DEFAULT_DESIGN)); d.launch.wind = 7; d.launch.gust = 'none';
  const base = E.flySim(d, F20, { delay: 6 }).metrics;
  const over = E.flySim(d, F20, { delay: 6, ballast: E.marginBallast(d, F20, 5) }).metrics;
  assert.ok(over.apogee < 0.85 * base.apogee, `${over.apogee} vs ${base.apogee}`);
  assert.ok(over.weathercock < base.weathercock - 5, `${over.weathercock} vs ${base.weathercock}`);
  assert.ok(over.railExitV < base.railExitV);
});
