import { describe, expect, it } from 'vitest';
import { COMPANY_EMAIL_TEMPLATES, mergeFields, unknownMergeFields } from './company-email.js';

const values = { companyName: 'Acme Systems', driveTitle: 'Campus hiring 2027' };

describe('mergeFields', () => {
  it('fills every occurrence of each field', () => {
    expect(mergeFields('{companyName} / {driveTitle} / {companyName}', values)).toBe(
      'Acme Systems / Campus hiring 2027 / Acme Systems',
    );
  });

  it('leaves other text, and braces that are not fields, alone', () => {
    expect(mergeFields('Hello {other}, { companyName } {}', values)).toBe(
      'Hello {other}, { companyName } {}',
    );
  });

  it('does not read merged values as fields again', () => {
    expect(mergeFields('{companyName}', { ...values, companyName: '{driveTitle}' })).toBe(
      '{driveTitle}',
    );
  });
});

describe('unknownMergeFields', () => {
  it('names placeholders that are not merge fields, once each', () => {
    expect(unknownMergeFields('{companyName} {contactName} {contactName} {nope}')).toEqual([
      'contactName',
      'nope',
    ]);
    expect(unknownMergeFields('{companyName} and {driveTitle}')).toEqual([]);
  });
});

describe('starter templates', () => {
  it.each(COMPANY_EMAIL_TEMPLATES)('$id uses only real merge fields', (t) => {
    expect(unknownMergeFields(t.subject)).toEqual([]);
    expect(unknownMergeFields(t.body)).toEqual([]);
    expect(t.subject).not.toMatch(/[\r\n]/);
  });
});
