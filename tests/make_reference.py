"""Generate reference flights with solidprop-sizer's independent 1-DOF simulator.

RocketCraft is run with the same assumptions (vertical rail, constant Cd) and must agree.
Usage: python3 tests/make_reference.py /path/to/solidprop-sizer
"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(sys.argv[1]) / "src"))
from solidprop.motor_data import load_eng
from solidprop.flight import RocketSpec, simulate_ascent

here = Path(__file__).resolve().parent.parent
cases = []
for motor in ["klima_d9_manufacturer_2014.eng", "klima_d9_holger_2026.eng"]:
    curve = load_eng(here / "motors" / motor)
    for m_dry, cd, dia in [(0.091, 0.45, 0.0416), (0.060, 0.30, 0.0416), (0.150, 0.75, 0.05)]:
        r = simulate_ascent(curve, RocketSpec(m_dry=m_dry, diameter=dia, cd=cd, rail_length=1.0), dt=0.0002)
        cases.append(dict(motor=motor, m_dry=m_dry, cd=cd, diameter=dia,
                          apogee=r.apogee, t_apogee=r.t_apogee, max_velocity=r.max_velocity,
                          rail_exit_velocity=r.rail_exit_velocity))
(here / "tests" / "reference_solidprop.json").write_text(json.dumps(cases, indent=1))
print(json.dumps(cases, indent=1))
