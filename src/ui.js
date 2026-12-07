{
// ============================================================ state
const E = { ballastFor, massAt, parseEng, makeMotor, simulate, verdict, geometry, massItems, dryMass, barrowman, dragCoefficient, atmosphere,
  noseRadius, motorIspCheck, encodeDesign, decodeDesign, MATERIALS, FINISHES, NOSE_SHAPES, DEFAULT_DESIGN, G0 };
const $ = (s) => document.querySelector(s);
const clone = (o) => JSON.parse(JSON.stringify(o));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LIB = {
  generic_f20_demo: { label: 'Generic F20 · demo curve, not a real motor', text: MOTOR_FILES.generic_f20_demo },
  klima_d9_manufacturer_2014: { label: 'Klima D9 · manufacturer data (2014)', text: MOTOR_FILES.klima_d9_manufacturer_2014 },
  klima_d9_holger_2026: { label: 'Klima D9 · Holger test file (2026)', text: MOTOR_FILES.klima_d9_holger_2026 },
};
let state = { design: clone(E.DEFAULT_DESIGN), motorKey: 'generic_f20_demo', customEng: null };
try {
  const saved = JSON.parse(localStorage.getItem('rocketcraft.v2') || 'null');
  if (saved && saved.design && saved.design.nose) state = { ...state, ...saved, design: withDefaults(saved.design) };
} catch (e) { /* storage unavailable */ }

function withDefaults(d) {
  const D = clone(E.DEFAULT_DESIGN); const o = { ...D, ...d };
  for (const k of Object.keys(D)) if (D[k] && typeof D[k] === 'object' && !Array.isArray(D[k])) o[k] = { ...D[k], ...(d[k] || {}) };
  return o;
}
function motor() {
  if (state.motorKey === 'custom' && state.customEng) {
    try { return E.parseEng(state.customEng); } catch (e) { state.motorKey = 'generic_f20_demo'; }
  }
  return E.parseEng(LIB[state.motorKey].text, LIB[state.motorKey].label);
}
const getP = (o, p) => p.split('.').reduce((a, k) => a[k], o);
const setP = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };

// ============================================================ controls
const mm = { unit: 'mm', k: 1000 }, g_ = { unit: 'g', k: 1000 }, deg = { unit: '°', k: 1 }, m_ = { unit: 'm', k: 1 };
const TABS = {
  Nose: [
    { sel: 'nose.shape', label: 'Shape', opts: E.NOSE_SHAPES },
    { p: 'nose.length', label: 'Length', min: 0.03, max: 0.4, step: 0.001, ...mm },
    { sel: 'nose.material', label: 'Material', opts: matOpts() },
    { p: 'nose.thickness', label: 'Wall thickness', min: 0.0004, max: 0.004, step: 0.0001, ...mm, dec: 1 },
  ],
  Body: [
    { p: 'body.diameter', label: 'Body diameter', min: 0.018, max: 0.1, step: 0.0002, ...mm, dec: 1 },
    { p: 'body.length', label: 'Body tube length', min: 0.1, max: 1.5, step: 0.005, ...mm },
    { sel: 'body.material', label: 'Material', opts: matOpts() },
    { p: 'body.thickness', label: 'Wall thickness', min: 0.0002, max: 0.004, step: 0.0001, ...mm, dec: 1 },
    { sel: 'finish', label: 'Surface finish', opts: Object.fromEntries(Object.entries(E.FINISHES).map(([k, v]) => [k, v.label])) },
  ],
  Fins: [
    { sel: 'fins.count', label: 'Number of fins', opts: { 3: '3 fins', 4: '4 fins' }, num: true },
    { p: 'fins.root', label: 'Root chord', min: 0.02, max: 0.25, step: 0.001, ...mm },
    { p: 'fins.tip', label: 'Tip chord', min: 0.0, max: 0.2, step: 0.001, ...mm },
    { p: 'fins.span', label: 'Span (height)', min: 0.015, max: 0.2, step: 0.001, ...mm },
    { p: 'fins.sweep', label: 'Sweep (root LE to tip LE)', min: 0, max: 0.2, step: 0.001, ...mm },
    { p: 'fins.thickness', label: 'Thickness', min: 0.001, max: 0.006, step: 0.0001, ...mm, dec: 1 },
    { p: 'fins.fromAft', label: 'Distance from tail', min: 0, max: 0.2, step: 0.001, ...mm },
    { sel: 'fins.material', label: 'Material', opts: matOpts() },
  ],
  Mass: [
    { p: 'masses.recovery', label: 'Recovery & payload mass', min: 0, max: 0.3, step: 0.001, ...g_ },
    { p: 'masses.recoveryPos', label: 'Its position from nose tip', min: 0, max: 1.5, step: 0.005, ...mm },
    { p: 'masses.ballast', label: 'Nose ballast (fixes stability)', min: 0, max: 0.1, step: 0.001, ...g_ },
    { chk: 'measured.enabled', label: 'I weighed my rocket (without motor)' },
    { p: 'measured.mass', label: 'Measured mass', min: 0.01, max: 1.5, step: 0.001, ...g_, when: 'measured.enabled' },
    { p: 'measured.cg', label: 'Measured CG from nose tip', min: 0.02, max: 1.5, step: 0.001, ...mm, when: 'measured.enabled' },
    { info: 'massTable' },
  ],
  Motor: [
    { motor: true },
    { p: 'motorOverhang', label: 'Motor overhang behind the tube', min: 0, max: 0.03, step: 0.001, ...mm },
    { info: 'motorInfo' },
  ],
  Recovery: [
    { delay: true },
    { p: 'recovery.chuteDia', label: 'Parachute diameter', min: 0.1, max: 1.5, step: 0.01, ...mm },
    { p: 'recovery.chuteCd', label: 'Parachute Cd (flat round ≈ 0.75)', min: 0.4, max: 1.6, step: 0.05, unit: '', k: 1, dec: 2 },
    { info: 'recInfo' },
  ],
  Flight: [
    { p: 'launch.railLength', label: 'Rail / rod length', min: 0.3, max: 3, step: 0.05, ...m_, dec: 2 },
    { p: 'launch.angleDeg', label: 'Rail tilt (+ downwind, − into the wind)', min: -15, max: 15, step: 0.5, ...deg, dec: 1 },
    { p: 'launch.siteAlt', label: 'Launch site altitude', min: 0, max: 2500, step: 10, ...m_ },
    { p: 'launch.dT', label: 'Temperature vs standard day', min: -25, max: 25, step: 1, unit: '°C', k: 1 },
    { p: 'launch.wind', label: 'Wind speed', min: 0, max: 12, step: 0.5, unit: 'm/s', k: 1, dec: 1 },
    { chk: 'cdOn', label: 'Override drag coefficient (measured Cd)' },
    { p: 'cdOverride', label: 'Cd', min: 0.2, max: 1.2, step: 0.01, unit: '', k: 1, dec: 2, when: 'cdOn' },
  ],
};
function matOpts() { return Object.fromEntries(Object.entries(E.MATERIALS).map(([k, v]) => [k, `${v.label} · ${v.rho} kg/m³`])); }
let tab = 'Nose';

function fmt(v, c) { const x = v * c.k; const dec = c.dec ?? (Math.abs(x) < 10 && c.unit === 'mm' ? 1 : 0); return `${x.toFixed(dec)} ${c.unit}`.trim(); }
function cond(c) {
  if (!c.when) return true;
  if (c.when === 'cdOn') return state.design.cdOverride != null;
  return !!getP(state.design, c.when);
}

function renderTabs() {
  $('#ctabs').innerHTML = Object.keys(TABS).map((t) => `<button role="tab" aria-selected="${t === tab}" data-t="${t}">${t}</button>`).join('');
}
function renderControls() {
  const d = state.design;
  $('#ctlBody').innerHTML = TABS[tab].filter(cond).map((c, i) => {
    const id = `c_${tab}_${i}`;
    if (c.sel) {
      const v = String(getP(d, c.sel));
      return `<div class="field"><label class="top2" for="${id}"><span>${c.label}</span></label><select id="${id}" data-sel="${c.sel}" data-num="${c.num ? 1 : ''}">${Object.entries(c.opts).map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
    }
    if (c.chk) {
      const on = c.chk === 'cdOn' ? d.cdOverride != null : !!getP(d, c.chk);
      return `<label class="chk"><input type="checkbox" data-chk="${c.chk}" ${on ? 'checked' : ''}>${c.label}</label>`;
    }
    if (c.motor) {
      const opts = Object.entries(LIB).map(([k, m]) => `<option value="${k}" ${k === state.motorKey ? 'selected' : ''}>${esc(m.label)}</option>`).join('') +
        (state.customEng ? `<option value="custom" ${state.motorKey === 'custom' ? 'selected' : ''}>Your file: ${esc(motor().label)}</option>` : '');
      return `<div class="field"><label class="top2" for="${id}"><span>Motor</span></label><select id="${id}" data-motor="1">${opts}</select></div>
        <div class="field"><label class="top2" for="engFile"><span>Load any motor (.eng from thrustcurve.org)</span></label><input type="file" id="engFile" accept=".eng,.txt"></div>`;
    }
    if (c.delay) {
      const v = String(d.recovery.delay); const ds = [...new Set([...(M ? M.delayList : []), ...(v !== 'auto' ? [parseFloat(v)] : [])])].sort((a, b) => a - b);
      return `<div class="field"><label class="top2" for="${id}"><span>Ejection delay</span></label><select id="${id}" data-delay="1"><option value="auto" ${v === 'auto' ? 'selected' : ''}>Auto: closest to apogee</option>${ds.map((x) => `<option value="${x}" ${String(x) === v ? 'selected' : ''}>${x} s${x === 0 ? ' (ejects at burnout)' : ''}${M && !M.delayList.includes(x) ? ' (custom)' : ''}</option>`).join('')}</select></div>`;
    }
    if (c.info === 'recInfo') return `<div id="recInfo"></div>`;
    if (c.info === 'massTable') return `<div id="massTable"></div>`;
    if (c.info === 'motorInfo') return `<div id="motorInfo"></div>`;
    const v = c.p === 'cdOverride' ? (d.cdOverride ?? 0.5) : getP(d, c.p);
    return `<div class="field"><label class="top2" for="${id}"><span>${c.label}</span><b data-out="${c.p}">${fmt(v, c)}</b></label><input id="${id}" type="range" min="${c.min}" max="${c.max}" step="${c.step}" value="${v}" data-p="${c.p}"></div>`;
  }).join('');
  fillInfo();
}
function findCtl(p) { for (const t of Object.values(TABS)) for (const c of t) if (c.p === p) return c; return null; }

$('#ctabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.t; renderTabs(); renderControls(); });
$('#ctlBody').addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.p) {
    setP(state.design, t.dataset.p, parseFloat(t.value));
    const o = document.querySelector(`[data-out="${t.dataset.p}"]`); if (o) o.textContent = fmt(parseFloat(t.value), findCtl(t.dataset.p));
    schedule();
  }
});
$('#ctlBody').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.sel) { setP(state.design, t.dataset.sel, t.dataset.num ? parseInt(t.value, 10) : t.value); schedule(); }
  else if (t.dataset.chk) {
    if (t.dataset.chk === 'cdOn') state.design.cdOverride = t.checked ? 0.5 : null;
    else setP(state.design, t.dataset.chk, t.checked);
    renderControls(); schedule();
  } else if (t.dataset.delay) { state.design.recovery.delay = t.value === 'auto' ? 'auto' : parseFloat(t.value); schedule();
  } else if (t.dataset.motor) { state.motorKey = t.value; schedule(); renderControls(); }
  else if (t.id === 'engFile' && t.files[0]) {
    const r = new FileReader();
    r.onload = () => {
      try { E.parseEng(String(r.result)); state.customEng = String(r.result); state.motorKey = 'custom'; renderControls(); schedule(); }
      catch (err) { const mi = $('#motorInfo'); if (mi) mi.innerHTML = `<p class="note bad">${esc(err.message)}</p>`; }
    };
    r.readAsText(t.files[0]);
  }
});
$('#resetBtn').addEventListener('click', () => { state.design = clone(E.DEFAULT_DESIGN); state.motorKey = 'generic_f20_demo'; renderControls(); schedule(); });

// ============================================================ simulation loop
let res = null, M = null, pending = false;
function schedule() { if (pending) return; pending = true; requestAnimationFrame(run); }
function run() {
  pending = false;
  M = motor();
  res = E.simulate(state.design, M, { dt: 0.004 });
  try { localStorage.setItem('rocketcraft.v2', JSON.stringify(state)); } catch (e) { /* ignore */ }
  renderBadge(); renderCards(); fillInfo(); drawCharts(); renderPhysics(); buildMesh(); drawView(); scheduleSim();
}

function renderBadge() {
  const v = E.verdict(res), m = res.metrics, g = res.geometry;
  const st = $('#stamp'); st.dataset.l = v.level;
  st.querySelector('b').textContent = v.level === 'ok' ? 'Cleared for launch' : v.level === 'warn' ? 'Cleared, check this' : 'Not cleared';
  st.querySelector('span').textContent = v.text;
  $('#dname').textContent = state.design.name;
  $('#lenChip').textContent = `${(g.L * 1000).toFixed(0)} mm long · Ø ${(state.design.body.diameter * 1000).toFixed(1)} mm · ${state.design.fins.count} fins · ${M.label}`;
  $('#bigApo').textContent = Number.isFinite(m.apogee) ? `${m.apogee.toFixed(0)} m` : '–';
  $('#bigSub').textContent = Number.isFinite(m.apogee) ? `predicted apogee · ${m.stability0.toFixed(2)} cal stable` : 'does not lift off';
  const rc = res.recovery;
  $('#fcMeta').textContent = `${state.design.name} · ${M.label} · ${rc.delayUsed % 1 ? rc.delayUsed.toFixed(1) : rc.delayUsed} s delay · ${state.design.launch.railLength.toFixed(2)} m rail at ${state.design.launch.angleDeg}°`;
}

function renderCards() {
  const m = res.metrics;
  const sCls = m.stability0 < 1 ? 'bad' : m.stability0 > 3 ? 'warn' : 'ok';
  const rCls = !m.liftedOff ? 'bad' : m.railExitV < 15 ? 'warn' : 'ok';
  const n = (x, d = 0) => (Number.isFinite(x) ? x.toFixed(d) : '–');
  const rc = res.recovery;
  const ball = m.stability0 < 1 ? E.ballastFor(state.design, M, 1.5) : 0;
  const wCls = m.windAoA > 15 ? 'warn' : '';
  const dCls = !rc.deployOk ? 'bad' : rc.deployV > 25 ? 'warn' : '';
  const lCls = rc.descentRate > 7 ? 'warn' : rc.descentRate < 3 ? 'warn' : 'ok';
  const cards = [
    { c: sCls, t: 'Stability margin', v: `${n(m.stability0, 2)} cal`, s: ball > 0 ? (Number.isFinite(ball) ? `add ${n(ball * 1000)} g nose ballast for 1.5 cal` : 'move the fins aft or enlarge them') : `min in flight ${n(m.stabilityMin, 2)} · aim 1–2` },
    { t: 'Apogee', v: `${n(m.apogee)} m`, s: `at ${n(m.tApogee, 1)} s · ${n(m.downrange)} m downrange` },
    { t: 'Max speed', v: `${n(m.maxV)} m/s`, s: `Mach ${n(m.maxMach, 2)} · ${n(m.maxG, 0)} g peak` },
    { c: rCls || wCls, t: 'Rail exit speed', v: `${n(m.railExitV, 1)} m/s`, s: `${n(m.windAoA, 0)}° angle of attack in ${n(state.design.launch.wind, 1)} m/s wind` },
    { t: 'Liftoff mass', v: `${n(m.liftoffMass * 1000)} g`, s: `thrust/weight ${n(m.twr, 1)} : 1` },
    { c: dCls, t: 'Ejection', v: `${n(rc.delayUsed, rc.delayUsed % 1 ? 1 : 0)} s delay`, s: rc.deployOk ? `opens at ${n(rc.deployV, 0)} m/s, ${n(rc.deployAlt)} m · ideal ${n(m.idealDelay, 1)} s` : 'lands before ejection' },
    { c: lCls, t: 'Descent rate', v: `${n(rc.descentRate, 1)} m/s`, s: `Ø ${n(state.design.recovery.chuteDia * 1000)} mm chute · aim 4–6 m/s` },
    { t: 'Landing', v: `${n(rc.landing)} m`, s: `from the pad · ${n(rc.drift)} m wind drift in ${n(rc.descentTime)} s` },
  ];
  $('#cards').innerHTML = cards.map((k) => `<div class="${k.c || ''}"><small>${k.t}</small><div class="num">${k.v}</div><div class="sub">${k.s}</div></div>`).join('');
}

function fillInfo() {
  if (!res) return;
  const mt = $('#massTable');
  if (mt) {
    const dry = res.dry;
    const items = dry.measured ? [{ name: 'Weighed rocket', m: dry.m, x: dry.x }] : E.massItems(state.design);
    mt.innerHTML = `<p class="grp">Mass breakdown (rocket without motor)</p><table class="v"><tbody>${items.map((i) => `<tr><td>${esc(i.name)}</td><td class="n">${(i.m * 1000).toFixed(1)} g</td><td class="n">@ ${(i.x * 1000).toFixed(0)} mm</td></tr>`).join('')}
      <tr><td><b>Total</b></td><td class="n"><b>${(dry.m * 1000).toFixed(1)} g</b></td><td class="n">CG ${(dry.x * 1000).toFixed(0)} mm</td></tr></tbody></table>`;
  }
  const ri = $('#recInfo');
  if (ri) { const rc = res.recovery; ri.innerHTML = `<p class="note">Recommended chute for 5 m/s: Ø ${(Math.sqrt((8 * E.massAt(state.design, M, M.burnTime).m * E.G0) / (Math.PI * 1.2 * state.design.recovery.chuteCd * 25)) * 1000).toFixed(0)} mm (Cd ${state.design.recovery.chuteCd}).</p><p class="note">Ideal delay ${res.metrics.idealDelay.toFixed(1)} s after burnout; the chute opens at ${rc.deployOk ? rc.deployV.toFixed(1) + ' m/s' : '–'}.</p>`; }
  const mi = $('#motorInfo');
  if (mi && M) {
    const chk = E.motorIspCheck(M);
    mi.innerHTML = `<table class="v"><tbody>
      <tr><td>Total impulse</td><td class="n">${M.impulse.toFixed(1)} N·s</td></tr>
      <tr><td>Average / peak thrust</td><td class="n">${M.avgThrust.toFixed(1)} / ${M.maxThrust.toFixed(1)} N</td></tr>
      <tr><td>Burn time</td><td class="n">${M.burnTime.toFixed(2)} s</td></tr>
      <tr><td>Size</td><td class="n">${(M.diameter * 1000).toFixed(0)} × ${(M.length * 1000).toFixed(0)} mm</td></tr>
      <tr><td>Propellant / total mass</td><td class="n">${(M.mProp * 1000).toFixed(1)} / ${(M.mTotal * 1000).toFixed(1)} g</td></tr>
      <tr><td>Delays</td><td class="n">${M.delayList.join(', ') || '–'} s</td></tr></tbody></table>
      <p class="note ${chk.ok ? '' : 'bad'}">${chk.ok ? '✓' : '⚠'} ${esc(chk.msg)}</p>`;
  }
}

// ============================================================ charts (SVG)
function niceTicks(lo, hi, n = 4) {
  const span = hi - lo || 1; const raw = span / n; const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const st = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => span / k <= n) || 10 * p;
  const t = []; for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) t.push(+v.toFixed(10)); return t;
}
function chart(el, cfg) {
  const draw = () => {
    const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
    const small = W < 360; const pad = { l: 40, r: cfg.y2 ? 40 : 12, t: 10, b: 24 };
    const xs = cfg.x; const xMax = xs[xs.length - 1] || 1; const xMin = cfg.xMin ?? 0;
    const X = (v) => pad.l + ((v - xMin) / (xMax - xMin)) * (W - pad.l - pad.r);
    const yr = cfg.yRange || [Math.min(0, ...cfg.y[0].d), Math.max(...cfg.y[0].d) * 1.08 || 1];
    const Y = (v) => H - pad.b - ((v - yr[0]) / (yr[1] - yr[0])) * (H - pad.t - pad.b);
    let y2r, Y2;
    if (cfg.y2) { y2r = cfg.y2Range || [0, Math.max(...cfg.y2.d) * 1.08 || 1]; Y2 = (v) => H - pad.b - ((v - y2r[0]) / (y2r[1] - y2r[0])) * (H - pad.t - pad.b); }
    const line = (d, f) => d.map((v, i) => `${i ? 'L' : 'M'}${X(xs[i]).toFixed(1)},${f(v).toFixed(1)}`).join('');
    let s = '';
    for (const b of cfg.bands || []) s += `<rect x="${pad.l}" width="${W - pad.l - pad.r}" y="${Y(Math.min(b[1], yr[1]))}" height="${Math.max(0, Y(Math.max(b[0], yr[0])) - Y(Math.min(b[1], yr[1])))}" fill="${b[2]}" opacity=".12"/>`;
    for (const t of niceTicks(yr[0], yr[1])) s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)"/><text x="${pad.l - 6}" y="${Y(t) + 4}" text-anchor="end" font-size="11" fill="var(--mute)">${t}</text>`;
    if (cfg.y2) for (const t of niceTicks(y2r[0], y2r[1])) s += `<text x="${W - pad.r + 6}" y="${Y2(t) + 4}" font-size="11" fill="var(--mute)">${t}</text>`;
    for (const t of niceTicks(xMin, xMax, small ? 3 : 5)) s += `<text x="${X(t)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="var(--mute)">${t}</text>`;
    for (const v of cfg.vlines || []) if (Number.isFinite(v[0]) && v[0] <= xMax) s += `<line x1="${X(v[0])}" x2="${X(v[0])}" y1="${pad.t}" y2="${H - pad.b}" stroke="var(--mute)" stroke-dasharray="3 3"/><text x="${X(v[0]) + (v[2] ? -4 : 4)}" y="${v[2] ? H - pad.b - 6 : pad.t + 11}" text-anchor="${v[2] ? 'end' : 'start'}" font-size="11" fill="var(--mute)">${v[1]}</text>`;
    for (const h of cfg.hlines || []) s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${Y(h[0])}" y2="${Y(h[0])}" stroke="${h[2]}" stroke-dasharray="4 3"/><text x="${W - pad.r - 4}" y="${Y(h[0]) - 4}" text-anchor="end" font-size="11" fill="${h[2]}">${h[1]}</text>`;
    if (cfg.y2) s += `<path d="${line(cfg.y2.d, Y2)}" fill="none" stroke="${cfg.y2.c}" stroke-width="1.6"/>`;
    for (const se of cfg.y) s += `<path d="${line(se.d, Y)}" fill="none" stroke="${se.c}" stroke-width="2.2"/>`;
    for (const p of cfg.points || []) s += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="4" fill="${p[2]}"/><text x="${X(p[0])}" y="${Y(p[1]) - 8}" text-anchor="middle" font-size="11" fill="var(--ink)">${p[3]}</text>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(cfg.label)}">${s}</svg>`;
  };
  el._draw = draw;
  if (!el._ro) { el._ro = new ResizeObserver(() => el._draw()); el._ro.observe(el); }
  draw();
}
function drawCharts() {
  const s = res.series, m = res.metrics;
  chart($('#figFlight'), { label: 'Altitude and speed versus time', x: s.t, y: [{ d: s.z, c: '#2f8a5f' }], y2: { d: s.v, c: 'var(--mute)' },
    vlines: [[M.burnTime, 'burnout'], [res.recovery.tDeploy, 'eject', 1]], points: Number.isFinite(m.apogee) ? [[m.tApogee, m.apogee, '#2f8a5f', `${m.apogee.toFixed(0)} m`]] : [] });
  const tt = [...M.time], tf = [...M.thrust];
  chart($('#figThrust'), { label: 'Thrust curve', x: tt, y: [{ d: tf, c: '#ff6a13' }], hlines: [[M.avgThrust, `avg ${M.avgThrust.toFixed(1)} N`, 'var(--mute)']] });
  $('#thrustLeg').textContent = `${M.label} · ${M.impulse.toFixed(1)} N·s`;
  const top = Math.max(3.5, Math.max(...s.sm.slice(0, 2000)) * 1.1);
  const nA = Math.max(2, s.t.findIndex((x) => x > m.tApogee) === -1 ? s.t.length : s.t.findIndex((x) => x > m.tApogee));
  const smA = s.sm.slice(0, nA);
  chart($('#figStab'), { label: 'Static margin versus time', x: s.t.slice(0, nA), y: [{ d: smA, c: 'var(--ink)' }], yRange: [Math.min(0, ...smA), top],
    bands: [[-10, 1, '#e4002b'], [1, 2, '#0f8a4b'], [3, 99, '#c27a00']], vlines: [[m.railExitT, 'off rail'], [M.burnTime, 'burnout']] });
}

// ============================================================ 3D view (own renderer, no libraries)
const cv = $('#view'); const ctx = cv.getContext('2d');
let faces = [], cam = { yaw: -0.55, pitch: 0.32, roll: 0 }, Lrock = 0.5;
function buildMesh() {
  const d = state.design, g = res.geometry, f = d.fins; const R = g.R; Lrock = g.L;
  const W = (a) => g.L / 2 - a; // axial position -> world x (nose to the right)
  faces = [];
  const prof = []; const nN = 28;
  for (let i = 0; i <= nN; i++) { const a = (i / nN) * g.Ln; prof.push([a, E.noseRadius(d.nose.shape, g.Ln, R, a)]); }
  prof.push([g.L, R]);
  const seg = 40;
  const ring = (a, r) => Array.from({ length: seg }, (_, j) => { const t = (j / seg) * Math.PI * 2; return [W(a), r * Math.cos(t), r * Math.sin(t)]; });
  const rings = prof.map(([a, r]) => ring(a, r));
  for (let i = 0; i < prof.length - 1; i++) {
    const col = prof[i][0] < g.Ln - 1e-9 ? [255, 106, 19] : [214, 182, 136];
    for (let j = 0; j < seg; j++) {
      const j2 = (j + 1) % seg; const p = [rings[i][j], rings[i + 1][j], rings[i + 1][j2], rings[i][j2]];
      const tm = ((j + 0.5) / seg) * Math.PI * 2; const dr = prof[i + 1][1] - prof[i][1], da = prof[i + 1][0] - prof[i][0];
      const nlen = Math.hypot(dr, da) || 1; // outward normal of the profile, rotated around the axis
      faces.push({ p, n: [dr / nlen, (da / nlen) * Math.cos(tm), (da / nlen) * Math.sin(tm)], c: col });
    }
  }
  faces.push({ p: ring(g.L, R).reverse(), n: [-1, 0, 0], c: [60, 64, 76] });
  // motor nozzle
  const rm = M.diameter / 2, oh = d.motorOverhang;
  if (oh > 0) {
    const r0 = ring(g.L, rm), r1 = ring(g.L + oh, rm);
    for (let j = 0; j < seg; j++) { const j2 = (j + 1) % seg; const tm = ((j + 0.5) / seg) * Math.PI * 2; faces.push({ p: [r0[j], r1[j], r1[j2], r0[j2]], n: [0, Math.cos(tm), Math.sin(tm)], c: [70, 74, 86] }); }
  }
  faces.push({ p: ring(g.L + oh + 0.0005, rm * 0.55).reverse(), n: [-1, 0, 0], c: [25, 27, 34] });
  // fins
  const fc = [246, 242, 232];
  for (let k = 0; k < f.count; k++) {
    const ph = (2 * Math.PI * k) / f.count + Math.PI / 2;
    const er = [0, Math.cos(ph), Math.sin(ph)], et = [0, -Math.sin(ph), Math.cos(ph)];
    const ht = Math.max(f.thickness, g.L * 0.004) / 2;
    const P = (a, r, s) => [W(a), er[1] * r + et[1] * s, er[2] * r + et[2] * s];
    const pl = [[g.xFinLE, R], [g.xFinLE + f.root, R], [g.xFinLE + f.sweep + f.tip, R + f.span], [g.xFinLE + f.sweep, R + f.span]];
    const A = pl.map(([a, r]) => P(a, r, ht)), B = pl.map(([a, r]) => P(a, r, -ht));
    faces.push({ p: A, n: et, c: fc }); faces.push({ p: [...B].reverse(), n: et.map((v) => -v), c: fc });
    for (let i = 0; i < 4; i++) {
      const i2 = (i + 1) % 4; const e = [A[i2][0] - A[i][0], 0, 0];
      // edge normal: in-plane perpendicular of the planform edge
      const da = pl[i2][0] - pl[i][0], dr = pl[i2][1] - pl[i][1]; const l = Math.hypot(da, dr) || 1;
      const nAx = dr / l, nRad = -da / l; void e;
      faces.push({ p: [A[i], A[i2], B[i2], B[i]], n: [-nAx, er[1] * nRad, er[2] * nRad], c: [200, 194, 182] });
    }
  }
}
function rot(v, roll = true) {
  // roll around the rocket axis (x), then yaw around y, then pitch around x of the screen
  const cr = roll ? Math.cos(cam.roll) : 1, sr = roll ? Math.sin(cam.roll) : 0;
  let [x, y, z] = [v[0], v[1] * cr - v[2] * sr, v[1] * sr + v[2] * cr];
  const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
  [x, z] = [x * cy + z * sy, -x * sy + z * cy];
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  [y, z] = [y * cp - z * sp, y * sp + z * cp];
  return [x, y, z];
}
function drawView() {
  if (!res) return;
  const dpr = window.devicePixelRatio || 1; const Wc = cv.clientWidth, Hc = cv.clientHeight;
  if (cv.width !== Math.round(Wc * dpr) || cv.height !== Math.round(Hc * dpr)) { cv.width = Math.round(Wc * dpr); cv.height = Math.round(Hc * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, Wc, Hc);
  const span = res.geometry.R + state.design.fins.span;
  const sc = Math.min((Wc * 0.72) / Lrock, (Hc * 0.27) / span);
  const cx = Wc / 2, cyy = Hc * 0.55, D = Lrock * 3;
  const proj = (p) => { const k = D / (D - p[2]); return [cx + p[0] * sc * k, cyy - p[1] * sc * k, p[2]]; };
  // cutting mat: millimetre grid on a plane under the rocket, numbered from the nose tip
  const yM = -span * 1.45, half = Lrock / 2, zExt = Math.max(span * 1.8, Lrock * 0.16);
  const step = Lrock > 1.2 ? 0.02 : 0.01, x0 = -half - 0.06, x1 = half + 0.06;
  const P = (x, z) => proj(rot([x, yM, z], false));
  const seg2 = (a, b) => { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };
  ctx.lineWidth = 1;
  for (let k = Math.ceil(x0 / step); k * step <= x1; k++) {
    const a = half - k * step; // axial distance from the nose tip of this line
    const major = Math.abs(Math.round(a / (step * 10)) * step * 10 - a) < step / 2;
    ctx.strokeStyle = major ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.09)';
    seg2(P(k * step, -zExt), P(k * step, zExt));
  }
  for (let z = -Math.floor(zExt / step) * step; z <= zExt + 1e-9; z += step) {
    const major = Math.abs(Math.round(z / (step * 10)) * step * 10 - z) < step / 2;
    ctx.strokeStyle = major ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.09)';
    seg2(P(x0, z), P(x1, z));
  }
  ctx.fillStyle = 'rgba(244,239,226,.75)'; ctx.font = '500 11px "IBM Plex Sans",sans-serif'; ctx.textAlign = 'center';
  const lab10 = Lrock > 1.2 ? 0.2 : 0.1;
  for (let a = 0; a <= Lrock + 1e-9; a += lab10) { const q = P(half - a, zExt + step * 1.6); ctx.fillText(`${Math.round(a * 1000)}`, q[0], q[1] + 4); }
  // soft shadow of the rocket on the mat
  const sh = [P(half, -res.geometry.R * 1.3), P(-half, -span * 1.2), P(-half, span * 1.2), P(half, res.geometry.R * 1.3)];
  ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); sh.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); ctx.fill();
  const light = [-0.35, 0.65, 0.68];
  const list = [];
  for (const f of faces) {
    const n = rot(f.n); if (n[2] <= 0.0) continue;
    const pts = f.p.map((v) => proj(rot(v)));
    const z = pts.reduce((s, p) => s + p[2], 0) / pts.length;
    const sh = 0.38 + 0.62 * Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2]);
    list.push({ pts, z, col: `rgb(${(f.c[0] * sh) | 0},${(f.c[1] * sh) | 0},${(f.c[2] * sh) | 0})` });
  }
  list.sort((a, b) => a.z - b.z);
  for (const f of list) { ctx.beginPath(); f.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fillStyle = f.col; ctx.fill(); ctx.strokeStyle = f.col; ctx.lineWidth = 0.6; ctx.stroke(); }
  // CG and CP on the axis
  const m = res.metrics; const W = (a) => Lrock / 2 - a;
  const pg = proj(rot([W(m.cg0), 0, 0])), pc = proj(rot([W(m.xcp), 0, 0]));
  const cgc = '#f4efe2', cpc = '#ff3b2f';
  const yTop = Math.max(Math.min(pg[1], pc[1]) - span * sc * 1.05 - 18, 96);
  ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]);
  for (const [p, c] of [[pg, cgc], [pc, cpc]]) { ctx.strokeStyle = c; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0], yTop); ctx.stroke(); }
  ctx.setLineDash([]);
  ctx.strokeStyle = '#f4efe2'; ctx.beginPath(); ctx.moveTo(pg[0], yTop); ctx.lineTo(pc[0], yTop); ctx.stroke();
  ctx.font = '600 16px "Barlow Condensed",sans-serif'; ctx.fillStyle = '#f4efe2'; ctx.textAlign = 'center';
  ctx.fillText(`${m.stability0.toFixed(2)} cal`, (pg[0] + pc[0]) / 2, yTop - 24);
  // CG symbol: quartered disc; CP: red disc with ring
  ctx.beginPath(); ctx.arc(pg[0], pg[1], 8, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#1d1a15'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#1d1a15'; for (const a0 of [0, Math.PI]) { ctx.beginPath(); ctx.moveTo(pg[0], pg[1]); ctx.arc(pg[0], pg[1], 8, a0, a0 + Math.PI / 2); ctx.fill(); }
  ctx.beginPath(); ctx.arc(pc[0], pc[1], 7, 0, Math.PI * 2); ctx.fillStyle = cpc; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  ctx.font = '600 13px "IBM Plex Sans",sans-serif'; const gl = pg[0] < pc[0];
  ctx.textAlign = gl ? 'right' : 'left'; ctx.fillStyle = cgc; ctx.fillText('CG', pg[0] + (gl ? -5 : 5), yTop + 4);
  ctx.textAlign = gl ? 'left' : 'right'; ctx.fillStyle = cpc; ctx.fillText('CP', pc[0] + (gl ? 5 : -5), yTop + 4);
}
const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let drag = null, lastT = 0;
cv.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY, cam.yaw, cam.pitch]; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; });
cv.addEventListener('pointermove', (e) => { if (!drag) return; cam.yaw = drag[2] + (e.clientX - drag[0]) * 0.008; cam.pitch = Math.max(-1.2, Math.min(1.2, drag[3] + (e.clientY - drag[1]) * 0.008)); drawView(); });
cv.addEventListener('pointerup', () => { drag = null; cv.style.cursor = 'grab'; });
function spin(t) { if (!reduce && !drag && document.visibilityState === 'visible' && !$('#designer').hidden) { cam.roll += Math.min(t - lastT, 50) * 0.0004; drawView(); } lastT = t; requestAnimationFrame(spin); }
new ResizeObserver(() => drawView()).observe(cv);

// ============================================================ physics view
function renderPhysics() {
  const d = state.design, g = res.geometry, b = res.cp, m = res.metrics, f = d.fins;
  const atm = E.siteAtmosphere(d.launch, 0);
  const dr = E.dragCoefficient(d, g, Math.max(m.maxV, 1), E.atmosphere(d.launch.siteAlt, d.launch.dT), false, M);
  const mmv = (x) => `${(x * 1000).toFixed(1)} mm`;
  const L = (pairs) => `<div class="live">${pairs.map(([k, v]) => `<span>${k} = <b>${v}</b></span>`).join('')}</div>`;
  const cards = [
    ['Nose cone (slender-body theory)', 'The nose produces a normal-force slope of 2 per radian. Its centre of pressure depends only on its volume.',
      ['C<sub>Nα,n</sub> = 2', 'X<sub>n</sub> = L<sub>n</sub> − V<sub>n</sub> / A<sub>ref</sub>'],
      [['L<sub>n</sub>', mmv(g.Ln)], ['V<sub>n</sub>', `${(g.nose.V * 1e6).toFixed(1)} cm³`], ['X<sub>n</sub>', `${mmv(b.xNose)} (${(b.xNose / g.Ln).toFixed(3)} L<sub>n</sub>)`]]],
    ['Fins (Barrowman, 1967)', 'Fin normal-force slope with fin–body interference, valid for three or four fins.',
      ['C<sub>Nα,f</sub> = K · 4N (s/d)² / [1 + √(1 + (2 l<sub>f</sub> / (C<sub>r</sub> + C<sub>t</sub>))²)]', 'K = 1 + R / (s + R)',
       'X<sub>f</sub> = X<sub>b</sub> + X<sub>s</sub>(C<sub>r</sub> + 2C<sub>t</sub>) / 3(C<sub>r</sub> + C<sub>t</sub>) + ⅙ [C<sub>r</sub> + C<sub>t</sub> − C<sub>r</sub>C<sub>t</sub> / (C<sub>r</sub> + C<sub>t</sub>)]'],
      [['N', f.count], ['s', mmv(f.span)], ['l<sub>f</sub>', mmv(b.lf)], ['K', b.K.toFixed(3)], ['C<sub>Nα,f</sub>', b.cnFins.toFixed(2)], ['X<sub>f</sub>', mmv(b.xFins)]]],
    ['Centre of pressure and stability', 'The CP is the lift-weighted mean of the components. The rocket is stable when the CP sits behind the CG by one to two body diameters (calibres).',
      ['X<sub>cp</sub> = Σ C<sub>Nα,i</sub> X<sub>i</sub> / Σ C<sub>Nα,i</sub>', 'SM = (X<sub>cp</sub> − X<sub>cg</sub>) / d'],
      [['X<sub>cp</sub>', mmv(b.xcp)], ['X<sub>cg</sub> liftoff', mmv(m.cg0)], ['X<sub>cg</sub> burnout', mmv(m.cgBurnout)], ['SM', `${m.stability0.toFixed(2)} cal`]]],
    ['Mass and centre of gravity', 'Each component is a thin shell or plate of the chosen material. The propellant burns in proportion to the impulse already delivered, so the CG moves forward during the burn.',
      ['m = Σ m<sub>i</sub>, X<sub>cg</sub> = Σ m<sub>i</sub> x<sub>i</sub> / m', 'm<sub>p</sub>(t) = m<sub>p0</sub> [1 − I(t) / I<sub>tot</sub>]'],
      [['dry mass', `${(res.dry.m * 1000).toFixed(1)} g${res.dry.measured ? ' (weighed)' : ''}`], ['motor', `${(M.mTotal * 1000).toFixed(1)} g`], ['liftoff', `${(m.liftoffMass * 1000).toFixed(1)} g`]]],
    ['Drag build-up (subsonic)', 'Skin friction (turbulent flat plate, limited by surface roughness), base drag, fin edges and nose pressure drag, all referenced to the body cross-section.',
      ['C<sub>D</sub> = C<sub>D,f</sub> + C<sub>D,base</sub> + C<sub>D,fins</sub> + C<sub>D,nose</sub>', 'C<sub>f</sub> = max[(1.50 ln Re − 5.6)<sup>−2</sup>, 0.032 (k/L)<sup>0.2</sup>] (1 − 0.1M²)',
       'C<sub>D,f</sub> = C<sub>f</sub> [(1 + 1/2f<sub>B</sub>) S<sub>wet,b</sub> + (1 + 2t/c̄) S<sub>wet,f</sub>] / A<sub>ref</sub>', 'C<sub>D,base</sub> = 0.12 + 0.13 M²'],
      d.cdOverride != null ? [['C<sub>D</sub> (override)', d.cdOverride.toFixed(2)]] :
      [['at v<sub>max</sub>: Re', dr.Re.toExponential(2)], ['C<sub>f</sub>', dr.cf.toFixed(4)], ['C<sub>D,f</sub>', dr.parts.friction.toFixed(3)], ['C<sub>D,base</sub>', dr.parts.base.toFixed(3)], ['C<sub>D</sub>', dr.cd.toFixed(3)]]],
    ['Equations of motion', 'Point mass in two dimensions, used for the flight card. On the rail the rocket can only move along it; after leaving the rail it flies aligned with its velocity. The Launch sim adds pitch and wind (card below). Integrated with fourth-order Runge–Kutta, Δt = 4 ms.',
      ['m d<b>v</b>/dt = (T − D) ê<sub>v</sub> − m g ẑ', 'D = ½ ρ v² C<sub>D</sub> A<sub>ref</sub>'],
      [['rail exit', `${m.railExitV.toFixed(1)} m/s`], ['v<sub>max</sub>', `${m.maxV.toFixed(1)} m/s`], ['apogee', `${m.apogee.toFixed(0)} m`]]],
    ['Atmosphere (ISA troposphere)', 'Standard atmosphere from the launch site altitude, scaled to the day’s pressure and temperature, with humidity. Viscosity from Sutherland’s law.',
      ['T = 288.15 − 0.0065 h + ΔT', 'p = 101 325 (T<sub>ISA</sub> / 288.15)<sup>5.256</sup>, ρ = p / R T, a = √(γ R T)'],
      [['ρ at pad', `${atm.rho.toFixed(3)} kg/m³`], ['a', `${atm.a.toFixed(1)} m/s`], ['T', `${(atm.T - 273.15).toFixed(1)} °C`]]],
    ['Recovery and wind drift', 'Under the parachute the rocket falls at the speed where drag equals weight. The wind carries it sideways for the whole descent.',
      ['v<sub>d</sub> = √(2 m g / ρ C<sub>D,p</sub> A<sub>p</sub>)', 'x<sub>drift</sub> = v<sub>wind</sub> · h<sub>deploy</sub> / v<sub>d</sub>', 'α<sub>rail</sub> = atan(v<sub>wind</sub> / v<sub>rail</sub>)'],
      [['v<sub>d</sub>', `${res.recovery.descentRate.toFixed(2)} m/s`], ['h<sub>deploy</sub>', `${res.recovery.deployAlt.toFixed(0)} m`], ['drift', `${res.recovery.drift.toFixed(0)} m`], ['α<sub>rail</sub>', `${m.windAoA.toFixed(1)}°`]]],
    ['Motor and ejection delay', 'Total impulse and specific impulse from the thrust curve. The best delay deploys the parachute at apogee.',
      ['I<sub>tot</sub> = ∫ T dt, I<sub>sp</sub> = I<sub>tot</sub> / (m<sub>p</sub> g<sub>0</sub>)', 't<sub>delay</sub> = t<sub>apogee</sub> − t<sub>burnout</sub>'],
      [['I<sub>tot</sub>', `${M.impulse.toFixed(1)} N·s`], ['I<sub>sp</sub>', `${M.isp.toFixed(0)} s`], ['ideal delay', `${m.idealDelay.toFixed(1)} s`], ['use', m.delay != null ? `${m.delay} s` : '–']]],
    ['Launch sim: pitch dynamics (3-DOF)', 'In the launch sim the rocket can rotate. Nose and fins each get a normal force from the local airflow, which includes the wind and the rocket’s own rotation; that is what makes a stable rocket turn into the wind and damps its oscillation. The exhaust adds jet damping.',
      ['I θ̈ = Σ −l<sub>i</sub> · ½ ρ A<sub>ref</sub> C<sub>Nα,i</sub> |u<sub>i</sub>| u<sub>n,i</sub> − ṁ l<sub>noz</sub>² θ̇', 'u<sub>n,i</sub> = (v − w)·n̂ − l<sub>i</sub> θ̇', 'linearised: I θ̈ + C<sub>2</sub> θ̇ + C<sub>1</sub> α = 0, ω<sub>n</sub> = √(C<sub>1</sub>/I), ζ = C<sub>2</sub> / 2√(C<sub>1</sub> I)'],
      fr ? [['I', `${(fr.metrics.I * 1e4).toFixed(1)} kg·cm²`], ['f<sub>n</sub> at max q', `${fr.metrics.fn.toFixed(1)} Hz`], ['ζ', fr.metrics.zeta.toFixed(2)], ['weathercocking', `${Math.abs(fr.metrics.weathercock).toFixed(1)}°`]] : [['open the Launch sim', 'to see values']]],
    ['Imperfections and rail tip-off', 'Real rockets get small kicks that the fins must correct. The thrust can be slightly off the axis (bench tests on small F motors measured 0–4°, worst at ignition) and fins can be glued a little crooked. When the front rail guide leaves the rail, the rocket pivots about the aft guide for a moment. With a low margin these kicks steer the rocket; with a high margin it corrects fast but turns into the wind. In the stability what-if the margin is reached the way you would build it: nose weight to raise it, tail weight to lower it, so the extra mass and inertia are flown too.',
      ['M<sub>thrust</sub> = −l<sub>noz</sub> T sin δ(t), δ(t) = δ<sub>0</sub> (1 + e<sup>−t/0.15 s</sup>)', 'F<sub>fins</sub> += ½ ρ A C<sub>Nα,fins</sub> V² sin ε / 2', 'tip-off: (I + m l<sub>g</sub>²) θ̈ = m g sin θ · l<sub>g</sub> + M<sub>aero</sub>'],
      fr ? [['δ<sub>0</sub>', `${fr.metrics.build.thrustMis}°`], ['ε', `${fr.metrics.build.finMis}°`], ['tip-off rate', `${Math.abs(fr.metrics.tipOffRate).toFixed(1)}°/s`]] : [['open the Launch sim', 'to see values']]],
    ['Parachute opening', 'The chute comes out at burnout + delay, wherever the rocket is. The canopy fills in a time set by the fill constant (about 8 for a flat circular canopy); its area grows as the square of time. If the drag during opening exceeds what the canopy and cord can take, it tears and keeps only a scrap of its drag.',
      ['t<sub>f</sub> = n D / V<sub>eject</sub>, n ≈ 8', 'S(t) = S<sub>0</sub> (t / t<sub>f</sub>)²', 'F<sub>open</sub> = ½ ρ V² C<sub>D</sub> S(t) ≤ F<sub>limit</sub>'],
      fr && fr.metrics.deploy ? [['V<sub>eject</sub>', `${fr.metrics.deploy.vRel.toFixed(1)} m/s`], ['t<sub>f</sub>', `${fr.metrics.deploy.tFill.toFixed(2)} s`], ['peak', `${fr.metrics.shock.F.toFixed(0)} N`], ['limit', `${fr.metrics.strength} N`]] : [['open the Launch sim', 'to see values']]],
    ['Wind and weather', 'The mean wind grows with height by a power law that depends on the terrain. Gusts are a repeatable sum of sines with a von Kármán-like spectrum. Humid air is lighter than dry air.',
      ['w(z) = w<sub>10</sub> (z / 10 m)<sup>p</sup> + w′(t, z), σ<sub>w′</sub> = I<sub>u</sub> w<sub>10</sub>', 'ρ = (p − e) / R<sub>d</sub>T + e / R<sub>v</sub>T, e = RH · 6.1094 exp(17.625 T<sub>c</sub> / (T<sub>c</sub> + 243.04)) hPa'],
      [['p', E.TERRAINS[d.launch.terrain].p], ['I<sub>u</sub>', E.GUSTS[d.launch.gust].I], ['ρ at pad', `${E.siteAtmosphere(d.launch, 0).rho.toFixed(3)} kg/m³`]]],
  ];
  $('#fgrid').innerHTML = cards.map(([t, w, eqs, live]) => `<div class="sheet fcard"><h3>${t}</h3><p class="what">${w}</p><div class="eq">${eqs.map((e) => `<div>${e}</div>`).join('')}</div>${L(live)}</div>`).join('');
}

// ============================================================ launch simulation (3-DOF, animated)
Object.assign(E, { marginBallast, addMass, dispersion, outcomeOf, OUTCOMES, flySim, flightStory, windModel, cgShiftForMargin, pitchCoefficients, siteAtmosphere, TERRAINS, GUSTS });
const PRESETS = {
  calm: { label: 'Calm morning', wind: 1, gust: 'none', tC: 14, pressure: 1022, humidity: 75 },
  breezy: { label: 'Breezy', wind: 5, gust: 'light', tC: 20, pressure: 1015, humidity: 55 },
  gusty: { label: 'Gusty afternoon', wind: 7, gust: 'strong', tC: 24, pressure: 1009, humidity: 40 },
  hot: { label: 'Hot and humid', wind: 3, gust: 'light', tC: 35, pressure: 1008, humidity: 80 },
  limit: { label: 'At the wind limit', wind: 9, gust: 'moderate', tC: 18, pressure: 1012, humidity: 60 },
};
const tIsa = (alt) => 288.15 - 0.0065 * alt;
const tempC = () => tIsa(state.design.launch.siteAlt) + state.design.launch.dT - 273.15;
const setTempC = (c) => { state.design.launch.dT = c + 273.15 - tIsa(state.design.launch.siteAlt); };
const simUI = { margin: null, follow: false };
const pins = [];
const PIN_COLORS = ['#7b5ea7', '#1c7c8c', '#a0522d'];
let fr = null, frCalm = null, frPerfect = null, frDesign = null, simDirty = true, simPending = false;
const play = { t: 0, on: false, speed: 1, last: 0 };
const R2D = 180 / Math.PI;
const wrapDeg = (a) => { const x = ((a * 180 / Math.PI) % 360 + 540) % 360 - 180; return x; };

const LCTL = [
  { grp: 'Stability what-if' },
  { margin: true },
  { grp: 'Wind' },
  { p: 'launch.wind', label: 'Wind speed at 10 m', min: 0, max: 15, step: 0.5, unit: 'm/s', k: 1, dec: 1 },
  { sel: 'launch.gust', label: 'Gusts', opts: Object.fromEntries(Object.entries(E.GUSTS).map(([k, v]) => [k, v.label])) },
  { sel: 'launch.terrain', label: 'Terrain (how fast the wind grows with height)', opts: Object.fromEntries(Object.entries(E.TERRAINS).map(([k, v]) => [k, v.label])) },
  { grp: 'Build quality' },
  { p: 'build.thrustMis', label: 'Thrust misalignment (motor and mount)', min: 0, max: 4, step: 0.1, unit: '°', k: 1, dec: 1 },
  { p: 'build.finMis', label: 'Fin misalignment', min: 0, max: 2, step: 0.05, unit: '°', k: 1, dec: 2 },
  { seed: true },
  { grp: 'Recovery' },
  { delay: true },
  { sel: 'recovery.strength', label: 'What the chute and shock cord can take', num: true, opts: { 150: 'Light: plastic chute, elastic cord (≈150 N)', 300: 'Standard: nylon chute, elastic cord (≈300 N)', 800: 'Strong: ripstop nylon, Kevlar leader (≈800 N)', 2000: 'Heavy duty (≈2000 N)' } },
  { grp: 'Weather' },
  { temp: true },
  { p: 'launch.pressure', label: 'Sea-level pressure', min: 960, max: 1050, step: 1, unit: 'hPa', k: 1 },
  { p: 'launch.humidity', label: 'Relative humidity', min: 0, max: 100, step: 5, unit: '%', k: 1 },
  { p: 'launch.siteAlt', label: 'Launch site altitude', min: 0, max: 2500, step: 10, unit: 'm', k: 1 },
  { grp: 'Launch rail' },
  { p: 'launch.railLength', label: 'Rail / rod length', min: 0.3, max: 3, step: 0.05, unit: 'm', k: 1, dec: 2 },
  { p: 'launch.angleDeg', label: 'Rail tilt (+ downwind, − into the wind)', min: -15, max: 15, step: 0.5, unit: '°', k: 1, dec: 1 },
];
function delayNote(v) { return `Your motor offers ${M.delayList.join(', ') || '–'} s. The chute comes out at T+${(M.burnTime + v).toFixed(1)} s, whatever the rocket is doing then. Best for this flight: ${res.metrics.idealDelay.toFixed(1)} s.`; }
function designMargin() { return res ? res.metrics.stability0 : 0; }
function renderLaunchControls() {
  const d = state.design;
  $('#lpresets').innerHTML = Object.entries(PRESETS).map(([k, p]) => `<button data-pre="${k}">${p.label}</button>`).join('');
  $('#lctl').innerHTML = LCTL.map((c, i) => {
    const id = `l_${i}`;
    if (c.grp) return `<p class="grp">${c.grp}</p>`;
    if (c.margin) {
      const v = simUI.margin ?? designMargin();
      return `<div class="field"><label class="top2" for="${id}"><span>Static margin at liftoff</span><b id="lmOut">${v.toFixed(2)} cal</b></label><input id="${id}" type="range" min="-1" max="6" step="0.05" value="${v}" data-margin="1">
        <p class="note" id="lmNote"></p><button class="mini" id="lmReset" ${simUI.margin == null ? 'hidden' : ''}>Back to my design (${designMargin().toFixed(2)} cal)</button></div>`;
    }
    if (c.seed) return `<p class="note">Real motors are never perfectly straight: bench tests on small F motors measured 0 to 4° of thrust misalignment, worst at ignition. The direction changes from flight to flight.</p><button class="mini" id="lseed">Launch again: new gusts and misalignment (#${d.launch.seed})</button>`;
    if (c.delay) {
      const v = d.recovery.delay === 'auto' ? res.recovery.delayUsed : d.recovery.delay;
      return `<div class="field"><label class="top2" for="${id}"><span>Ejection delay after burnout</span><b id="ldOut">${v.toFixed(1)} s</b></label><input id="${id}" type="range" min="0" max="15" step="0.5" value="${v}" data-delay="1">
        <p class="note" id="ldNote">${delayNote(v)}</p></div>`;
    }
    if (c.temp) return `<div class="field"><label class="top2" for="${id}"><span>Air temperature at the pad</span><b id="ltOut">${tempC().toFixed(0)} °C</b></label><input id="${id}" type="range" min="-10" max="45" step="1" value="${Math.round(tempC())}" data-temp="1"></div>`;
    if (c.sel) {
      const v = String(getP(d, c.sel) ?? '');
      return `<div class="field"><label class="top2" for="${id}"><span>${c.label}</span></label><select id="${id}" data-sel="${c.sel}" ${c.num ? 'data-num="1"' : ''}>${Object.entries(c.opts).map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
    }
    const v = getP(d, c.p);
    return `<div class="field"><label class="top2" for="${id}"><span>${c.label}</span><b data-lout="${c.p}">${fmt(v, c)}</b></label><input id="${id}" type="range" min="${c.min}" max="${c.max}" step="${c.step}" value="${v}" data-p="${c.p}"></div>`;
  }).join('') + `<div id="lwarn"></div><div id="lair"></div>`;
  noteLaunch();
}
// How a study margin is reached for real: nose weight to raise it, tail weight to lower it.
function study(d = state.design, mo = M, target = simUI.margin) {
  if (target == null) return { ballast: null, cgShift: 0 };
  const b = E.marginBallast(d, mo, target);
  if (Number.isFinite(b.m) && b.m < 5) return { ballast: b, cgShift: 0 };
  return { ballast: null, cgShift: E.cgShiftForMargin(d, mo, target), impossible: true };
}
function noteLaunch() {
  const n = $('#lmNote'); if (!n) return;
  if (simUI.margin == null) n.textContent = 'Your design. Drag to study another margin.';
  else {
    const st = study(), m0 = E.massAt(state.design, M, 0).m;
    n.textContent = st.impossible ? 'No amount of weight reaches this margin: the CG would have to sit ahead of the nose. Shown with the CG moved on paper.'
      : st.ballast.m === 0 ? 'Same as your design.'
      : `To get it for real you add ${(st.ballast.m * 1000).toFixed(0)} g of ${st.ballast.where === 'nose' ? 'nose weight' : 'tail weight near the motor'}: liftoff mass ${(m0 * 1000).toFixed(0)} → ${((m0 + st.ballast.m) * 1000).toFixed(0)} g. The simulation flies that heavier rocket.`;
  }
  const w = state.design.launch.wind;
  $('#lwarn').innerHTML = w > 8.9 ? `<div class="warnchip">Above 20 mph (8.9 m/s): the NAR and Tripoli safety codes do not allow a launch in this wind.</div>` : '';
  const a = E.siteAtmosphere(state.design.launch, 0), a0 = E.atmosphere(state.design.launch.siteAlt);
  $('#lair').innerHTML = `<p class="note">Air density at the pad: <b>${a.rho.toFixed(3)} kg/m³</b> (${((a.rho / a0.rho - 1) * 100).toFixed(1)} % vs the standard atmosphere at this altitude).</p>`;
}
$('#lpresets').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-pre]'); if (!b) return;
  const p = PRESETS[b.dataset.pre], L = state.design.launch;
  L.wind = p.wind; L.gust = p.gust; L.pressure = p.pressure; L.humidity = p.humidity; setTempC(p.tC);
  renderLaunchControls(); renderControls(); schedule();
});
$('#lctl').addEventListener('input', (e) => {
  const t = e.target, v = parseFloat(t.value);
  if (t.dataset.margin) { simUI.margin = v; $('#lmOut').textContent = `${v.toFixed(2)} cal`; $('#lmReset').hidden = false; noteLaunch(); scheduleSim(); return; }
  if (t.dataset.delay) { state.design.recovery.delay = v; $('#ldOut').textContent = `${v.toFixed(1)} s`; $('#ldNote').textContent = delayNote(v); renderControls(); schedule(); return; }
  if (t.dataset.temp) { setTempC(v); $('#ltOut').textContent = `${v.toFixed(0)} °C`; }
  else if (t.dataset.p) { setP(state.design, t.dataset.p, v); const c = LCTL.find((x) => x.p === t.dataset.p); document.querySelector(`[data-lout="${t.dataset.p}"]`).textContent = fmt(v, c); }
  noteLaunch(); schedule();
});
$('#lctl').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.sel) { setP(state.design, t.dataset.sel, t.dataset.num ? parseFloat(t.value) : t.value); renderLaunchControls(); schedule(); }
});
$('#lctl').addEventListener('click', (e) => {
  if (e.target.id === 'lmReset') { simUI.margin = null; renderLaunchControls(); scheduleSim(); }
  if (e.target.id === 'lseed') { state.design.launch.seed = (state.design.launch.seed || 1) + 1; e.target.textContent = `Launch again: new gusts and misalignment (#${state.design.launch.seed})`; play.t = 0; setPlaying(true); schedule(); }
});

function scheduleSim() { simDirty = true; if (!$('#launch').hidden && !simPending) { simPending = true; requestAnimationFrame(() => runSim()); } }
function runSim(keepStudy = false) {
  simPending = false; if (!res || !M) return; simDirty = false;
  const d = state.design;
  const S = study(d, M);
  const delay = res.recovery.delayUsed;
  fr = E.flySim(d, M, { delay, ...S });
  const dc = clone(d); dc.launch.wind = 0; dc.launch.gust = 'none';
  frCalm = E.flySim(dc, M, { delay, ...S, sample: 0.05 });
  const dp = clone(d); dp.build = { thrustMis: 0, finMis: 0 };
  frPerfect = E.flySim(dp, M, { delay, ...S, sample: 0.05 });
  frDesign = simUI.margin == null ? null : E.flySim(dp, M, { delay, sample: 0.05 });
  fr.label = `${fr.metrics.stability0.toFixed(1)} cal · ${d.launch.wind} m/s`;
  fr.d = clone(d);
  const tEnd = fr.series.t[fr.series.t.length - 1];
  if (play.t > tEnd) play.t = tEnd;
  renderReport(); drawAlphaChart(); if (!keepStudy || !disp) queueSweep(); drawLaunch(); renderPhysics();
}

// ---------------------------------------------------------------- report
function renderReport() {
  const m = fr.metrics, d = state.design, n = (x, k = 0) => (Number.isFinite(x) ? x.toFixed(k) : '–');
  const st = E.flightStory(fr, d);
  const sEl = $('#lstamp'); sEl.dataset.l = st.level;
  sEl.querySelector('b').textContent = st.title; sEl.querySelector('span').textContent = st.level === 'ok' ? 'Nominal' : st.level === 'warn' ? 'Check this' : 'Not safe';
  $('#lstory').textContent = st.text;
  $('#lname').textContent = d.name;
  $('#lsub').textContent = `${M.label} · ${d.launch.wind} m/s ${E.GUSTS[d.launch.gust].label.toLowerCase()} · ${tempC().toFixed(0)} °C · ${d.launch.pressure} hPa · rail ${d.launch.angleDeg > 0 ? '+' : ''}${d.launch.angleDeg}°`;
  $('#lmeta').textContent = `3-DOF simulation with pitch · ${simUI.margin == null ? 'your design' : 'study margin'} · delay ${res.recovery.delayUsed} s`;
  const smC = m.stability0 < 1 ? 'bad' : m.stability0 > 3 ? 'warn' : 'ok';
  const aC = m.maxAlpha > 20 ? 'bad' : m.maxAlpha > 10 ? 'warn' : 'ok';
  const wc = m.weathercock, wcAbs = Math.abs(wc);
  const into = wc * Math.sign(d.launch.wind || 1) < 0;
  const dA = m.apogee - frCalm.metrics.apogee;
  const ap = E.siteAtmosphere(d.launch, 0);
  const wApo = Number.isFinite(m.apogee) ? fr.wind.at(m.apogee, m.tApogee).w : NaN;
  const dep = m.deploy, sh = m.shock;
  const wcWind = frPerfect && !frPerfect.metrics.tumbled ? Math.abs(frPerfect.metrics.weathercock) : NaN;
  const depLine = dep ? (dep.beforeApogee ? `still climbing at ${n(dep.vz)} m/s, ${n(m.apogee - dep.z)} m below apogee` : `falling, ${n(Math.max(0, m.tApogee >= 0 ? dep.t - m.tApogee : 0), 1)} s after apogee`) : 'never: lands first';
  const cards = [
    { c: smC, t: 'Static margin', v: `${n(m.stability0, 2)} cal`, s: simUI.margin == null ? 'your design at liftoff' : m.ballast ? `+${(m.ballast.m * 1000).toFixed(0)} g ${m.ballast.where} weight · ${(m.mass0 * 1000).toFixed(0)} g at liftoff` : 'study value (CG moved on paper)' },
    { c: aC, t: 'Max angle of attack', v: m.tumbled ? 'tumbled' : `${n(m.maxAlpha, 1)}°`, s: `rail exit ${n(m.railExitV, 1)} m/s · tip-off ${n(Math.abs(m.tipOffRate), 0)}°/s` },
    { c: wcAbs > 15 ? 'warn' : '', t: 'Turn off the rail line', v: m.tumbled ? '–' : `${n(wcAbs, 1)}°`, s: m.tumbled ? 'no stable attitude' : `at burnout, ${into ? 'into the wind' : 'downwind'} · ${n(wcWind, 0)}° of it from wind alone` },
    { t: 'Apogee', v: `${n(m.apogee)} m`, s: frDesign ? `${n(m.apogee - frDesign.metrics.apogee)} m vs your design · ${n(dA)} m from the wind` : `${dA >= 0 ? '+' : ''}${n(dA)} m vs no wind · ${n(Math.abs(m.xApogee))} m ${m.xApogee < 0 ? 'upwind' : 'downwind'}` },
    { t: 'Pitch oscillation', v: Number.isFinite(m.fn) ? `${n(m.fn, 1)} Hz` : '–', s: Number.isFinite(m.zeta) ? `damping ratio ζ ${n(m.zeta, 2)} at max q` : 'no restoring moment' },
    { c: !dep ? 'bad' : dep.vRel > 25 ? 'warn' : 'ok', t: 'Ejection', v: dep ? `${n(dep.vRel)} m/s` : '–', s: dep ? `T+${n(dep.t, 1)} s · ${depLine}` : depLine },
    { c: m.torn ? 'bad' : sh.F > 0.6 * m.strength ? 'warn' : 'ok', t: 'Opening shock', v: dep ? `${n(sh.F)} N` : '–', s: m.torn ? `over the ${m.strength} N limit: chute torn` : dep ? `${n(sh.g)} g · limit ${m.strength} N · fills in ${n(dep.tFill, 2)} s` : '' },
    { c: m.lawnDart || m.torn ? 'bad' : '', t: 'Landing', v: `${n(Math.abs(m.landingX))} m`, s: m.lawnDart ? 'without parachute' : `${m.landingX < 0 ? 'upwind' : 'downwind'} at ${n(m.landed && m.landed.v, 1)} m/s, after ${n(m.landed && m.landed.t)} s` },
  ];
  $('#lcards').innerHTML = cards.map((k) => `<div class="${k.c || ''}"><small>${k.t}</small><div class="num">${k.v}</div><div class="sub">${k.s}</div></div>`).join('');
  renderPins();
}
function renderPins() {
  $('#lpins').innerHTML = `<button class="mini" id="pinBtn" style="margin:0">+ Pin this flight to compare</button>` +
    pins.map((p, i) => `<span class="chip"><i style="background:${p.color}"></i>${esc(p.label)}<button data-unpin="${i}" aria-label="Remove">×</button></span>`).join('') +
    (pins.length ? '<span class="note" style="margin:0">Pinned flights replay with yours as ghosts.</span>' : '');
}
$('#lpins').addEventListener('click', (e) => {
  if (e.target.id === 'pinBtn' && fr) {
    const used = pins.map((p) => p.color); const color = PIN_COLORS.find((c) => !used.includes(c)) || PIN_COLORS[0];
    if (pins.length >= 3) pins.shift();
    pins.push({ fr, color, label: `${fr.metrics.stability0.toFixed(1)} cal · ${fr.d.launch.wind} m/s${fr.d.launch.gust !== 'none' ? ' gusty' : ''}` });
    renderPins(); drawLaunch();
  }
  const u = e.target.dataset.unpin; if (u != null) { pins.splice(+u, 1); renderPins(); drawLaunch(); }
});

// ---------------------------------------------------------------- charts
function cutIndex(r) {
  const s = r.series; const tc = r.metrics.deploy ? r.metrics.deploy.t + 0.3 : s.t[s.t.length - 1];
  let k = s.t.findIndex((x) => x > tc); return k < 0 ? s.t.length : k;
}
function drawAlphaChart() {
  const s = fr.series, k = cutIndex(fr), m = fr.metrics;
  const al = s.alpha.slice(0, k).map((a) => a * R2D), th = s.th.slice(0, k).map((a) => a * R2D);
  let lim = Math.max(10, ...al.map(Math.abs), ...th.map(Math.abs)); lim = Math.min(lim * 1.1, 200);
  const el = $('#figAlpha');
  chart(el, { label: 'Angle of attack and pitch versus time', x: s.t.slice(0, k), y: [{ d: th, c: 'var(--ink)' }, { d: al, c: '#ff6a13' }], yRange: [-lim, lim],
    vlines: [[m.railExitT, 'off rail'], [M.burnTime, 'burnout'], [m.deploy ? m.deploy.t : NaN, 'eject', 1]] });
  el._xmax = s.t[k - 1];
  if (!el.querySelector('.cur')) { const c = document.createElement('div'); c.className = 'cur'; el.appendChild(c); }
  const draw0 = el._draw; el._draw = () => { const c = el.querySelector('.cur'); draw0(); if (c) el.appendChild(c); moveCursor(); };
  el._draw();
}
function moveCursor() {
  const el = $('#figAlpha'); const c = el && el.querySelector('.cur'); if (!c || !el._xmax) return;
  const W = el.clientWidth, x = 40 + (Math.min(play.t, el._xmax) / el._xmax) * (W - 52);
  c.style.left = `${x}px`; c.hidden = play.t > el._xmax;
}
let sweepTok = 0, disp = null;
const SWEEP_M = [-0.25, 0, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6], SWEEP_N = 10;
function queueSweep() {
  const tok = ++sweepTok; const d = clone(state.design), mo = M, delay = res.recovery.delayUsed;
  const S = study(d, mo);
  const dp0 = clone(d); dp0.build = { thrustMis: 0, finMis: 0 }; dp0.launch.gust = 'none';
  const ref = E.flySim(dp0, mo, { delay, sample: 0.05 }).metrics.apogee; // your design, perfect flight
  disp = null; renderDisp(null);
  $('#sweepLeg').textContent = 'Launching every margin 10 times…';
  const out = [];
  const stepDisp = (k, acc) => { // first: 20 launches of the current rocket
    if (tok !== sweepTok) return;
    const r = E.dispersion(d, mo, { n: 5, seed0: 1 + k * 5, delay, ...S, ref });
    acc.ref = r.ref; acc.runs.push(...r.runs);
    if (acc.runs.length < 20) setTimeout(() => stepDisp(k + 1, acc), 0);
    else { acc.count = Object.fromEntries(Object.keys(E.OUTCOMES).map((o) => [o, acc.runs.filter((x) => x.outcome === o).length])); disp = acc; renderDisp(acc); drawLaunch(); setTimeout(stepSweep, 0); }
  };
  const stepSweep = () => {
    if (tok !== sweepTok) return;
    const sm = SWEEP_M[out.length];
    const r = E.dispersion(d, mo, { n: SWEEP_N, delay, ...study(d, mo, sm), seed0: 101, ref });
    out.push({ sm, ...r.count });
    $('#sweepLeg').textContent = `Launching every margin ${SWEEP_N} times… ${out.length}/${SWEEP_M.length}`;
    if (out.length < SWEEP_M.length) setTimeout(stepSweep, 0); else drawSweep(out);
  };
  setTimeout(() => stepDisp(0, { runs: [] }), 150);
}
function drawSweep(out) {
  const cur = fr.metrics.stability0, pct = (k) => out.map((o) => (100 * o[k]) / SWEEP_N);
  $('#sweepLeg').innerHTML = `Each margin reached with real nose or tail weight and launched ${SWEEP_N} times in this weather, with random gusts and imperfections: <b style="color:#2f8a5f">good flights</b>, <b style="color:#c98a1b">veered or low</b>, <b>crashed</b> (%).`;
  chart($('#figSweep'), { label: 'Chance of each outcome versus static margin', x: out.map((o) => o.sm), xMin: SWEEP_M[0],
    y: [{ d: pct('good'), c: '#2f8a5f' }, { d: pct('veer'), c: '#c98a1b' }, { d: pct('crash'), c: '#1d1a15' }], yRange: [0, 100],
    vlines: [[1, '1 cal'], [Math.min(Math.max(cur, SWEEP_M[0]), 6), 'you', 1]] });
}
function renderDisp(dd) {
  const el = $('#ldisp'); if (!el) return;
  if (!dd) { el.innerHTML = '<p class="note">Launching this rocket 20 times…</p>'; return; }
  const O = E.OUTCOMES, n = dd.runs.length;
  const bar = Object.entries(O).filter(([k]) => dd.count[k]).map(([k, o]) => `<span style="flex:${dd.count[k]};background:${o.color}" title="${o.label}: ${dd.count[k]}"></span>`).join('');
  const leg = Object.entries(O).filter(([k]) => dd.count[k]).map(([k, o]) => `<span><i style="background:${o.color}"></i>${o.label} <b>${dd.count[k]}</b></span>`).join('');
  const cur = state.design.launch.seed;
  const chips = dd.runs.map((r) => `<button class="lchip ${r.seed === cur ? 'on' : ''}" data-seed="${r.seed}" style="--c:${O[r.outcome].color}" title="Launch #${r.seed}: ${O[r.outcome].label}${Number.isFinite(r.apogee) ? ', ' + r.apogee.toFixed(0) + ' m' : ''}">${r.seed}</button>`).join('');
  el.innerHTML = `<h3>20 launches of this rocket, same weather</h3><p class="note" style="margin-top:2px">Every launch gets its own gusts and its own motor and fin misalignment. Click a number to watch that launch.</p>
    <div class="dbar">${bar}</div><div class="dleg">${leg}</div><div class="dchips">${chips}</div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('.lchip'); if (!b) return;
  state.design.launch.seed = +b.dataset.seed; renderLaunchControls(); play.t = 0; setPlaying(true);
  // replay only: the 20-launch study stays the same, so skip it
  simDirty = true; runSim(true); renderDisp(disp);
});

// ---------------------------------------------------------------- animation
function sAt(r, t) {
  const s = r.series, ts = s.t, n = ts.length;
  if (t <= ts[0]) return pick(s, 0, 0);
  if (t >= ts[n - 1]) return pick(s, n - 1, 0);
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ts[mid] <= t) lo = mid; else hi = mid; }
  return pick(s, lo, (t - ts[lo]) / (ts[hi] - ts[lo]));
}
function pick(s, i, f) {
  const j = Math.min(i + 1, s.t.length - 1), L = (a) => a[i] + f * (a[j] - a[i]);
  const a = Math.max(0, Math.min(i, s.t.length - 2)), b = a + 1, dt = s.t[b] - s.t[a] || 1;
  const vrx = (s.x[b] - s.x[a]) / dt - L(s.wind), vrz = (s.z[b] - s.z[a]) / dt;
  return { i, x: L(s.x), z: L(s.z), th: L(s.th), alpha: L(s.alpha), v: L(s.v), wind: L(s.wind), T: s.thrust[i], phase: s.phase[i], sm: s.sm[i],
    open: s.open ? L(s.open) : 1, torn: s.torn ? s.torn[i] : 0, chuteAng: Math.atan2(-vrx, -vrz), vRel: Math.hypot(vrx, vrz), vz: vrz };
}
const lv = $('#lview'), lc = lv.getContext('2d'), chv = $('#chase'), cc = chv.getContext('2d');
const streaks = Array.from({ length: 90 }, () => ({ u: Math.random(), v: Math.random(), l: 0.4 + Math.random() * 0.6 }));
let view = null;
function fit(Wc, Hc) {
  const pad = { l: 64, r: 24, t: Wc > 700 ? 110 : 150, b: Wc > 700 ? 100 : 120 };
  const all = [fr, ...pins.map((p) => p.fr)];
  let x0 = 0, x1 = 0, z1 = 30;
  for (const r of all) { const s = r.series; for (let i = 0; i < s.t.length; i += 3) { x0 = Math.min(x0, s.x[i]); x1 = Math.max(x1, s.x[i]); z1 = Math.max(z1, s.z[i]); } }
  const sc = Math.min((Wc - pad.l - pad.r - 270 * (Wc > 700)) / Math.max(x1 - x0, 1), (Hc - pad.t - pad.b) / (z1 * 1.05));
  const usedW = (x1 - x0) * sc; const left = pad.l + Math.max(0, (Wc - pad.l - pad.r - 270 * (Wc > 700) - usedW) / 2);
  return { sc, ox: left - x0 * sc, oy: Hc - pad.b };
}
function rocketShape(g2, d, len, colors) {
  // side silhouette, nose up, origin at the CG; scaled so the rocket is `len` px long
  const g = E.geometry(d), k = len / g.L, cg = 0; void cg;
  const R = g.R * k, f = d.fins;
  const path = new Path2D(); const N = 16;
  path.moveTo(0, 0);
  for (let i = 1; i <= N; i++) { const a = (i / N) * g.Ln; path.lineTo(E.noseRadius(d.nose.shape, g.Ln, g.R, a) * k, a * k); }
  path.lineTo(R, g.L * k); path.lineTo(-R, g.L * k);
  for (let i = N; i >= 1; i--) { const a = (i / N) * g.Ln; path.lineTo(-E.noseRadius(d.nose.shape, g.Ln, g.R, a) * k, a * k); }
  path.closePath();
  const fins = new Path2D();
  for (const sgn of [1, -1]) {
    fins.moveTo(sgn * R, g.xFinLE * k); fins.lineTo(sgn * (R + f.span * k), (g.xFinLE + f.sweep) * k);
    fins.lineTo(sgn * (R + f.span * k), (g.xFinLE + f.sweep + f.tip) * k); fins.lineTo(sgn * R, (g.xFinLE + f.root) * k); fins.closePath();
  }
  const nose = new Path2D(); nose.moveTo(0, 0);
  for (let i = 1; i <= N; i++) { const a = (i / N) * g.Ln; nose.lineTo(E.noseRadius(d.nose.shape, g.Ln, g.R, a) * k, a * k); }
  for (let i = N; i >= 1; i--) { const a = (i / N) * g.Ln; nose.lineTo(-E.noseRadius(d.nose.shape, g.Ln, g.R, a) * k, a * k); }
  nose.closePath();
  return { body: path, fins, nose, k, L: g.L * k, R, colors };
}
function paintRocket(g2, sh, x, y, th, cgPx, thrustFrac, ghost) {
  g2.save(); g2.translate(x, y); g2.rotate(th); g2.translate(0, -cgPx);
  // canvas y grows downwards: the path has the nose at y = 0 and the tail at y = L, so flip
  g2.translate(0, sh.L); g2.scale(1, -1); g2.translate(0, sh.L);
  g2.scale(1, -1);
  if (thrustFrac > 0) {
    const fl = sh.L * (0.25 + 0.35 * thrustFrac) * (0.85 + 0.3 * Math.random());
    g2.beginPath(); g2.moveTo(-sh.R * 0.7, sh.L); g2.quadraticCurveTo(0, sh.L + fl * 1.2, sh.R * 0.7, sh.L); g2.closePath();
    g2.fillStyle = ghost ? 'rgba(255,150,60,.35)' : '#ffb347'; g2.fill();
    g2.beginPath(); g2.moveTo(-sh.R * 0.35, sh.L); g2.quadraticCurveTo(0, sh.L + fl * 0.6, sh.R * 0.35, sh.L); g2.fillStyle = ghost ? 'rgba(255,255,255,.3)' : '#fff6d5'; g2.fill();
  }
  g2.lineWidth = Math.max(1, sh.L / 120); g2.strokeStyle = ghost ? 'rgba(16,35,58,.25)' : '#1d1a15';
  g2.fillStyle = ghost ? sh.colors.ghost : sh.colors.fin; g2.fill(sh.fins); g2.stroke(sh.fins);
  g2.fillStyle = ghost ? sh.colors.ghost : sh.colors.body; g2.fill(sh.body); g2.stroke(sh.body);
  if (!ghost) { g2.fillStyle = sh.colors.nose; g2.fill(sh.nose); }
  g2.restore();
}
function paintChute(g2, x, y, ang, size, color, open = 1, torn = 0, lineCol = 'rgba(16,35,58,.6)') {
  // canopy on the far side of the relative airflow (ang: screen angle of the line rocket -> canopy)
  const r = size * Math.sqrt(Math.max(open, 0.04));
  const reach = size * 1.6 + (1 - Math.min(open, 1)) * size * 1.2;
  const cx = x + Math.sin(ang) * reach, cy = y - Math.cos(ang) * reach;
  g2.strokeStyle = lineCol; g2.lineWidth = 1;
  for (const s of [-1, -0.4, 0.4, 1]) { g2.beginPath(); g2.moveTo(x, y); g2.lineTo(cx + Math.cos(ang) * r * s, cy + Math.sin(ang) * r * s); g2.stroke(); }
  g2.save(); g2.translate(cx, cy); g2.rotate(ang);
  if (torn) {
    // shredded canopy: loose strips flapping in the airflow
    g2.fillStyle = color; g2.strokeStyle = 'rgba(16,35,58,.5)';
    const tw = performance.now() / 90;
    for (let k = -2; k <= 2; k++) {
      const w = r * 0.28, x0 = k * r * 0.4, fl = Math.sin(tw + k * 1.7) * r * 0.25;
      g2.beginPath(); g2.moveTo(x0 - w / 2, 0); g2.lineTo(x0 + w / 2, 0); g2.lineTo(x0 + fl + w / 3, -r * (1.1 + 0.3 * Math.abs(k % 2))); g2.closePath(); g2.fill(); g2.stroke();
    }
  } else {
    // a partly open canopy is narrow and deep, a full one is a wide dome
    g2.beginPath(); g2.ellipse(0, 0, r, r * (1.6 - 0.6 * Math.min(open, 1)), 0, Math.PI, 0); g2.closePath(); g2.fillStyle = color; g2.fill();
    g2.strokeStyle = 'rgba(16,35,58,.5)'; g2.stroke();
  }
  g2.restore();
}
function niceStep(span, n) { const raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw))); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => span / k <= n) || 10 * p; }
const COLS = { body: '#d6b688', fin: '#f6f2e8', nose: '#ff6a13', ghost: 'rgba(255,255,255,.55)' };

function drawLaunch(now = performance.now()) {
  if (!fr || $('#launch').hidden) return;
  const dpr = window.devicePixelRatio || 1, Wc = lv.clientWidth, Hc = lv.clientHeight;
  if (lv.width !== Math.round(Wc * dpr) || lv.height !== Math.round(Hc * dpr)) { lv.width = Math.round(Wc * dpr); lv.height = Math.round(Hc * dpr); }
  const g2 = lc; g2.setTransform(dpr, 0, 0, dpr, 0, 0);
  const p = sAt(fr, play.t), d = fr.d;
  let V;
  if (simUI.follow) {
    const sc = Hc / 160, ox = Wc * (Wc > 700 ? 0.4 : 0.5) - p.x * sc; const oy = Math.max(Hc - 100, Hc * 0.55 + p.z * sc);
    V = { sc, ox, oy };
  } else V = fit(Wc, Hc);
  view = V;
  const X = (x) => V.ox + x * V.sc, Z = (z) => V.oy - z * V.sc;
  // sky and ground
  const gr = g2.createLinearGradient(0, 0, 0, Hc); gr.addColorStop(0, '#8fb8d8'); gr.addColorStop(0.75, '#d7e7ee'); gr.addColorStop(1, '#eef3ea');
  g2.fillStyle = gr; g2.fillRect(0, 0, Wc, Hc);
  const yG = Z(0);
  g2.fillStyle = '#7d9a5a'; g2.fillRect(0, yG, Wc, Hc - yG); g2.fillStyle = '#6a8649'; g2.fillRect(0, yG, Wc, 3);
  // altitude grid
  const zTop = (V.oy) / V.sc, zBot = (V.oy - Hc) / V.sc;
  const st = niceStep(Math.max(zTop - Math.max(zBot, 0), 10), 5);
  g2.font = '500 11px "IBM Plex Sans",sans-serif'; g2.textAlign = 'left';
  for (let z = Math.max(0, Math.ceil(zBot / st) * st); z <= zTop; z += st) {
    const y = Z(z); if (y > yG + 1) continue;
    g2.strokeStyle = 'rgba(16,35,58,.10)'; g2.lineWidth = 1; g2.beginPath(); g2.moveTo(0, y); g2.lineTo(Wc, y); g2.stroke();
    if (z > 0 && y > 130) { g2.fillStyle = 'rgba(16,35,58,.6)'; g2.fillText(`${z} m`, 6, y - 3); }
  }
  // downrange ticks
  const xl = -V.ox / V.sc, xr = (Wc - V.ox) / V.sc, sx = niceStep(Math.max(xr - xl, 10), 6);
  g2.textAlign = 'center'; g2.fillStyle = 'rgba(255,255,255,.85)';
  for (let x = Math.ceil(xl / sx) * sx; x <= xr; x += sx) { g2.fillRect(X(x) - 0.5, yG, 1, 6); g2.fillText(`${x} m`, X(x), yG + 18); }
  // wind streaks (speed exaggerated so they are visible at this scale)
  const tw = now / 1000;
  g2.strokeStyle = 'rgba(255,255,255,.55)'; g2.lineWidth = 1.3;
  for (const s of streaks) {
    const y = s.v * (yG - 10); const z = (V.oy - y) / V.sc;
    const w = fr.wind.at(z, play.t).w;
    const px = ((s.u * Wc + (reduce ? 0 : tw * (12 + w * 14))) % (Wc + 60)) - 30;
    const len = 6 + Math.abs(w) * 3.2 * s.l;
    g2.globalAlpha = Math.min(1, 0.15 + Math.abs(w) / 10); g2.beginPath(); g2.moveTo(px, y); g2.lineTo(px + len * Math.sign(w || 1), y); g2.stroke();
  }
  g2.globalAlpha = 1;
  // wind profile at the left edge
  const xw = 16 + 40; g2.strokeStyle = '#10233a'; g2.fillStyle = '#10233a'; g2.lineWidth = 2; g2.textAlign = 'left';
  for (let z = Math.max(st / 2, Math.ceil(zBot / st) * st + st / 2); z < zTop; z += st) {
    const y = Z(z); if (y > yG - 8 || y < 70) continue;
    const w = fr.wind.at(z, play.t).w, L = Math.max(2, w * 6);
    g2.beginPath(); g2.moveTo(xw - 40, y); g2.lineTo(xw - 40 + L, y); g2.stroke();
    g2.beginPath(); g2.moveTo(xw - 40 + L + 5, y); g2.lineTo(xw - 40 + L - 2, y - 4); g2.lineTo(xw - 40 + L - 2, y + 4); g2.closePath(); g2.fill();
    g2.font = '600 12px "Barlow Condensed",sans-serif'; g2.fillText(`${w.toFixed(1)} m/s`, xw - 40, y - 6);
  }
  // pad and rail (rail drawn 34 px long so it is visible)
  const thR = d.launch.angleDeg / R2D, railPx = Math.max(34, d.launch.railLength * V.sc);
  g2.strokeStyle = '#3a3f46'; g2.lineWidth = 3; g2.beginPath(); g2.moveTo(X(0), yG); g2.lineTo(X(0) + Math.sin(thR) * railPx, yG - Math.cos(thR) * railPx); g2.stroke();
  g2.fillStyle = '#3a3f46'; g2.fillRect(X(0) - 12, yG - 3, 24, 5);
  // trails
  const trail = (r, color, upTo, dash) => {
    const s = r.series; g2.lineWidth = dash ? 1.6 : 2.4; g2.setLineDash(dash ? [5, 4] : []);
    let last = null;
    for (let i = 0; i < s.t.length && s.t[i] <= upTo; i += 2) {
      const ph = s.phase[i]; const c = dash ? color : s.thrust[i] > 0 ? '#ff6a13' : ph === 'chute' ? '#2f6fb0' : '#1d1a15';
      if (last) { g2.strokeStyle = c; g2.beginPath(); g2.moveTo(last[0], last[1]); g2.lineTo(X(s.x[i]), Z(s.z[i])); g2.stroke(); }
      last = [X(s.x[i]), Z(s.z[i])];
    }
    g2.setLineDash([]);
  };
  for (const pn of pins) trail(pn.fr, pn.color, play.t, true);
  // the full predicted path, faint, then the flown part
  g2.globalAlpha = 0.18; trail(fr, '#10233a', Infinity, true); g2.globalAlpha = 1;
  trail(fr, null, play.t, false);
  const m = fr.metrics;
  if (Number.isFinite(m.apogee) && play.t >= m.tApogee) {
    g2.fillStyle = '#10233a'; g2.beginPath(); g2.arc(X(m.xApogee), Z(m.apogee), 4, 0, 7); g2.fill();
    g2.font = '600 14px "Barlow Condensed",sans-serif'; g2.textAlign = 'center'; g2.fillText(`apogee ${m.apogee.toFixed(0)} m`, X(m.xApogee), Z(m.apogee) - 10);
  }
  // the 20 launches: where each one landed (or hit)
  if (disp && !simUI.follow) for (const r of disp.runs) {
    if (!Number.isFinite(r.landingX)) continue;
    g2.fillStyle = E.OUTCOMES[r.outcome].color; g2.globalAlpha = 0.8;
    g2.beginPath(); g2.arc(X(r.landingX), yG + 9, r.outcome === 'crash' ? 4 : 3, 0, 7); g2.fill(); g2.globalAlpha = 1;
  }
  if (m.impact && play.t >= m.impact.t) {
    const ix = X(m.impact.x), age = play.t - m.impact.t;
    g2.fillStyle = `rgba(110,80,40,${Math.max(0.25, 0.7 - age * 0.3)})`;
    for (let k = 0; k < 9; k++) { const a = Math.PI * (0.1 + 0.8 * k / 8), r = 8 + Math.min(age, 1) * 22 * (0.6 + 0.4 * ((k * 37) % 7) / 7); g2.beginPath(); g2.arc(ix - Math.cos(a) * r, yG - Math.sin(a) * r, 3 + (k % 3), 0, 7); g2.fill(); }
    g2.fillStyle = '#1d1a15'; g2.font = '700 16px "Barlow Condensed",sans-serif'; g2.textAlign = 'center';
    g2.fillText(`CRASH · ${m.impact.v.toFixed(0)} m/s${m.impact.powered ? ' under power' : ''}`, ix, yG - 40);
  } else if (m.landed && play.t >= m.landed.t) { g2.fillStyle = '#d7261e'; g2.font = '600 14px "Barlow Condensed",sans-serif'; g2.textAlign = 'center'; g2.fillText(`✕ ${Math.abs(m.landingX).toFixed(0)} m`, X(m.landingX), yG - 8); }
  // attitude strobe: the rocket's true tilt every 0.2 s, so wobble and turning show on the overview
  {
    const s = fr.series, tEnd = Math.min(play.t, m.deploy ? m.deploy.t : Infinity);
    const sm = rocketShape(g2, d, 20, COLS);
    g2.globalAlpha = 0.55;
    for (let tk = (Number.isFinite(m.railExitT) ? m.railExitT : 0) + 0.1; tk < tEnd; tk += 0.2) {
      const q = sAt(fr, tk); if (q.z < 2) continue;
      g2.save(); g2.translate(X(q.x), Z(q.z)); g2.rotate(q.th); g2.translate(0, -sm.L / 2);
      g2.fillStyle = '#10233a'; g2.fill(sm.body); g2.fill(sm.fins); g2.restore();
    }
    g2.globalAlpha = 1; void s;
  }
  g2.font = '600 14px "Barlow Condensed",sans-serif'; g2.textAlign = 'left';
  if (m.deploy && play.t >= m.deploy.t) {
    const ex = X(m.deploy.x), ey = Z(m.deploy.z), age = play.t - m.deploy.t;
    if (age < 2.5) { g2.fillStyle = `rgba(120,120,120,${0.5 * (1 - age / 2.5)})`; g2.beginPath(); g2.arc(ex, ey, 6 + age * 14, 0, 7); g2.fill(); }
    g2.fillStyle = m.deploy.vRel > 25 ? '#b3261e' : '#10233a';
    g2.fillText(`EJECTION ${m.deploy.beforeApogee ? '↑ climbing' : '↓ falling'} ${m.deploy.vRel.toFixed(0)} m/s`, ex + 12, ey + 4);
  }
  if (m.torn && play.t >= m.torn.t) { g2.fillStyle = '#d7261e'; g2.fillText(`CHUTE TORN · ${m.torn.F.toFixed(0)} N`, X(sAt(fr, m.torn.t).x) + 12, Z(m.torn.z) + 22); }
  // ghosts
  for (const pn of pins) {
    const q = sAt(pn.fr, play.t); const sh = rocketShape(g2, pn.fr.d, 26, { ...COLS, ghost: pn.color + 'aa' });
    if (q.phase === 'chute') paintChute(g2, X(q.x), Z(q.z), q.chuteAng, 9, pn.color + '88', q.open, q.torn);
    paintRocket(g2, sh, X(q.x), Z(q.z), q.phase === 'chute' ? q.chuteAng : q.th, q.phase === 'chute' ? 0 : sh.L / 2, q.T > 0 ? q.T / M.maxThrust : 0, true);
    g2.fillStyle = pn.color; g2.font = '600 12px "Barlow Condensed",sans-serif'; g2.textAlign = 'left'; g2.fillText(pn.label, X(q.x) + 14, Z(q.z) - 10);
  }
  // the rocket (drawn larger than life on the overview)
  const len = Math.max(34, E.geometry(d).L * V.sc);
  const sh = rocketShape(g2, d, len, COLS);
  const cgA = E.barrowman(d).xcp - p.sm * d.body.diameter; const cgPx = cgA * sh.k;
  if (p.phase === 'chute') paintChute(g2, X(p.x), Z(p.z), p.chuteAng, 14, p.torn ? '#d7261e' : '#ff6a13', p.open, p.torn);
  paintRocket(g2, sh, X(p.x), Z(p.z), p.phase === 'chute' ? hangAngle(p) : p.th, p.phase === 'chute' ? 0 : p.phase === 'pad' || p.phase === 'rail' ? sh.L - 2 : cgPx, p.T > 0 ? p.T / M.maxThrust : 0, false);
  // HUD numbers
  const out_ = Math.abs(p.alpha) > 0.6 && p.phase === 'free';
  const ph = out_ ? 'OUT OF CONTROL' : { pad: 'On the pad', rail: 'On the rail', tip: 'Leaving the rail', free: p.T > 0 ? 'Powered climb' : (play.t < m.tApogee ? 'Coasting' : 'Falling'), chute: 'Under the parachute' }[p.phase];
  const phase = m.impact && play.t >= m.impact.t ? 'CRASHED' : ph;
  $('#lread').innerHTML = `<span${phase !== ph || out_ ? ' style="background:#1d1a15;color:#fff"' : ''}>${phase}</span><span>alt <b>${p.z.toFixed(0)} m</b></span><span>speed <b>${p.v.toFixed(0)} m/s</b></span>` +
    (p.phase === 'free' || p.phase === 'tip' ? `<span>tilt <b>${wrapDeg(p.th).toFixed(1)}°</b></span><span>α <b>${(p.alpha * R2D).toFixed(1)}°</b></span>` : '') + `<span>wind here <b>${p.wind.toFixed(1)} m/s</b></span>`;
  $('#ltime').textContent = `T+${play.t.toFixed(1)} s`;
  const tEnd = fr.series.t[fr.series.t.length - 1];
  if (document.activeElement !== $('#lscrub')) $('#lscrub').value = String(Math.round((play.t / tEnd) * 1000));
  $('#lff').hidden = !(play.on && p.phase === 'chute');
  drawChase(p, now);
  moveCursor();
}
// Under the parachute the rocket hangs from its nose end, pointing at the canopy. Right after
// ejection it swings from its flight attitude to hanging, then rocks a little and settles.
function hangAngle(p) {
  const dep = fr.metrics.deploy; if (!dep) return p.chuteAng;
  const age = Math.max(0, play.t - dep.t);
  const th0 = sAt(fr, dep.t - 0.01).th;
  let diff = p.chuteAng - th0; diff = ((diff % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI;
  const k = Math.min(1, age / 1.2), ease = k * k * (3 - 2 * k);
  const swing = age > 0.6 ? 0.25 * Math.sin(2.6 * (age - 0.6)) * Math.exp(-(age - 0.6) / 4) : 0;
  return th0 + diff * ease + swing * ease;
}
function windTilt(p) { // canopy leans downwind while it is still catching up with the air
  return Math.max(-0.6, Math.min(0.6, (p.wind - 0) * 0.02));
}
function drawChase(p, now) {
  const dpr = window.devicePixelRatio || 1, W = chv.clientWidth, H = chv.clientHeight;
  if (chv.width !== Math.round(W * dpr)) { chv.width = Math.round(W * dpr); chv.height = Math.round(H * dpr); }
  const g2 = cc; g2.setTransform(dpr, 0, 0, dpr, 0, 0);
  g2.fillStyle = '#0f2330'; g2.fillRect(0, 0, W, H);
  const d = fr.d, cx = W / 2, cy = H / 2 + 6;
  const flying = p.phase === 'free' || p.phase === 'tip';
  const mm = fr.metrics;
  if (mm.impact && play.t >= mm.impact.t) {
    g2.fillStyle = '#3b2a17'; g2.fillRect(0, H * 0.62, W, H * 0.38);
    paintRocket(g2, rocketShape(g2, d, H * 0.6, COLS), cx, H * 0.62 - H * 0.18, p.th, 0, 0, false);
    g2.fillStyle = '#ff8a80'; g2.font = '700 18px "Barlow Condensed",sans-serif'; g2.textAlign = 'left';
    g2.fillText('IMPACT', 10, H - 26); g2.fillStyle = '#cfe3ee'; g2.font = '500 11.5px "IBM Plex Sans",sans-serif';
    g2.fillText(`${mm.impact.v.toFixed(0)} m/s · ${mm.impact.energy.toFixed(0)} J`, 10, H - 10);
    return;
  }
  // relative airflow: the air comes from the direction of motion (angle γ = θ − α from vertical)
  const gam = flying ? p.th - p.alpha : p.phase === 'chute' ? 0 : d.launch.angleDeg / R2D;
  const spd = flying ? p.v : p.phase === 'chute' ? 5 : 0;
  g2.save(); g2.translate(cx, cy); g2.rotate(gam);
  g2.strokeStyle = 'rgba(160,205,230,.35)'; g2.lineWidth = 1.2; g2.setLineDash([10, 12]);
  g2.lineDashOffset = reduce ? 0 : -((now / 1000) * (20 + spd * 2.2)) % 22;
  for (let k = -6; k <= 6; k++) { g2.beginPath(); g2.moveTo(k * 20, -H); g2.lineTo(k * 20, H); g2.stroke(); }
  g2.setLineDash([]); g2.restore();
  const sh = rocketShape(g2, d, H * 0.72, COLS);
  const xcp = E.barrowman(d).xcp, cgA = xcp - p.sm * d.body.diameter;
  if (p.phase === 'chute') {
    const m = fr.metrics, ang = p.chuteAng;
    const size = W * 0.13, op = Math.min(Math.max(p.open, 0.04), 1), reach = size * 1.6 + (1 - op) * size * 1.2, Lr = H * 0.3;
    const off = (reach + size * Math.sqrt(op) * (1.6 - 0.6 * op) - Lr) / 2; // centre the canopy-and-rocket pair in the frame
    const rx = cx - Math.sin(ang) * off, ry = cy + Math.cos(ang) * off;
    paintChute(g2, rx, ry, ang, size, p.torn ? '#d7261e' : '#ff6a13', p.open, p.torn, 'rgba(207,227,238,.7)');
    paintRocket(g2, rocketShape(g2, d, Lr, COLS), rx, ry, hangAngle(p), 0, 0, false);
    g2.font = '600 15px "Barlow Condensed",sans-serif'; g2.textAlign = 'left'; g2.fillStyle = p.torn ? '#ff8a80' : '#ffb347';
    const opening = p.open < 0.99 && !p.torn;
    g2.fillText(p.torn ? 'CHUTE TORN' : opening ? `OPENING ${(p.open * 100).toFixed(0)} %` : 'CHUTE OPEN', 10, H - 26);
    g2.fillStyle = '#cfe3ee'; g2.font = '500 11.5px "IBM Plex Sans",sans-serif';
    g2.fillText(W > 200 ? `${p.vz > 1 ? 'climbing' : 'falling'} at ${p.vRel.toFixed(1)} m/s · peak shock ${m.shock.F.toFixed(0)} N` : `${p.vRel.toFixed(1)} m/s`, 10, H - 10);
    return;
  }
  paintRocket(g2, sh, cx, cy, p.th, cgA * sh.k, p.T > 0 ? p.T / M.maxThrust : 0, false);
  // CG and CP on the axis
  const ax = (a) => [cx + Math.sin(p.th) * (cgA - a) * sh.k, cy - Math.cos(p.th) * (cgA - a) * sh.k];
  const [gx, gy] = ax(cgA), [px, py] = ax(xcp);
  g2.beginPath(); g2.arc(gx, gy, 6, 0, 7); g2.fillStyle = '#fff'; g2.fill(); g2.strokeStyle = '#1d1a15'; g2.lineWidth = 1.5; g2.stroke();
  g2.fillStyle = '#1d1a15'; for (const a0 of [0, Math.PI]) { g2.beginPath(); g2.moveTo(gx, gy); g2.arc(gx, gy, 6, a0 + p.th, a0 + p.th + Math.PI / 2); g2.fill(); }
  g2.beginPath(); g2.arc(px, py, 5, 0, 7); g2.fillStyle = '#ff3b2f'; g2.fill(); g2.strokeStyle = '#fff'; g2.stroke();
  if (flying) {
    // direction of flight relative to the air, and the angle of attack between it and the body axis
    const R = H * 0.42; g2.strokeStyle = '#7fd0ff'; g2.lineWidth = 2;
    const ex = cx + Math.sin(gam) * R, ey = cy - Math.cos(gam) * R;
    g2.beginPath(); g2.moveTo(cx, cy); g2.lineTo(ex, ey); g2.stroke();
    g2.beginPath(); g2.moveTo(ex, ey); g2.lineTo(ex - Math.sin(gam - 0.4) * 9, ey + Math.cos(gam - 0.4) * 9); g2.lineTo(ex - Math.sin(gam + 0.4) * 9, ey + Math.cos(gam + 0.4) * 9); g2.closePath(); g2.fillStyle = '#7fd0ff'; g2.fill();
    g2.strokeStyle = '#ffb347'; g2.lineWidth = 2; g2.beginPath();
    const a1 = gam - Math.PI / 2, a2 = p.th - Math.PI / 2;
    g2.arc(cx, cy, R * 0.6, Math.min(a1, a2), Math.max(a1, a2)); g2.stroke();
  }
  g2.font = '600 15px "Barlow Condensed",sans-serif'; g2.textAlign = 'left'; g2.fillStyle = '#ffb347';
  g2.fillText(flying ? `α ${(p.alpha * R2D).toFixed(1)}°` : p.phase === 'pad' ? 'ready' : 'on the rail', 10, H - 26);
  g2.fillStyle = '#cfe3ee'; g2.font = '500 11.5px "IBM Plex Sans",sans-serif';
  g2.fillText(W > 200 ? `tilt ${wrapDeg(p.th).toFixed(1)}° · margin ${p.sm.toFixed(2)} cal` : `tilt ${wrapDeg(p.th).toFixed(1)}°`, 10, H - 10);
  g2.textAlign = 'right'; g2.fillStyle = '#7fd0ff'; if (flying && W > 200) g2.fillText('flight path', W - 10, H - 10);
}
function frameLoop(ts) {
  if (fr && !$('#launch').hidden) {
    if (play.on) {
      const tEnd = fr.series.t[fr.series.t.length - 1];
      const p = sAt(fr, play.t); const ff = p.phase === 'chute' ? 10 : 1;
      play.t += (Math.min(ts - play.last, 60) / 1000) * play.speed * ff;
      if (play.t >= tEnd) { play.t = tEnd; setPlaying(false); }
    }
    drawLaunch(ts);
  }
  play.last = ts; requestAnimationFrame(frameLoop);
}
function setPlaying(on) { play.on = on; $('#lplay').textContent = on ? '❚❚' : '▶'; $('#lplay').setAttribute('aria-label', on ? 'Pause' : 'Play'); }
$('#lplay').addEventListener('click', () => { if (!fr) return; const tEnd = fr.series.t[fr.series.t.length - 1]; if (play.t >= tEnd) play.t = 0; setPlaying(!play.on); });
$('#lrestart').addEventListener('click', () => { play.t = 0; drawLaunch(); });
$('#lscrub').addEventListener('input', (e) => { if (!fr) return; play.t = (e.target.value / 1000) * fr.series.t[fr.series.t.length - 1]; drawLaunch(); });
$('#lspeed').addEventListener('change', (e) => { play.speed = parseFloat(e.target.value); });
$('#lfollow').addEventListener('click', (e) => { simUI.follow = !simUI.follow; e.target.setAttribute('aria-pressed', simUI.follow); drawLaunch(); });
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || $('#launch').hidden || /INPUT|SELECT|TEXTAREA|BUTTON/.test(document.activeElement.tagName)) return;
  e.preventDefault(); $('#lplay').click();
});
new ResizeObserver(() => drawLaunch()).observe(lv);
$('#watchBtn').addEventListener('click', () => { showView('launch'); play.t = 0; setPlaying(true); window.scrollTo({ top: 0, behavior: 'smooth' }); });

// ============================================================ views, sharing
function showView(v) {
  document.querySelectorAll('.views button[data-view]').forEach((x) => x.setAttribute('aria-selected', x.dataset.view === v));
  for (const id of ['designer', 'launch', 'physics']) $('#' + id).hidden = id !== v;
  if (v === 'designer') requestAnimationFrame(() => { drawCharts(); drawView(); });
  if (v === 'launch') { renderLaunchControls(); if (simDirty || !fr) runSim(); else requestAnimationFrame(() => { drawAlphaChart(); drawLaunch(); }); }
}
document.querySelector('.views').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-view]'); if (!b) return; showView(b.dataset.view);
});
const dlg = $('#dlg');
$('#shareBtn').addEventListener('click', () => { $('#code').value = E.encodeDesign({ design: state.design, motorKey: state.motorKey, customEng: state.motorKey === 'custom' ? state.customEng : null }); $('#dlgMsg').textContent = ''; dlg.hidden = false; $('#code').select(); });
$('#dlgClose').addEventListener('click', () => { dlg.hidden = true; });
dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.hidden = true; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') dlg.hidden = true; });
$('#dlgCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#code').value); $('#dlgMsg').textContent = 'Copied.'; } catch (e) { $('#code').select(); $('#dlgMsg').textContent = 'Select the code and copy it with Ctrl+C.'; } });
$('#dlgLoad').addEventListener('click', () => {
  try {
    const o = E.decodeDesign($('#code').value.trim());
    if (!o.design || !o.design.nose) throw new Error('bad');
    state.design = withDefaults(o.design);
    state.customEng = o.customEng || state.customEng; state.motorKey = o.motorKey in LIB || (o.motorKey === 'custom' && state.customEng) ? o.motorKey : 'generic_f20_demo';
    dlg.hidden = true; renderControls(); schedule();
  } catch (e) { $('#dlgMsg').textContent = 'That code could not be read.'; }
});

// ============================================================ start
renderTabs(); renderControls(); run(); requestAnimationFrame(spin); requestAnimationFrame(frameLoop);
}
