import type { EligibilityRules } from '@tnp/shared';
import { GENDER_LABEL } from '@/features/profile/labels';

const two = (n: number) => n.toFixed(2);

/** The rules in words, one per line, e.g. "CGPA 7.00 or more". Empty when anyone may apply. */
export function ruleLines(r: EligibilityRules, departmentCode: (id: string) => string): string[] {
  const lines: string[] = [];
  if (r.minCgpa !== undefined) lines.push(`CGPA ${two(r.minCgpa)} or more`);
  if (r.minTenthPct !== undefined) lines.push(`10th: ${r.minTenthPct}% or more`);
  if (r.minTwelfthPct !== undefined) lines.push(`12th: ${r.minTwelfthPct}% or more`);
  if (r.minDiplomaPct !== undefined) lines.push(`Diploma: ${r.minDiplomaPct}% or more`);
  if (r.maxActiveBacklogs !== undefined)
    lines.push(
      r.maxActiveBacklogs === 0
        ? 'No active backlogs'
        : `At most ${r.maxActiveBacklogs} active backlogs`,
    );
  if (r.maxTotalBacklogs !== undefined)
    lines.push(
      r.maxTotalBacklogs === 0
        ? 'No backlogs ever'
        : `At most ${r.maxTotalBacklogs} backlogs in total`,
    );
  if (r.maxGapYears !== undefined)
    lines.push(r.maxGapYears === 0 ? 'No gap years' : `At most ${r.maxGapYears} gap years`);
  if (r.allowedDepartmentIds)
    lines.push(`Departments: ${r.allowedDepartmentIds.map(departmentCode).join(', ')}`);
  if (r.graduationYears) lines.push(`Batch: ${r.graduationYears.join(', ')}`);
  if (r.genders) lines.push(`Open to: ${r.genders.map((g) => GENDER_LABEL[g]).join(', ')}`);
  return lines;
}
