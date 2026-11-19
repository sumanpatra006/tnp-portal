import { describe, expect, it } from 'vitest';
import { APPLICATION_STATUSES, OFFER_STATUSES } from '../statuses.js';
import { STAGES, stageFromApplicationStatus } from './stage.js';

describe('stageFromApplicationStatus', () => {
  it.each([
    ['APPLIED', 'applied'],
    ['SHORTLISTED', 'shortlisted'],
    ['IN_ROUNDS', 'shortlisted'],
    ['SELECTED', 'selected'],
    ['REJECTED', 'not_selected'],
    ['WITHDRAWN', 'withdrawn'],
  ] as const)('%s -> %s', (status, stage) => {
    expect(stageFromApplicationStatus(status)).toBe(stage);
  });

  it('is placed only when a selected application has an accepted offer', () => {
    expect(stageFromApplicationStatus('SELECTED', 'ACCEPTED')).toBe('placed');
    for (const offer of OFFER_STATUSES.filter((o) => o !== 'ACCEPTED')) {
      expect(stageFromApplicationStatus('SELECTED', offer)).toBe('selected');
    }
    for (const status of APPLICATION_STATUSES.filter((s) => s !== 'SELECTED')) {
      expect(stageFromApplicationStatus(status, 'ACCEPTED')).not.toBe('placed');
    }
  });

  it('always returns a known stage', () => {
    for (const status of APPLICATION_STATUSES) {
      for (const offer of [undefined, ...OFFER_STATUSES]) {
        expect(STAGES).toContain(stageFromApplicationStatus(status, offer));
      }
    }
  });
});
