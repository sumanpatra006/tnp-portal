import { describe, expect, it } from 'vitest';
import { COLUMNS, GATES, stageAt, TRAVEL } from './procession';

describe('procession', () => {
  it('counts the gates a column has passed', () => {
    expect(stageAt(0)).toBe(0);
    expect(stageAt(GATES[0].x)).toBe(0);
    expect(stageAt(0.31)).toBe(2);
    expect(stageAt(0.95)).toBe(5);
  });

  it('ends inside the field with every stage from verified to placed present', () => {
    for (const { x } of COLUMNS) {
      expect(x).toBeGreaterThan(0.3);
      expect(x).toBeLessThan(1);
    }
    expect(new Set(COLUMNS.map(({ x }) => stageAt(x)))).toEqual(new Set([2, 3, 4, 5]));
  });

  it('starts with no one past the first gates', () => {
    for (const { x } of COLUMNS) expect(stageAt(x - TRAVEL)).toBeLessThanOrEqual(2);
  });
});
