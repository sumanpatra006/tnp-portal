import { CircleAlertIcon, CircleCheckIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/** A form-level message: errors are announced at once, confirmations politely. */
export function FormAlert({
  tone = 'error',
  children,
}: {
  tone?: 'error' | 'success';
  children: ReactNode;
}) {
  const error = tone === 'error';
  const Icon = error ? CircleAlertIcon : CircleCheckIcon;
  return (
    <div
      role={error ? 'alert' : 'status'}
      className={`flex gap-2 rounded-control border px-3 py-2.5 type-body-dense ${
        error ? 'border-danger text-danger' : 'border-line text-ink'
      }`}
    >
      <Icon aria-hidden className={`mt-0.5 size-4 shrink-0 ${error ? '' : 'text-success'}`} />
      <div>{children}</div>
    </div>
  );
}
