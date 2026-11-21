'use client';

import type { profileFieldsSchema, UpdateProfileInput } from '@tnp/shared';
import { Field, Input, type InputProps } from '@tnp/ui';
import { useState, type ReactNode } from 'react';
import type { Autosave } from '../hooks';

type ProfileField = keyof UpdateProfileInput;
type Parse = (text: string) => { value: unknown } | { error: string };

/** Text as typed → the value the API takes. Empty means "clear" for optional fields. */
export const parse = {
  text: ((t) => ({ value: t.trim() === '' ? null : t.trim() })) satisfies Parse,
  decimal: ((t) => {
    if (t.trim() === '') return { value: null };
    const n = Number(t);
    return Number.isNaN(n) ? { error: 'Enter a number, like 8.42.' } : { value: n };
  }) satisfies Parse,
  count: ((t) => {
    const n = Number(t);
    return t.trim() === '' || !Number.isInteger(n)
      ? { error: 'Enter a whole number, like 0.' }
      : { value: n };
  }) satisfies Parse,
};

// The shared schemas (and zod) load after the page has rendered, keeping them off first load.
// Until they arrive the server's own checks still apply.
let schema: typeof profileFieldsSchema | undefined;
if (typeof window !== 'undefined') {
  void import('@tnp/shared').then((m) => (schema = m.profileFieldsSchema));
}

const firstIssue = (field: ProfileField, value: unknown) => {
  const result = schema?.shape[field].safeParse(value);
  return !result || result.success
    ? undefined
    : (result.error.issues[0]?.message ?? 'Check this value.');
};

/** An input that checks itself with the shared schema and autosaves when valid. */
export function AutoInput({
  field,
  label,
  hint,
  initial,
  read = parse.text,
  autosave,
  ...input
}: Omit<InputProps, 'defaultValue' | 'onChange' | 'onBlur'> & {
  field: ProfileField;
  label: ReactNode;
  hint?: ReactNode;
  initial: string;
  read?: Parse;
  autosave: Autosave;
}) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState<string>();

  return (
    <Field label={label} hint={hint} error={error ?? autosave.fieldErrors[field]}>
      <Input
        {...input}
        value={text}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          const parsed = read(next);
          const problem = 'error' in parsed ? parsed.error : firstIssue(field, parsed.value);
          setError(problem);
          if (!problem && 'value' in parsed) {
            autosave.queue(field, parsed.value as UpdateProfileInput[typeof field]);
          }
        }}
        onBlur={() => void autosave.flush()}
      />
    </Field>
  );
}
