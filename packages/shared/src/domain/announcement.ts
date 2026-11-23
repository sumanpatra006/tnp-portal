/** Who an announcement is for. A list left out or empty puts no limit on that field. */
export type Audience = { departmentIds?: string[]; graduationYears?: number[] };

export const isEveryone = (audience: Audience) =>
  !audience.departmentIds?.length && !audience.graduationYears?.length;

/** Pure: whether the announcement is for this student (both lists, where given, must match). */
export function matchesAudience(
  audience: Audience,
  student: { departmentId: string; graduationYear: number },
): boolean {
  const departments = audience.departmentIds;
  const years = audience.graduationYears;
  if (departments?.length && !departments.includes(student.departmentId)) return false;
  if (years?.length && !years.includes(student.graduationYear)) return false;
  return true;
}

/** Pure: whether the announcement is still shown at `now`. */
export const isCurrent = (a: { expiresAt: Date | string | null }, now: Date) =>
  a.expiresAt === null || new Date(a.expiresAt) > now;
