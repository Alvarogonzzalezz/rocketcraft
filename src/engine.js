// RocketCraft physics engine.
// Pure functions, no DOM: the same file runs in the browser and in the Node tests.
// Units: SI everywhere (m, kg, s, N). Axial positions x are measured from the nose tip, positive aft.

export const G0 = 9.80665;
const R_AIR = 287.05;
const GAMMA = 1.4;

// ---------------------------------------------------------------- atmosphere
// ISA troposphere (valid to 11 km, which covers hobby rockets).
export function atmosphere(hAbs, dT = 0, pScale = 1, rh = 0) {
  const h = Math.min(Math.max(hAbs, 0), 11000);
  const Tisa = 288.15 - 0.0065 * h;
  const p = 101325 * pScale * Math.pow(Tisa / 288.15, 5.25588);
  const T = Tisa + dT;
  // moist air: water vapour (Magnus formula) is lighter than dry air
  const Tc = T - 273.15;
  const e = Math.min(Math.max(rh, 0), 100) / 100 * 610.94 * Math.exp((17.625 * Tc) / (Tc + 243.04));
  const rho = (p - e) / (R_AIR * T) + e / (461.5 * T);
  const a = Math.sqrt(GAMMA * R_AIR * T);
  const mu = (1.458e-6 * Math.pow(T, 1.5)) / (T + 110.4); // Sutherland
  return { T, p, rho, a, e, nu: mu / rho };
}

// Atmosphere for a launch: site altitude, temperature offset, sea-level pressure (hPa) and humidity (%).
export function siteAtmosphere(launch, z) {
  return atmosphere((launch.siteAlt || 0) + z, launch.dT || 0, (launch.pressure ?? 1013.25) / 1013.25, launch.humidity ?? 0);
}

// ---------------------------------------------------------------- motors (.eng / RASP format)
export function parseEng(text, label = '') {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length);
  let header = null;
  const pts = [];
  for (const line of lines) {
    if (line.startsWith(';')) {
      if (header && pts.length) break; // comment after data ends this motor
      continue;
    }
    const tok = line.split(/\s+/);
    if (!header) {
      if (tok.length < 7) throw new Error('Invalid .eng header: ' + line);
      header = {
        name: tok[0],
        diameter: parseFloat(tok[1]) / 1000,
        length: parseFloat(tok[2]) / 1000,
        delays: tok[3],
        mProp: parseFloat(tok[4]),
        mTotal: parseFloat(tok[5]),
        maker: tok.slice(6).join(' '),
      };
      continue;
    }
    const t = parseFloat(tok[0]);
    const f = parseFloat(tok[1]);
    if (Number.isFinite(t) && Number.isFinite(f)) pts.push([t, f]);
  }
  if (!header || pts.length < 2) throw new Error('No thrust data found in .eng file');
  if (pts[0][0] > 0) pts.unshift([0, 0]);
  const time = pts.map((p) => p[0]);
  const thrust = pts.map((p) => p[1]);
  return makeMotor({ ...header, time, thrust, label: label || `${header.maker} ${header.name}` });
}

export function makeMotor(m) {
  // Cumulative impulse table (trapezoidal), used for thrust and propellant mass.
  const cum = [0];
  for (let i = 1; i < m.time.length; i++) {
    cum.push(cum[i - 1] + 0.5 * (m.thrust[i] + m.thrust[i - 1]) * (m.time[i] - m.time[i - 1]));
  }
  const impulse = cum[cum.length - 1];
  const burnTime = m.time[m.time.length - 1];
  const isp = m.mProp > 0 ? impulse / (m.mProp * G0) : NaN;
  const delays = String(m.delays || '')
    .split('-')
    .map((d) => parseFloat(d))
    .filter((d) => Number.isFinite(d));
  return { ...m, cum, impulse, burnTime, avgThrust: impulse / burnTime, maxThrust: Math.max(...m.thrust), isp, delayList: delays };
}

function interp(xs, ys, x) {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  let lo = 0, hi = xs.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid; else hi = mid;
  }
  const f = (x - xs[lo]) / (xs[hi] - xs[lo]);
  return ys[lo] + f * (ys[hi] - ys[lo]);
}

export function motorThrust(motor, t) {
  if (t < 0 || t > motor.burnTime) return 0;
  return interp(motor.time, motor.thrust, t);
}

export function motorImpulseAt(motor, t) {
  if (t <= 0) return 0;
  if (t >= motor.burnTime) return motor.impulse;
  // integrate exactly within the segment
  let i = 1;
  while (motor.time[i] < t) i++;
  const t0 = motor.time[i - 1];
  const f0 = motor.thrust[i - 1];
  const f1 = interp(motor.time, motor.thrust, t);
  return motor.cum[i - 1] + 0.5 * (f0 + f1) * (t - t0);
}

export function motorPropMass(motor, t) {
  return motor.mProp * Math.max(0, 1 - motorImpulseAt(motor, t) / motor.impulse);
}

// Plausibility check of the published propellant mass (the error solidprop-sizer found).
export function motorIspCheck(motor) {
  const isp = motor.isp;
  if (!Number.isFinite(isp)) return { ok: false, msg: 'Propellant mass missing' };
  // Black-powder hobby motors deliver roughly 60-140 s; composite (APCP) motors roughly 120-260 s.
  const blackPowder = /klima|estes|quest|centuri|sachsen/i.test(motor.maker || '');
  const [lo, hi] = blackPowder ? [60, 140] : [80, 260];
  if (isp < lo || isp > hi) {
    return { ok: false, msg: `Isp = ${isp.toFixed(0)} s is not plausible for this motor type (${lo}-${hi} s): check the propellant mass in the file` };
  }
  return { ok: true, msg: `Isp = ${isp.toFixed(0)} s` };
}

// ---------------------------------------------------------------- materials & finishes
export const MATERIALS = {
  cardboard: { label: 'Cardboard (kraft tube)', rho: 680 },
  pla: { label: 'PLA (3D printed, solid)', rho: 1240 },
  petg: { label: 'PETG (3D printed, solid)', rho: 1270 },
  balsa: { label: 'Balsa', rho: 170 },
  plywood: { label: 'Birch plywood', rho: 630 },
  fiberglass: { label: 'Fiberglass', rho: 1850 },
  carbon: { label: 'Carbon fiber', rho: 1600 },
};

// Equivalent sand roughness [m], same values OpenRocket uses for its finish presets.
export const FINISHES = {
  rough: { label: 'Rough', k: 500e-6 },
  unfinished: { label: 'Unfinished', k: 150e-6 },
  regular: { label: 'Regular paint', k: 60e-6 },
  smooth: { label: 'Smooth paint', k: 20e-6 },
  polished: { label: 'Polished', k: 2e-6 },
};

export const NOSE_SHAPES = {
  conical: 'Conical',
  ogive: 'Tangent ogive',
  parabolic: 'Parabolic',
  vonkarman: 'Von Kármán (Haack)',
};

// ---------------------------------------------------------------- default design
// Generic demo rocket (illustrative values, not a real kit). Replace with your own measurements.
export const DEFAULT_DESIGN = {
  name: 'Demo rocket',
  nose: { shape: 'ogive', length: 0.15, thickness: 0.0015, material: 'pla' },
  body: { diameter: 0.05, length: 0.55, thickness: 0.0008, material: 'cardboard' },
  fins: { count: 3, root: 0.1, tip: 0.04, span: 0.058, sweep: 0.05, thickness: 0.003, fromAft: 0.0, material: 'plywood' },
  masses: { recovery: 0.045, recoveryPos: 0.22, ballast: 0.0 },
  measured: { enabled: false, mass: 0.09, cg: 0.30 }, // weighed rocket without motor overrides the estimate
  motorOverhang: 0.005,
  finish: 'regular',
  launch: { railLength: 1.0, angleDeg: 5, siteAlt: 10, dT: 0, wind: 3, pressure: 1013.25, humidity: 50, gust: 'light', terrain: 'open', seed: 1 },
  recovery: { delay: 'auto', chuteDia: 0.45, chuteCd: 0.75, strength: 300 },
  build: { thrustMis: 0.3, finMis: 0.2 },
  cdOverride: null,
};

// ---------------------------------------------------------------- geometry
export function noseRadius(shape, L, R, x) {
  const u = Math.min(Math.max(x / L, 0), 1);
  switch (shape) {
    case 'conical':
      return R * u;
    case 'ogive': {
      const rho = (R * R + L * L) / (2 * R);
      return Math.sqrt(Math.max(rho * rho - (L - x) * (L - x), 0)) + R - rho;
    }
    case 'parabolic':
      return R * (2 * u - u * u);
    case 'vonkarman': {
      const th = Math.acos(1 - 2 * u);
      return (R / Math.sqrt(Math.PI)) * Math.sqrt(Math.max(th - Math.sin(2 * th) / 2, 0));
    }
    default:
      throw new Error('Unknown nose shape ' + shape);
  }
}

// Numerical integrals over the nose profile: volume, wetted area and their first moments.
export function noseIntegrals(shape, L, R, n = 400) {
  let V = 0, Vx = 0, A = 0, Ax = 0;
  for (let i = 0; i < n; i++) {
    const x0 = (i / n) * L, x1 = ((i + 1) / n) * L, xm = 0.5 * (x0 + x1);
    const r0 = noseRadius(shape, L, R, x0), r1 = noseRadius(shape, L, R, x1);
    const dx = x1 - x0, rm = 0.5 * (r0 + r1);
    const dV = (Math.PI * dx * (r0 * r0 + r0 * r1 + r1 * r1)) / 3; // frustum
    const dA = Math.PI * (r0 + r1) * Math.sqrt(dx * dx + (r1 - r0) * (r1 - r0)); // frustum side
    V += dV; Vx += dV * xm; A += dA; Ax += dA * xm;
    void rm;
  }
  return { V, A, xV: Vx / V, xA: Ax / A };
}

export function geometry(d) {
  const R = d.body.diameter / 2;
  const Ln = d.nose.length;
  const L = Ln + d.body.length;
  const f = d.fins;
  const xFinLE = L - f.fromAft - f.root; // fin root leading edge
  const finArea = 0.5 * (f.root + f.tip) * f.span;
  const mac = (2 / 3) * (f.root + f.tip - (f.root * f.tip) / (f.root + f.tip));
  const nose = noseIntegrals(d.nose.shape, Ln, R);
  return {
    R, Ln, L, xFinLE, finArea, mac, nose,
    aRef: Math.PI * R * R,
    fineness: L / d.body.diameter,
    wetBody: nose.A + 2 * Math.PI * R * d.body.length,
    wetFins: 2 * f.count * finArea,
  };
}

// ---------------------------------------------------------------- mass & centre of gravity
export function massItems(d, g = geometry(d)) {
  const f = d.fins;
  const items = [];
  const rhoN = MATERIALS[d.nose.material].rho;
  items.push({ name: 'Nose cone', m: rhoN * d.nose.thickness * g.nose.A, x: g.nose.xA });
  const rhoB = MATERIALS[d.body.material].rho;
  const ri = Math.max(g.R - d.body.thickness, 0);
  items.push({ name: 'Body tube', m: rhoB * Math.PI * (g.R * g.R - ri * ri) * d.body.length, x: g.Ln + d.body.length / 2 });
  const rhoF = MATERIALS[f.material].rho;
  const xc = (f.sweep * (f.root + 2 * f.tip) + (f.root * f.root + f.root * f.tip + f.tip * f.tip)) / (3 * (f.root + f.tip));
  items.push({ name: 'Fins', m: rhoF * g.finArea * f.thickness * f.count, x: g.xFinLE + xc });
  if (d.masses.recovery > 0) items.push({ name: 'Recovery & payload', m: d.masses.recovery, x: d.masses.recoveryPos });
  if (d.masses.ballast > 0) items.push({ name: 'Nose ballast', m: d.masses.ballast, x: 0.6 * g.Ln });
  return items;
}

export function dryMass(d, g = geometry(d)) {
  if (d.measured && d.measured.enabled) {
    const b = d.masses.ballast || 0, xb = 0.6 * g.Ln;
    const m = d.measured.mass + b;
    return { m, x: (d.measured.mass * d.measured.cg + b * xb) / m, measured: true };
  }
  return sumMass(massItems(d, g));
}

export function sumMass(items) {
  const m = items.reduce((s, i) => s + i.m, 0);
  const x = items.reduce((s, i) => s + i.m * i.x, 0) / m;
  return { m, x };
}

// Rocket + motor at time t (propellant burns in proportion to delivered impulse).
export function massAt(d, motor, t, g = geometry(d), dry = dryMass(d, g)) {
  const xMotor = g.L + d.motorOverhang - motor.length / 2;
  const mMotor = motor.mTotal - motor.mProp + motorPropMass(motor, t);
  const m = dry.m + mMotor;
  return { m, cg: (dry.m * dry.x + mMotor * xMotor) / m };
}

// ---------------------------------------------------------------- Barrowman centre of pressure
export function barrowman(d, g = geometry(d)) {
  const f = d.fins;
  // Nose: slender-body theory, CNa = 2, X = L - V / A_base (gives 2/3 L for a cone, 0.466 L for an ogive)
  const cnNose = 2;
  const xNose = g.Ln - g.nose.V / g.aRef;
  // Fins (Barrowman 1967, three or four fins)
  const lf = Math.sqrt(f.span * f.span + Math.pow(f.sweep + f.tip / 2 - f.root / 2, 2));
  const K = 1 + g.R / (f.span + g.R); // fin-body interference
  const cnFins = (K * 4 * f.count * Math.pow(f.span / d.body.diameter, 2)) /
    (1 + Math.sqrt(1 + Math.pow((2 * lf) / (f.root + f.tip), 2)));
  const xFins = g.xFinLE + (f.sweep * (f.root + 2 * f.tip)) / (3 * (f.root + f.tip)) +
    (1 / 6) * (f.root + f.tip - (f.root * f.tip) / (f.root + f.tip));
  const cn = cnNose + cnFins;
  return { cnNose, xNose, cnFins, xFins, lf, K, cn, xcp: (cnNose * xNose + cnFins * xFins) / cn };
}

// ---------------------------------------------------------------- drag (subsonic component build-up)
export function dragCoefficient(d, g, v, atm, burning, motor) {
  if (d.cdOverride != null) return { cd: d.cdOverride, parts: { override: d.cdOverride } };
  const f = d.fins;
  const M = v / atm.a;
  const Ms = Math.min(M, 0.9); // the subsonic formulas are frozen above M = 0.9
  const Re = Math.max((v * g.L) / atm.nu, 1);
  let cf = Re < 1e4 ? 1.48e-2 : 1 / Math.pow(1.5 * Math.log(Re) - 5.6, 2);
  const cfRough = 0.032 * Math.pow(FINISHES[d.finish].k / g.L, 0.2);
  cf = Math.max(cf, cfRough) * (1 - 0.1 * Ms * Ms);
  const friction = (cf * ((1 + 1 / (2 * g.fineness)) * g.wetBody + (1 + (2 * f.thickness) / g.mac) * g.wetFins)) / g.aRef;
  const baseCoef = 0.12 + 0.13 * Ms * Ms;
  const aMotor = burning ? Math.PI * Math.pow(motor.diameter / 2, 2) : 0;
  const base = (baseCoef * Math.max(g.aRef - aMotor, 0)) / g.aRef;
  const finFront = f.count * f.thickness * f.span;
  const finLE = ((Math.pow(1 - Ms * Ms, -0.417) - 1) * finFront) / g.aRef; // rounded leading edges
  const finTE = (baseCoef * finFront) / g.aRef; // square trailing edges
  let nosePressure = 0;
  if (d.nose.shape === 'conical') {
    const phi = Math.atan(g.R / g.Ln);
    nosePressure = 0.8 * Math.pow(Math.sin(phi), 2);
  }
  const parts = { friction, base, finLE, finTE, nosePressure };
  return { cd: friction + base + finLE + finTE + nosePressure, parts, M, Re, cf };
}

// ---------------------------------------------------------------- flight simulation
// 2-DOF point mass: launch rail, then flight with the rocket aligned with its velocity (no wind).
export function simulate(d, motor, opts = {}) {
  const dt = opts.dt ?? 0.002;
  const tMax = opts.tMax ?? 300;
  const g = geometry(d);
  const dry = dryMass(d, g);
  const th = (d.launch.angleDeg * Math.PI) / 180;
  const ux = Math.sin(th), uz = Math.cos(th);
  const h0 = d.launch.siteAlt;

  const forces = (t, s) => {
    const T = motorThrust(motor, t);
    const { m } = massAt(d, motor, t, g, dry);
    const v = Math.hypot(s.vx, s.vz);
    const atm = siteAtmosphere(d.launch, s.z);
    const dr = dragCoefficient(d, g, Math.max(v, 1e-6), atm, T > 0, motor);
    const D = 0.5 * atm.rho * v * v * dr.cd * g.aRef;
    return { T, m, v, D, atm, dr };
  };

  // state: position (x downrange, z up), velocity, and phase
  let s = { x: 0, z: 0, vx: 0, vz: 0 };
  let t = 0;
  let phase = 'pad'; // pad -> rail -> free
  let railExitV = NaN, railExitT = NaN;
  const out = { t: [], x: [], z: [], v: [], a: [], mach: [], cd: [], thrust: [], mass: [], cg: [] };
  const cp = barrowman(d, g);

  const deriv = (tt, st, ph) => {
    const F = forces(tt, st);
    if (ph === 'free') {
      const ex = F.v > 1e-9 ? st.vx / F.v : ux;
      const ez = F.v > 1e-9 ? st.vz / F.v : uz;
      return { dx: st.vx, dz: st.vz, dvx: ((F.T - F.D) * ex) / F.m, dvz: ((F.T - F.D) * ez) / F.m - G0, F };
    }
    // on the rail: 1-D motion along the rail direction
    const vAlong = st.vx * ux + st.vz * uz;
    let aAlong = (F.T - F.D * Math.sign(vAlong || 1) - F.m * G0 * uz) / F.m;
    if (vAlong <= 0 && aAlong < 0) aAlong = 0; // resting on the pad
    return { dx: st.vx, dz: st.vz, dvx: aAlong * ux, dvz: aAlong * uz, F };
  };

  let apogee = null, groundHit = false;
  let prevVz = 0;
  // keep flying after apogee until the latest possible ejection, to know the speed at deployment
  const userDelay = d.recovery && d.recovery.delay !== 'auto' ? Number(d.recovery.delay) : null;
  const tEnd = motor.burnTime + Math.max(userDelay ?? 0, ...(motor.delayList.length ? motor.delayList : [0])) + 0.05;
  let maxV = 0, maxA = 0, maxM = 0, tMaxV = 0;
  for (let step = 0; t < tMax; step++) {
    const k1 = deriv(t, s, phase);
    if (phase === 'pad' && k1.F.T > k1.F.m * G0 * uz) phase = 'rail';
    const add = (a, k, h) => ({ x: a.x + k.dx * h, z: a.z + k.dz * h, vx: a.vx + k.dvx * h, vz: a.vz + k.dvz * h });
    const k2 = deriv(t + dt / 2, add(s, k1, dt / 2), phase);
    const k3 = deriv(t + dt / 2, add(s, k2, dt / 2), phase);
    const k4 = deriv(t + dt, add(s, k3, dt), phase);
    const ns = {
      x: s.x + (dt / 6) * (k1.dx + 2 * k2.dx + 2 * k3.dx + k4.dx),
      z: s.z + (dt / 6) * (k1.dz + 2 * k2.dz + 2 * k3.dz + k4.dz),
      vx: s.vx + (dt / 6) * (k1.dvx + 2 * k2.dvx + 2 * k3.dvx + k4.dvx),
      vz: s.vz + (dt / 6) * (k1.dvz + 2 * k2.dvz + 2 * k3.dvz + k4.dvz),
    };
    const F = k1.F;
    const acc = Math.hypot(k1.dvx, k1.dvz);
    if (step % 5 === 0) {
      out.t.push(t); out.x.push(s.x); out.z.push(s.z); out.v.push(F.v); out.a.push(acc / G0);
      out.mach.push(F.v / F.atm.a); out.cd.push(F.dr.cd); out.thrust.push(F.T); out.mass.push(F.m);
      out.cg.push(massAt(d, motor, t, g, dry).cg);
    }
    if (F.v > maxV) { maxV = F.v; tMaxV = t; }
    if (F.v / F.atm.a > maxM) maxM = F.v / F.atm.a;
    if (acc > maxA && phase !== 'pad') maxA = acc;

    if (phase === 'rail') {
      const sAlong = ns.x * ux + ns.z * uz;
      if (sAlong >= d.launch.railLength) {
        phase = 'free';
        railExitV = Math.hypot(ns.vx, ns.vz);
        railExitT = t + dt;
      }
    }
    if (!apogee && phase === 'free' && prevVz > 0 && ns.vz <= 0) {
      const frac = prevVz / (prevVz - ns.vz);
      apogee = { t: t + frac * dt, z: s.z + frac * (ns.z - s.z), x: s.x + frac * (ns.x - s.x) };
    }
    if (apogee && (t >= Math.max(apogee.t, tEnd) || ns.z < 0)) { if (ns.z < 0) groundHit = true; s = ns; t += dt; break; }
    prevVz = ns.vz;
    s = ns;
    t += dt;
    if (phase === 'pad' && t > motor.burnTime) break; // never lifted off
  }

  const m0 = massAt(d, motor, 0, g, dry).m;
  const cgSeries = out.cg;
  const smSeries = cgSeries.map((x) => (cp.xcp - x) / d.body.diameter);
  // stability while flying fast enough for the fins to work (from rail exit to apogee)
  let smMin = Infinity;
  for (let i = 0; i < out.t.length; i++) if (out.t[i] >= (railExitT || 0) && (!apogee || out.t[i] <= apogee.t)) smMin = Math.min(smMin, smSeries[i]);
  const cg0 = massAt(d, motor, 0, g, dry).cg;
  const cgBo = massAt(d, motor, motor.burnTime, g, dry).cg;
  const idealDelay = apogee ? apogee.t - motor.burnTime : NaN;
  let delay = null;
  if (apogee && motor.delayList.length) {
    delay = motor.delayList.reduce((best, x) => (Math.abs(x - idealDelay) < Math.abs(best - idealDelay) ? x : best), motor.delayList[0]);
  }
  // ---- recovery: ejection, parachute descent and wind drift
  const rec = d.recovery || DEFAULT_DESIGN.recovery;
  const wind = d.launch.wind ?? 0;
  const usedDelay = userDelay ?? (delay ?? idealDelay);
  const tDeploy = motor.burnTime + usedDelay;
  const at = (arr, tt) => {
    const ts = out.t; if (!ts.length || tt > ts[ts.length - 1]) return NaN;
    let i = 1; while (i < ts.length && ts[i] < tt) i++;
    if (i >= ts.length) return arr[arr.length - 1];
    const f = (tt - ts[i - 1]) / (ts[i] - ts[i - 1]); return arr[i - 1] + f * (arr[i] - arr[i - 1]);
  };
  const deployZ = at(out.z, tDeploy), deployV = at(out.v, tDeploy), deployX = at(out.x, tDeploy);
  const mBo = massAt(d, motor, motor.burnTime, g, dry).m;
  const aChute = Math.PI * rec.chuteDia * rec.chuteDia / 4;
  const rhoDesc = siteAtmosphere(d.launch, Number.isFinite(deployZ) ? deployZ / 2 : 0).rho;
  const descentRate = Math.sqrt((2 * mBo * G0) / (rhoDesc * rec.chuteCd * aChute));
  const descentTime = Number.isFinite(deployZ) ? deployZ / descentRate : NaN;
  const drift = wind * descentTime;
  const recovery = {
    delayUsed: usedDelay, tDeploy, deployAlt: deployZ, deployV, deployOk: Number.isFinite(deployZ) && !(groundHit && tDeploy > t),
    descentRate, descentTime, drift, landing: (Number.isFinite(deployX) ? deployX : 0) + drift,
  };
  return {
    recovery,
    series: { ...out, sm: smSeries },
    cp, dry, geometry: g,
    metrics: {
      liftoffMass: m0,
      cg0, cgBurnout: cgBo,
      xcp: cp.xcp,
      stability0: (cp.xcp - cg0) / d.body.diameter,
      stabilityMin: Number.isFinite(smMin) ? smMin : (cp.xcp - cg0) / d.body.diameter,
      twr: motor.avgThrust / (m0 * G0),
      liftedOff: phase !== 'pad',
      railExitV, railExitT,
      apogee: apogee ? apogee.z : NaN,
      tApogee: apogee ? apogee.t : NaN,
      downrange: apogee ? apogee.x : NaN,
      maxV, tMaxV, maxMach: maxM, maxG: maxA / G0,
      windAoA: Number.isFinite(railExitV) ? (Math.atan2(d.launch.wind ?? 0, railExitV) * 180) / Math.PI : NaN,
      idealDelay, delay,
      cdAtMaxV: dragCoefficient(d, g, Math.max(maxV, 1), siteAtmosphere(d.launch, 0), false, motor).cd,
    },
  };
}

// Overall verdict shown in the header badge.
export function verdict(r) {
  const m = r.metrics;
  if (!m.liftedOff) return { level: 'bad', text: 'Does not lift off' };
  if (m.stability0 < 1) return { level: 'bad', text: 'Unstable: CG too far aft' };
  if (m.railExitV < 15) return { level: 'warn', text: 'Slow off the rail' };
  if (m.stability0 > 3) return { level: 'warn', text: 'Over-stable: may weathercock' };
  if (r.recovery && !r.recovery.deployOk) return { level: 'bad', text: 'Lands before the parachute opens' };
  if (m.windAoA > 15) return { level: 'warn', text: 'Too windy for this rail speed' };
  if (r.recovery && r.recovery.deployV > 25) return { level: 'warn', text: 'Fast deployment: check the delay' };
  if (r.recovery && r.recovery.descentRate > 7) return { level: 'warn', text: 'Hard landing: bigger parachute' };
  if (m.maxMach > 0.8) return { level: 'warn', text: 'Transonic: outside drag model' };
  return { level: 'ok', text: 'Nominal flight envelope' };
}

// ---------------------------------------------------------------- share links
export function encodeDesign(d) {
  const json = JSON.stringify(d);
  const b64 = typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(json))) : Buffer.from(json, 'utf8').toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeDesign(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const json = typeof atob === 'function' ? decodeURIComponent(escape(atob(b64))) : Buffer.from(b64, 'base64').toString('utf8');
  return JSON.parse(json);
}

// Nose ballast needed for a target static margin at liftoff (0 if already reached).
export function ballastFor(d, motor, target = 1.5) {
  const g = geometry(d);
  const base = { ...d, masses: { ...d.masses, ballast: 0 } };
  const dry = dryMass(base, g);
  const { m, cg } = massAt(base, motor, 0, g, dry);
  const xt = barrowman(d, g).xcp - target * d.body.diameter;
  const xb = 0.6 * g.Ln;
  if (cg <= xt) return 0;
  if (xt <= xb) return Infinity;
  return (m * (cg - xt)) / (xt - xb);
}

// ================================================================ 3-DOF launch simulation
// Planar flight with pitch: position (x downwind, z up), velocity and the pitch angle θ of the body
// axis measured from the vertical (positive = nose tilted downwind). Used by the animated launch view.

// ---------------------------------------------------------------- wind
// Mean wind follows a power law with height; turbulence is a sum of sines with a von Kármán-like
// spectrum, repeatable for a given seed, varying in time and with height.
export const TERRAINS = {
  water: { label: 'Open water or beach', p: 0.11 },
  open: { label: 'Open field, short grass', p: 0.15 },
  rough: { label: 'Fields with trees and hedges', p: 0.22 },
  urban: { label: 'Suburbs or near buildings', p: 0.3 },
};
export const GUSTS = {
  none: { label: 'Steady wind', I: 0 },
  light: { label: 'Light gusts', I: 0.1 },
  moderate: { label: 'Moderate gusts', I: 0.2 },
  strong: { label: 'Strong gusts', I: 0.35 },
};

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function windModel(launch) {
  const w10 = launch.wind || 0;
  const p = (TERRAINS[launch.terrain] || TERRAINS.open).p;
  const I = (GUSTS[launch.gust] || GUSTS.none).I;
  const sigma = I * w10;
  const rnd = mulberry32(((launch.seed ?? 1) * 2654435761) >>> 0);
  const N = 14, f0 = 0.03, f1 = 3, fc = 0.12;
  const comps = [];
  let var_ = 0;
  for (let k = 0; k < N; k++) {
    const f = f0 * Math.pow(f1 / f0, k / (N - 1));
    const df = f * Math.log(f1 / f0) / (N - 1);
    const S = 1 / Math.pow(1 + (f / fc) * (f / fc), 5 / 6);
    const a = Math.sqrt(S * df);
    var_ += (a * a) / 2;
    comps.push({ w: 2 * Math.PI * f, kz: (2 * Math.PI * f) / Math.max(w10, 2), a, ph: 2 * Math.PI * rnd() });
  }
  const norm = var_ > 0 ? sigma / Math.sqrt(var_) : 0;
  for (const c of comps) c.a *= norm;
  const at = (z, t) => {
    const zz = Math.max(z, 0);
    const mean = w10 * Math.pow(Math.max(zz, 0.5) / 10, p);
    let g = 0;
    if (sigma > 0) for (const c of comps) g += c.a * Math.sin(c.w * t + c.kz * zz + c.ph);
    return { mean, gust: g, w: mean + g * Math.min(1, (zz + 0.5) / 3) };
  };
  return { w10, p, sigma, at };
}

// ---------------------------------------------------------------- pitch moment of inertia
// Each part is a rod, tube or plate around its own centre, moved to the rocket CG (parallel axes).
export function inertiaAt(d, motor, t, g = geometry(d), dry = dryMass(d, g)) {
  const { m, cg } = massAt(d, motor, t, g, dry);
  const f = d.fins;
  const items = massItems(d, g);
  const self = (it) => {
    if (it.name === 'Nose cone') return it.m * (g.Ln * g.Ln / 18 + g.R * g.R / 4);
    if (it.name === 'Body tube') return it.m * (d.body.length * d.body.length / 12 + g.R * g.R / 2);
    if (it.name === 'Fins') return it.m * (f.root * f.root / 12 + Math.pow(g.R + f.span / 2, 2) / 2);
    if (it.name === 'Recovery & payload') return it.m * (0.1 * 0.1 / 12 + g.R * g.R / 4);
    return 0;
  };
  let Idry, xDry, mDry;
  const est = sumMass(items);
  const IestAboutOwn = items.reduce((s, it) => s + self(it) + it.m * Math.pow(it.x - est.x, 2), 0);
  if (dry.measured) {
    // weighed rocket: keep the estimated radius of gyration, scaled to the real mass
    Idry = (IestAboutOwn / est.m) * dry.m; xDry = dry.x; mDry = dry.m;
  } else { Idry = IestAboutOwn; xDry = est.x; mDry = est.m; }
  const mMotor = motor.mTotal - motor.mProp + motorPropMass(motor, t);
  const xMotor = g.L + d.motorOverhang - motor.length / 2;
  const rm = motor.diameter / 2;
  const Imotor = mMotor * (motor.length * motor.length / 12 + rm * rm / 4);
  const I = Idry + mDry * Math.pow(xDry - cg, 2) + Imotor + mMotor * Math.pow(xMotor - cg, 2);
  return { I, m, cg };
}

// Restoring (C1) and damping (C2) coefficients of the linearised pitch equation
//   I θ'' + C2 θ' + C1 α = 0     (Mandell, Caporaso & Bengen, "Topics in Advanced Model Rocketry")
// Adds a point mass (ballast) to a mass state {I, m, cg}; I stays about the new CG.
export function addMass(st, bal) {
  if (!bal || !bal.m) return st;
  const m = st.m + bal.m, cg = (st.m * st.cg + bal.m * bal.x) / m;
  const I = st.I + st.m * Math.pow(st.cg - cg, 2) + bal.m * Math.pow(bal.x - cg, 2);
  return { I, m, cg };
}

// The weight you would really add to reach a target liftoff margin: nose weight to raise it,
// tail weight (near the motor) to lower it. Returns {m, x, where} in kg and metres from the nose tip.
export function marginBallast(d, motor, target) {
  const g = geometry(d);
  const st = inertiaAt(d, motor, 0, g);
  const xcp = barrowman(d, g).xcp, want = xcp - target * d.body.diameter;
  if (Math.abs(want - st.cg) < 1e-6) return { m: 0, x: st.cg, where: 'none' };
  const nose = want < st.cg;
  const x = nose ? 0.55 * g.Ln : g.L - 0.03;
  if (nose ? want <= x : want >= x) return { m: Infinity, x, where: nose ? 'nose' : 'tail' };
  return { m: (st.m * (st.cg - want)) / (want - x), x, where: nose ? 'nose' : 'tail' };
}

export function pitchCoefficients(d, motor, t, V, z = 0, cgShift = 0, ballast = null) {
  const g = geometry(d);
  const b = barrowman(d, g);
  const { I, m, cg: cg0 } = addMass(inertiaAt(d, motor, t, g), ballast);
  const cg = cg0 + cgShift;
  const atm = siteAtmosphere(d.launch, z);
  const q = 0.5 * atm.rho * V * V;
  const C1 = q * g.aRef * (b.cnNose * (b.xNose - cg) + b.cnFins * (b.xFins - cg));
  const C2A = 0.5 * atm.rho * V * g.aRef * (b.cnNose * Math.pow(b.xNose - cg, 2) + b.cnFins * Math.pow(b.xFins - cg, 2));
  const T = motorThrust(motor, t);
  const mdot = motor.impulse > 0 ? (motor.mProp * T) / motor.impulse : 0;
  const C2R = mdot * Math.pow(g.L + d.motorOverhang - cg, 2);
  const C2 = C2A + C2R;
  const wn = C1 > 0 ? Math.sqrt(C1 / I) : NaN;
  const zeta = C1 > 0 ? C2 / (2 * Math.sqrt(C1 * I)) : NaN;
  return { C1, C2, C2A, C2R, I, m, cg, wn, zeta, fn: wn / (2 * Math.PI) };
}

// Static margin (calibres) at liftoff that a virtual CG shift produces, and the shift for a target.
export function cgShiftForMargin(d, motor, target) {
  const g = geometry(d);
  const cg0 = massAt(d, motor, 0, g).cg;
  return barrowman(d, g).xcp - target * d.body.diameter - cg0;
}

// ---------------------------------------------------------------- the 3-DOF solver
// opts: dt, cgShift (m, virtual CG move, + = aft), delay (s after burnout, null = no ejection), sample (s)
export function flySim(d, motor, opts = {}) {
  const dt = opts.dt ?? 0.002;
  const sample = opts.sample ?? 0.01;
  const cgShift = opts.cgShift ?? 0;
  const g = geometry(d);
  const dry = dryMass(d, g);
  const b = barrowman(d, g);
  const L = d.launch;
  const wind = windModel(L);
  const thR = (L.angleDeg * Math.PI) / 180;
  const ub = [Math.sin(thR), Math.cos(thR)];
  const rec = d.recovery || DEFAULT_DESIGN.recovery;
  const delay = opts.delay === undefined ? null : opts.delay;
  const tEject = delay == null ? Infinity : motor.burnTime + delay;
  const aChute = (Math.PI * rec.chuteDia * rec.chuteDia) / 4;
  const CDC = 1.2; // cross-flow drag of a cylinder
  // build imperfections (degrees). Their sign changes from launch to launch (seeded).
  const bld = { ...DEFAULT_DESIGN.build, ...(d.build || {}) };
  const rs = mulberry32(((L.seed ?? 1) * 7919 + 13) >>> 0);
  const sgnT = rs() < 0.5 ? -1 : 1, sgnF = rs() < 0.5 ? -1 : 1;
  // each motor and each build is different: the set value is the typical size, the actual one is
  // log-normal around it (most flights close to it, a few with two or three times as much), capped at 4°
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(rs(), 1e-9))) * Math.cos(2 * Math.PI * rs());
  const kT = bld.vary === false ? 1 : Math.exp(0.6 * gauss()), kF = bld.vary === false ? 1 : Math.exp(0.5 * gauss());
  const misT = Math.min(4, bld.thrustMis * kT), misF = Math.min(2, bld.finMis * kF);
  const thrustMis = (t) => sgnT * (misT * Math.PI / 180) * (1 + 1.0 * Math.exp(-t / 0.15)); // larger at ignition
  const finMis = sgnF * misF * Math.PI / 180;
  // rail guides: the front guide leaves first and the rocket pivots about the aft guide (tip-off)
  const guideGap = Math.min(0.35 * g.L, Math.max(L.railLength - 0.05, 0));
  const xGuide = g.L - Math.min(0.08, 0.15 * g.L);
  // parachute: canopy fill time from the fill constant (solid flat canopy n ≈ 8), and the load it can take
  const N_FILL = 8;
  const strength = rec.strength ?? 300;
  let tFill = 0.5, chuteCap = 1, torn = null, peakShock = { F: 0, g: 0, t: NaN };
  const sPlan = d.body.diameter * g.L, xPlan = 0.55 * g.L;
  const xNoz = g.L + d.motorOverhang;
  // inertia, mass and CG change slowly: tabulate them over the burn
  const nTab = 60, tab = [];
  const ballast = opts.ballast && Number.isFinite(opts.ballast.m) ? opts.ballast : null;
  for (let i = 0; i <= nTab; i++) { const tt = (motor.burnTime * i) / nTab; tab.push({ t: tt, ...addMass(inertiaAt(d, motor, tt, g, dry), ballast) }); }
  const mi = (t) => {
    if (t >= motor.burnTime) return tab[nTab];
    const u = (t / motor.burnTime) * nTab, i = Math.floor(u), f = u - i, A = tab[i], B = tab[i + 1];
    return { I: A.I + f * (B.I - A.I), m: A.m + f * (B.m - A.m), cg: A.cg + f * (B.cg - A.cg) };
  };

  // aerodynamic + thrust forces for the free-flying rigid body
  const rigid = (t, s, pivot = null) => {
    const T = motorThrust(motor, t);
    const { I, m, cg: cgTrue } = mi(t);
    const cg = cgTrue + cgShift;
    const atm = siteAtmosphere(L, s.z);
    const W = wind.at(s.z, t).w;
    const st = Math.sin(s.th), ct = Math.cos(s.th);
    const bx = st, bz = ct, nx = ct, nz = -st; // body axis and its normal
    const rx = s.vx - W, rz = s.vz;
    const V = Math.hypot(rx, rz);
    const vb = rx * bx + rz * bz, vn = rx * nx + rz * nz;
    const half = 0.5 * atm.rho;
    const cd = dragCoefficient(d, g, Math.max(V, 1e-3), atm, T > 0, motor).cd;
    const Fa = -half * g.aRef * cd * V * vb; // axial drag (sign follows the flow)
    const ref = pivot ?? cg; // moments about the CG, or about the aft rail guide during tip-off
    let Fn = 0, M = 0;
    for (const [cn, xc, inc] of [[b.cnNose, b.xNose, 0], [b.cnFins, b.xFins, finMis]]) {
      const l = xc - cg; const un = vn - l * s.om; const U = Math.hypot(un, vb);
      // a misaligned fin acts like a small built-in angle of attack (about half the fin set works in pitch)
      const F = -half * g.aRef * cn * U * un + (inc ? half * g.aRef * cn * U * U * Math.sin(inc) * 0.5 : 0);
      Fn += F; M += -(xc - ref) * F;
    }
    { // body cross-flow (matters at large angles of attack and while tumbling)
      const l = xPlan - cg; const un = vn - l * s.om;
      const F = -half * CDC * sPlan * Math.abs(un) * un; Fn += F; M += -(xPlan - ref) * F;
    }
    // thrust slightly off the axis: side force at the nozzle
    const dT = T > 0 ? thrustMis(t) : 0;
    const Tside = T * Math.sin(dT);
    Fn += Tside; M += -(xNoz - ref) * Tside;
    const mdot = motor.impulse > 0 ? (motor.mProp * T) / motor.impulse : 0;
    M += -mdot * Math.pow(xNoz - cg, 2) * s.om; // jet damping
    let Ieff = I;
    if (pivot != null) { M += m * G0 * st * (pivot - cg); Ieff = I + m * Math.pow(pivot - cg, 2); } // gravity about the guide
    const Fx = (T * Math.cos(dT) + Fa) * bx + Fn * nx, Fz = (T * Math.cos(dT) + Fa) * bz + Fn * nz - m * G0;
    const alpha = Math.atan2(-vn, vb);
    return { ax: Fx / m, az: Fz / m, dom: M / Ieff, T, m, V, W, alpha, cg, atm, cd, q: half * V * V };
  };
  // on the rail: only motion along the rail; side forces are taken by the rail
  const onRail = (t, s) => {
    const T = motorThrust(motor, t);
    const { m, cg } = mi(t);
    const atm = siteAtmosphere(L, s.z);
    const W = wind.at(s.z, t).w;
    const rx = s.vx - W, rz = s.vz; const V = Math.hypot(rx, rz);
    const vb = rx * ub[0] + rz * ub[1], vn = rx * ub[1] - rz * ub[0];
    const cd = dragCoefficient(d, g, Math.max(V, 1e-3), atm, T > 0, motor).cd;
    const Fa = -0.5 * atm.rho * g.aRef * cd * V * vb;
    let a = (T + Fa - m * G0 * ub[1]) / m;
    const vAlong = s.vx * ub[0] + s.vz * ub[1];
    if (vAlong <= 0 && a < 0) a = 0;
    return { ax: a * ub[0], az: a * ub[1], dom: 0, T, m, V, W, alpha: Math.atan2(-vn, vb), cg: cg + cgShift, atm, cd, q: 0.5 * atm.rho * V * V };
  };
  // tip-off: still sliding along the rail, but free to pitch about the aft guide
  const tipOff = (t, s) => {
    const r = onRail(t, s);
    const k = rigid(t, s, xGuide);
    return { ...r, dom: k.dom, alpha: k.alpha };
  };
  // under the parachute (point mass). The canopy fills in t_f = n·D/V; if the opening load
  // exceeds what the canopy and shock cord can take, it tears and keeps only a scrap of drag.
  const chute = (t, s) => {
    const { m } = mi(t);
    const atm = siteAtmosphere(L, s.z);
    const W = wind.at(s.z, t).w;
    const rx = s.vx - W, rz = s.vz; const V = Math.hypot(rx, rz);
    const u = Math.max(0, (t - tEject) / tFill);
    const open = Math.min(chuteCap, u * u);
    const CAc = rec.chuteCd * aChute * open;
    const CA = CAc + 0.5 * g.aRef;
    const k = (0.5 * atm.rho * CA * V) / m;
    return { ax: -k * rx, az: -k * rz - G0, dom: 0, T: 0, m, V, W, alpha: 0, cg: mi(t).cg + cgShift, atm, cd: 0, q: 0.5 * atm.rho * V * V, Fchute: 0.5 * atm.rho * CAc * V * V, open };
  };

  const out = { t: [], x: [], z: [], th: [], om: [], alpha: [], v: [], wind: [], thrust: [], phase: [], sm: [], q: [], open: [], torn: [] };
  let s = { x: 0, z: 0, vx: 0, vz: 0, th: thR, om: 0 };
  let t = 0, phase = 'pad';
  let railExitT = NaN, railExitV = NaN, railAoA = NaN, tipOffRate = 0;
  let apogee = null, prevVz = 0, maxAlpha = 0, tumbled = false, maxV = 0, maxQ = { q: 0, t: 0, V: 0, z: 0 };
  let deploy = null, landed = null, thBurnout = NaN;
  let nextSample = 0;
  const f = (ph) => (ph === 'chute' ? chute : ph === 'free' ? rigid : ph === 'tip' ? tipOff : onRail);
  const add = (a, k, h) => ({ x: a.x + a.vx * h, z: a.z + a.vz * h, vx: a.vx + k.ax * h, vz: a.vz + k.az * h, th: a.th + a.om * h, om: a.om + k.dom * h, _: 0 });
  const tMax = opts.tMax ?? 600;
  while (t < tMax) {
    const h = phase === 'chute' ? Math.max(dt, 0.01) : dt;
    const fn = f(phase);
    const k1 = fn(t, s);
    if (phase === 'pad') {
      if (k1.T > k1.m * G0 * ub[1]) phase = 'rail';
      else if (t > motor.burnTime) break;
    }
    if (t >= nextSample - 1e-9) {
      const sm = (b.xcp - k1.cg) / d.body.diameter;
      out.t.push(t); out.x.push(s.x); out.z.push(s.z); out.th.push(s.th); out.om.push(s.om); out.alpha.push(phase === 'free' || phase === 'tip' ? k1.alpha : 0);
      out.v.push(Math.hypot(s.vx, s.vz)); out.wind.push(k1.W); out.thrust.push(k1.T); out.phase.push(phase); out.sm.push(sm); out.q.push(k1.q); out.open.push(k1.open ?? 0); out.torn.push(torn ? 1 : 0);
      nextSample += sample;
    }
    const k2 = fn(t + h / 2, add(s, k1, h / 2));
    const s2 = add(s, k1, h / 2); void s2;
    const k3 = fn(t + h / 2, add(s, k2, h / 2));
    const k4 = fn(t + h, add(s, k3, h));
    const mid = (a, b2, c, d2) => (a + 2 * b2 + 2 * c + d2) / 6;
    const s1 = add(s, k1, h / 2), s3 = add(s, k2, h / 2), s4 = add(s, k3, h);
    const ns = {
      x: s.x + h * mid(s.vx, s1.vx, s3.vx, s4.vx),
      z: s.z + h * mid(s.vz, s1.vz, s3.vz, s4.vz),
      vx: s.vx + h * mid(k1.ax, k2.ax, k3.ax, k4.ax),
      vz: s.vz + h * mid(k1.az, k2.az, k3.az, k4.az),
      th: s.th + h * mid(s.om, s1.om, s3.om, s4.om),
      om: s.om + h * mid(k1.dom, k2.dom, k3.dom, k4.dom),
    };
    const v = Math.hypot(ns.vx, ns.vz);
    if (v > maxV) maxV = v;
    if (phase === 'free' && k1.q > maxQ.q) maxQ = { q: k1.q, t, V: k1.V, z: s.z };
    if (phase === 'free' && !apogee && k1.V > 10) {
      const a = Math.abs(k1.alpha); if (a > maxAlpha) maxAlpha = a; if (a > (45 * Math.PI) / 180) tumbled = true;
    }
    if (!Number.isFinite(thBurnout) && t + h >= motor.burnTime && phase !== 'pad') thBurnout = ns.th;
    const along = ns.x * ub[0] + ns.z * ub[1];
    if (phase === 'rail' && guideGap > 0.01 && along >= L.railLength - guideGap) { phase = 'tip'; }
    if ((phase === 'rail' || phase === 'tip') && along >= L.railLength) {
      phase = 'free'; railExitT = t + h; railExitV = v; tipOffRate = ns.om;
      const W = wind.at(ns.z, t + h).w; railAoA = Math.atan2(W * ub[1], v - W * ub[0]);
    }
    if (!apogee && (phase === 'free' || phase === 'chute') && prevVz > 0 && ns.vz <= 0) {
      const fr = prevVz / (prevVz - ns.vz);
      apogee = { t: t + fr * h, z: s.z + fr * (ns.z - s.z), x: s.x + fr * (ns.x - s.x) };
    }
    if (phase === 'chute') {
      if (k1.Fchute > peakShock.F) peakShock = { F: k1.Fchute, g: k1.Fchute / (k1.m * G0), t, v: k1.V };
      if (!torn && k1.Fchute > strength) { torn = { t, F: k1.Fchute, v: k1.V, z: s.z }; chuteCap = Math.min(0.12, k1.open); }
    }
    if ((phase === 'free' || phase === 'tip' || phase === 'rail') && t + h >= tEject) {
      const W = wind.at(ns.z, t + h).w; const vRel = Math.hypot(ns.vx - W, ns.vz);
      tFill = Math.min(3, Math.max(0.03, (N_FILL * rec.chuteDia) / Math.max(vRel, 1)));
      phase = 'chute';
      deploy = { t: t + h, z: ns.z, x: ns.x, v, vRel, vz: ns.vz, tFill, beforeApogee: !apogee };
    }
    prevVz = ns.vz;
    s = ns; t += h;
    if (phase !== 'pad' && phase !== 'rail' && phase !== 'tip' && s.z <= 0) {
      landed = { t, x: s.x, v, underChute: phase === 'chute' };
      out.t.push(t); out.x.push(s.x); out.z.push(0); out.th.push(s.th); out.om.push(0); out.alpha.push(0); out.v.push(v); out.wind.push(wind.at(0, t).w); out.thrust.push(0); out.phase.push(phase); out.sm.push(out.sm[out.sm.length - 1]); out.q.push(0); out.open.push(out.open[out.open.length - 1] || 0); out.torn.push(torn ? 1 : 0);
      break;
    }
  }
  const pc = pitchCoefficients(d, motor, Math.min(maxQ.t, motor.burnTime), Math.max(maxQ.V, 1), maxQ.z, cgShift, ballast);
  const cg0 = mi(0).cg + cgShift;
  const deg = 180 / Math.PI;
  return {
    series: out,
    wind,
    metrics: {
      liftedOff: phase !== 'pad', mass0: mi(0).m, ballast,
      stability0: (b.xcp - cg0) / d.body.diameter,
      railExitT, railExitV, railAoA: railAoA * deg,
      apogee: apogee ? apogee.z : NaN, tApogee: apogee ? apogee.t : NaN, xApogee: apogee ? apogee.x : NaN,
      maxAlpha: maxAlpha * deg, tumbled, maxV,
      thBurnout: thBurnout * deg, weathercock: (thBurnout - thR) * deg,
      deploy, landed, landingX: landed ? landed.x : NaN, tipOffRate: tipOffRate * deg,
      shock: peakShock, torn, strength, build: bld, signs: { thrust: sgnT, fins: sgnF }, actual: { thrustMis: sgnT * misT, finMis: sgnF * misF },
      impact: landed && !landed.underChute ? { v: landed.v, t: landed.t, x: landed.x, powered: motorThrust(motor, landed.t) > 0, energy: 0.5 * mi(landed.t).m * landed.v * landed.v } : null,
      lawnDart: landed ? !landed.underChute : false,
      wn: pc.wn, fn: pc.fn, zeta: pc.zeta, C1: pc.C1, C2: pc.C2, I: pc.I, maxQ: maxQ.q, vMaxQ: maxQ.V,
    },
  };
}

// A plain-language summary of a 3-DOF flight.
export function flightStory(r, d) {
  const m = r.metrics;
  if (!m.liftedOff) return { level: 'bad', title: 'Stays on the pad', text: 'The motor cannot lift this rocket.' };
  if (m.impact) {
    const why = m.stability0 < 1 ? `With ${m.stability0.toFixed(1)} cal the fins could not hold the nose into the airflow against this launch's kicks (thrust ${Math.abs(m.actual.thrustMis).toFixed(1)}° off axis, gusts, rail tip-off).` : 'The rocket came down before the ejection charge fired.';
    return { level: 'bad', title: m.impact.powered ? 'Powers into the ground' : 'Crashes before ejection', text: `${why} It hits the ground at ${m.impact.v.toFixed(0)} m/s (${m.impact.energy.toFixed(0)} J) after reaching only ${Number.isFinite(m.apogee) ? m.apogee.toFixed(0) : '–'} m.` };
  }
  if (m.tumbled || m.stability0 < 0) return { level: 'bad', title: 'Tumbles', text: `The angle of attack reached ${m.maxAlpha.toFixed(0)}°: with the CP ahead of (or too close to) the CG, the rocket cannot keep its nose into the airflow.` };
  if (m.lawnDart) return { level: 'bad', title: 'Hits the ground before ejection', text: 'The parachute never opens. Check the delay or the launch angle.' };
  if (m.torn) return { level: 'bad', title: 'Parachute torn', text: `The chute opened at ${m.deploy.vRel.toFixed(0)} m/s relative to the air and the opening load reached ${m.torn.F.toFixed(0)} N, more than the ${m.strength} N the canopy and shock cord can take. The rocket comes down almost unbraked at ${m.landed ? m.landed.v.toFixed(0) : '–'} m/s.` };
  const sm0 = m.stability0, wc0 = Math.abs(m.weathercock);
  if (sm0 > 3) {
    const bal = m.ballast && m.ballast.m > 0 && m.ballast.where === 'nose' ? ` The ${(m.ballast.m * 1000).toFixed(0)} g of nose weight it takes makes the rocket ${(m.ballast.m / (m.mass0 - m.ballast.m) * 100).toFixed(0)} % heavier, so it leaves the rail slower (${m.railExitV.toFixed(0)} m/s) and climbs less.` : '';
    const late = m.deploy && m.deploy.vRel > 25 ? ` Because the flight is shorter, the chute now opens late, at ${m.deploy.vRel.toFixed(0)} m/s.` : '';
    const turned = wc0 > 15 ? `turns ${wc0.toFixed(0)}° into the wind` : 'flies straight in this air';
    return { level: 'warn', title: wc0 > 15 ? `Overstable: turns ${wc0.toFixed(0)}° into the wind` : 'Straight, but overstable', text: `With ${sm0.toFixed(1)} cal it ${turned}, but this is not what you want.${bal} Its fins grip the relative wind so hard that any crosswind turns it into the wind${wc0 > 15 ? '' : ': try the "At the wind limit" preset'}.${late} 1–2 cal is the usual target.` };
  }
  if (m.deploy && m.deploy.vRel > 25) return { level: 'warn', title: m.deploy.beforeApogee ? 'Ejects while climbing' : 'Ejects late, falling fast', text: `The chute opens at ${m.deploy.vRel.toFixed(0)} m/s: opening shock ${m.shock.F.toFixed(0)} N (${m.shock.g.toFixed(0)} g). It held, but this risks a torn canopy or a zippered body tube. Aim for under about 20 m/s.` };
  const wc = Math.abs(m.weathercock), sm = m.stability0;
  if (wc > 15) {
    const why = sm < 1.2 ? `With only ${sm.toFixed(1)} cal the fins correct slowly, so the thrust misalignment, the rail tip-off and the gusts push the rocket around before it settles.`
      : sm > 3 ? `With ${sm.toFixed(1)} cal the rocket is overstable: it reacts strongly to the relative wind and turns into it.`
      : 'The wind and the small build imperfections add up.';
    return { level: 'warn', title: `Veers ${wc.toFixed(0)}° off the rail line`, text: `${why} It costs altitude and moves the apogee away from the pad.` };
  }
  if (m.maxAlpha > 10) return { level: 'warn', title: 'Wobbly climb', text: `Angle of attack up to ${m.maxAlpha.toFixed(0)}°. A faster rail exit, less wind or a little more margin would help.` };
  return { level: 'ok', title: 'Straight and stable', text: `Max angle of attack ${m.maxAlpha.toFixed(1)}°, turned ${wc.toFixed(1)}° from the rail by burnout. Chute opens at ${m.deploy ? m.deploy.vRel.toFixed(0) : '–'} m/s.` };
}

// Outcome of one flight, for the dispersion study. ref = apogee of a perfect flight.
export const OUTCOMES = {
  good: { label: 'Good flight', color: '#2f8a5f' },
  veer: { label: 'Veered or low', color: '#c98a1b' },
  tumble: { label: 'Tumbled, chute saved it', color: '#7b5ea7' },
  torn: { label: 'Chute torn', color: '#b3261e' },
  crash: { label: 'Crashed', color: '#1d1a15' },
};
export function outcomeOf(r, ref) {
  const m = r.metrics;
  if (m.impact || !m.liftedOff) return 'crash';
  if (m.torn) return 'torn';
  if (m.tumbled) return 'tumble';
  if (Math.abs(m.weathercock) > 20 || (ref && m.apogee < 0.8 * ref)) return 'veer';
  return 'good';
}

// Many launches of the same rocket in the same weather: each with its own gusts and imperfections.
export function dispersion(d, motor, { n = 20, delay, cgShift = 0, ballast = null, seed0 = 1, sample = 0.05, ref = null } = {}) {
  const dp = JSON.parse(JSON.stringify(d)); dp.build = { thrustMis: 0, finMis: 0 }; dp.launch.gust = 'none';
  if (ref == null) ref = flySim(dp, motor, { delay, cgShift, ballast, sample }).metrics.apogee;
  const runs = [];
  for (let i = 0; i < n; i++) {
    const di = JSON.parse(JSON.stringify(d)); di.launch.seed = seed0 + i;
    const r = flySim(di, motor, { delay, cgShift, ballast, sample });
    runs.push({ seed: seed0 + i, outcome: outcomeOf(r, ref), apogee: r.metrics.apogee, landingX: r.metrics.landingX, xApogee: r.metrics.xApogee, impactV: r.metrics.impact ? r.metrics.impact.v : null });
  }
  const count = Object.fromEntries(Object.keys(OUTCOMES).map((k) => [k, runs.filter((x) => x.outcome === k).length]));
  return { ref, runs, count };
}
