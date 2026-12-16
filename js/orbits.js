// Iridium: six orbits with eleven satellites each, on circular orbits. Nodes
// and phases are those of https://github.com/kle73/data_circulation.

const RAD = Math.PI / 180;
export const EARTH = 6371;              // km
export const RADIUS = EARTH + 780;      // km
export const SATS = 11;
export const STEP = 360 / SATS;
const TILT = 86.4 * RAD;

// From the left of the seam to its right: ascending node and phase in degrees.
export const ORBITS = [
  [337.2574, 19.0909 - STEP], [8.9645, 0], [40.5808, 3.8182],
  [71.9899, 7.6364], [103.6204, 11.4545], [135.3832, 15.2727],
];

// Position in units of the orbit radius. `deg` counts along the orbit from
// the northbound equator crossing.
export function position(orbit, deg) {
  const u = deg * RAD, n = ORBITS[orbit][0] * RAD;
  const a = Math.cos(u), b = Math.sin(u);
  return [
    a * Math.cos(n) - b * Math.cos(TILT) * Math.sin(n),
    a * Math.sin(n) + b * Math.cos(TILT) * Math.cos(n),
    b * Math.sin(TILT),
  ];
}

// Length in km of the link from an orbit to the next one, for a row at `deg`.
export function linkLength(orbit, deg) {
  const a = position(orbit, deg + ORBITS[orbit][1]);
  const b = position(orbit + 1, deg + ORBITS[orbit + 1][1]);
  return RADIUS * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
