'use client';

import type { InstitutionSettings } from '@tnp/shared';
import { Field, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@tnp/ui';
import { ArrowRightIcon } from 'lucide-react';
import { useState } from 'react';
import { useUpdateInstitution } from '../../api';
import { StepActions, type StepProps } from '../step-actions';

/** Common CGPA scales; a college already on another scale keeps it in the list. */
const SCALES = ['10', '5', '4'];

const ZONES = Intl.supportedValuesOf('timeZone');

/** Prisma returns a Decimal like "10" or "4.00"; the select offers "10", "5" and "4". */
const shortScale = (scale: string) => String(Number(scale));

export function AcademicsStep({
  institution,
  next,
  skip,
  moving,
}: StepProps & { institution: InstitutionSettings }) {
  const update = useUpdateInstitution();
  const [cgpaScale, setCgpaScale] = useState(shortScale(institution.cgpaScale));
  const [timezone, setTimezone] = useState(institution.timezone);
  const scales = SCALES.includes(cgpaScale) ? SCALES : [cgpaScale, ...SCALES];

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        void (async () => {
          const changed =
            cgpaScale !== shortScale(institution.cgpaScale) || timezone !== institution.timezone;
          if (changed) await update.mutateAsync({ cgpaScale, timezone });
          await next();
        })();
      }}
    >
      <p className="max-w-measure type-body text-ink-muted">
        Grades are read on this scale, and dates and deadlines are shown in this time zone.
      </p>
      <Field label="CGPA scale" hint="The highest CGPA a student can get.">
        <Select value={cgpaScale} onValueChange={setCgpaScale}>
          <SelectTrigger className="sm:max-w-60">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {scales.map((scale) => (
              <SelectItem key={scale} value={scale}>
                Out of {scale}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Time zone">
        <Select value={timezone} onValueChange={setTimezone}>
          <SelectTrigger className="sm:max-w-80">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-h-80">
            {ZONES.map((zone) => (
              <SelectItem key={zone} value={zone}>
                {zone.replaceAll('_', ' ')}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <StepActions icon={ArrowRightIcon} skip={skip} moving={moving} saving={update.isPending} />
    </form>
  );
}
