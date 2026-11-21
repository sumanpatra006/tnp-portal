'use client';

import type { StudentProfileDto } from '@tnp/shared';
import { Button, Tag } from '@tnp/ui';
import { LockIcon, PencilIcon, PlusIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { useRemoveItem } from '../api';
import { resultName, SECTION } from '../labels';
import { ConfirmRemove } from './confirm-remove';
import { Section } from './section';

type Academic = StudentProfileDto['academics'][number];

// The form (and the form libraries) load when a student first opens it.
const AcademicForm = dynamic(() => import('./academic-form').then((m) => m.AcademicForm));

const scoreText = (a: Academic) =>
  a.scoreType === 'PERCENTAGE' ? `${a.score.toFixed(2)}%` : `${a.score.toFixed(2)} ${a.scoreType}`;

export function AcademicsSection({ profile }: { profile: StudentProfileDto }) {
  const locked = profile.verificationStatus === 'VERIFIED';
  const [editing, setEditing] = useState<string | null>(null);
  const remove = useRemoveItem('academics');
  const rows = profile.academics;

  return (
    <Section
      id={SECTION.academics}
      title="Academics"
      description="Your 10th, 12th or diploma, and every semester result so far."
      aside={
        locked && (
          <Tag>
            <LockIcon aria-hidden className="size-3.5" />
            Verified
          </Tag>
        )
      }
    >
      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-sheet border border-line">
          <table className="w-full type-body-dense">
            <caption className="sr-only">Academic results</caption>
            <thead className="bg-muted text-left">
              <tr>
                <th scope="col" className="h-10 px-3 type-label">
                  Result
                </th>
                <th scope="col" className="h-10 px-3 text-right type-label">
                  Score
                </th>
                <th scope="col" className="h-10 px-3 text-right type-label">
                  Year
                </th>
                <th scope="col" className="hidden h-10 px-3 type-label sm:table-cell">
                  Board
                </th>
                {!locked && (
                  <th scope="col" className="h-10 px-1">
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className="border-t border-line">
                  <th scope="row" className="h-12 px-3 text-left font-normal text-ink">
                    {resultName(a)}
                  </th>
                  <td className="h-12 px-3 text-right tabular-nums">{scoreText(a)}</td>
                  <td className="h-12 px-3 text-right tabular-nums">{a.passingYear}</td>
                  <td className="hidden h-12 px-3 text-ink-muted sm:table-cell">{a.board}</td>
                  {!locked && (
                    <td className="h-12 px-1 text-right whitespace-nowrap">
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={PencilIcon}
                        aria-label={`Edit ${resultName(a)}`}
                        onClick={() => setEditing(a.id)}
                      />
                      <ConfirmRemove
                        name={resultName(a)}
                        disabled={remove.isPending}
                        onConfirm={() => remove.mutate(a.id)}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {remove.isError && <FormAlert>{errorMessage(remove.error)}</FormAlert>}
      {editing && (
        <AcademicForm
          key={editing}
          record={rows.find((a) => a.id === editing)}
          onDone={() => setEditing(null)}
        />
      )}
      {!locked && !editing && (
        <Button
          variant="ghost"
          icon={PlusIcon}
          className="self-start"
          onClick={() => setEditing('new')}
        >
          Add a result
        </Button>
      )}
    </Section>
  );
}
