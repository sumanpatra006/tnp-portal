// The hero's synthetic batch. Positions are fractions of the field's width.

export const GATES = [
  { label: 'Profile', x: 0.1 },
  { label: 'Verified', x: 0.3 },
  { label: 'Applied', x: 0.5 },
  { label: 'Shortlisted', x: 0.7 },
  { label: 'Placed', x: 0.9 },
] as const;

export const LANES = 4;

/** How far every column walks over the whole scroll. */
export const TRAVEL = 0.6;

/** 40 students in four lanes, at the positions the procession ends on. Deterministic, so server and client agree. */
export const COLUMNS = Array.from({ length: 40 }, (_, i) => {
  const lane = i % LANES;
  const file = Math.floor(i / LANES);
  const jitter = (((i * 37) % 11) - 5) * 0.0024;
  return { lane, x: 0.36 + file * 0.064 + (lane % 2) * 0.016 + jitter };
});

/** Gates passed at position `x`: 0–1 is a draft profile, 2 verified, 3 applied, 4 shortlisted, 5 placed. */
export function stageAt(x: number) {
  return GATES.filter((gate) => gate.x < x).length;
}
