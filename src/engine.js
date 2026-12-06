// RocketCraft physics engine.
// Pure functions, no DOM: the same file runs in the browser and in the Node tests.
// Units: SI everywhere (m, kg, s, N). Axial positions x are measured from the nose tip, positive aft.

export const G0 = 9.80665;
const R_AIR = 287.05;
const GAMMA = 1.4;

// ---------------------------------------------------------------- atmosphere
// ISA troposphere (valid to 11 km, which covers hobby rockets).
export function atmosphere(hAbs, dT = 0) {
  const h = Math.min(Math.max(hAbs, 0), 11000);
  const Tisa = 288.15 - 0.0065 * h;
  const p = 101325 * Math.pow(Tisa / 288.15, 5.25588);
  const T = Tisa + dT;
  const rho = p / (R_AIR * T);
  const a = Math.sqrt(GAMMA * R_AIR * T);
  const mu = (1.458e-6 * Math.pow(T, 1.5)) / (T + 110.4); // Sutherland
  return { T, p, rho, a, nu: mu / rho };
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
// Example subscale rocket on a BT-60 tube with a Klima D9. Replace with real measurements.
export const DEFAULT_DESIGN = {
  name: 'BT-60 · Klima D9 demo',
  nose: { shape: 'ogive', length: 0.12, thickness: 0.0012, material: 'pla' },
  body: { diameter: 0.0416, length: 0.38, thickness: 0.0005, material: 'cardboard' },
  fins: { count: 3, root: 0.08, tip: 0.035, span: 0.055, sweep: 0.045, thickness: 0.002, fromAft: 0.0, material: 'pla' },
  masses: { recovery: 0.035, recoveryPos: 0.18, ballast: 0.0 },
  measured: { enabled: false, mass: 0.09, cg: 0.30 }, // weighed rocket without motor overrides the estimate
  motorOverhang: 0.005,
  finish: 'regular',
  launch: { railLength: 1.0, angleDeg: 5, siteAlt: 10, dT: 0, wind: 3 },
  recovery: { delay: 'auto', chuteDia: 0.3, chuteCd: 0.75 },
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
    const atm = atmosphere(h0 + s.z, d.launch.dT);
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
  const rhoDesc = atmosphere(h0 + (Number.isFinite(deployZ) ? deployZ / 2 : 0), d.launch.dT).rho;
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
      cdAtMaxV: dragCoefficient(d, g, Math.max(maxV, 1), atmosphere(h0, d.launch.dT), false, motor).cd,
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
