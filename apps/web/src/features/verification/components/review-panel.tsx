'use client';

import type { StudentProfileDto } from '@tnp/shared';
import {
  ArchAvatar,
  Button,
  ErrorState,
  Input,
  Skeleton,
  StatusTag,
  Tag,
  Textarea,
  toast,
} from '@tnp/ui';
import { CheckIcon, MessageSquareReplyIcon, ShieldCheckIcon, XIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { useFileUrl } from '@/features/profile/api';
import {
  DOC_LABEL,
  formatDay,
  GENDER_LABEL,
  resultName,
  STATUS_LABEL,
} from '@/features/profile/labels';
import { ApiError } from '@/lib/api';
import { useRequestChanges, useReviewDocument, useStudent, useVerifyStudent } from '../api';
import { isTyping } from '../shortcuts';

type Doc = StudentProfileDto['documents'][number];

const problemOf = (error: unknown) =>
  error instanceof ApiError ? error.message : errorMessage(error);

/** The file itself, from a short-lived link: PDFs in a frame, images inline. */
function Viewer({ doc }: { doc: Doc }) {
  const url = useFileUrl(doc.storageKey);
  if (url.isPending) return <Skeleton className="h-72 w-full" />;
  if (url.isError)
    return <FormAlert>The file could not be opened. {errorMessage(url.error)}</FormAlert>;
  return doc.mimeType === 'application/pdf' ? (
    <iframe
      src={url.data}
      title={`${DOC_LABEL[doc.type]}, ${doc.fileName}`}
      className="h-80 w-full rounded-control border border-line bg-surface"
    />
  ) : (
    <img
      src={url.data}
      alt={`${DOC_LABEL[doc.type]}, ${doc.fileName}`}
      className="max-h-80 w-full rounded-control border border-line object-contain"
    />
  );
}

function DocumentReview({
  studentId,
  doc,
  current,
  rejecting,
  onRejecting,
}: {
  studentId: string;
  doc: Doc;
  /** The pending document the A and R keys act on. */
  current: boolean;
  rejecting: boolean;
  onRejecting: (on: boolean) => void;
}) {
  const review = useReviewDocument();
  const [reason, setReason] = useState('');
  const reasonRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (rejecting) reasonRef.current?.focus();
  }, [rejecting]);

  const name = `${DOC_LABEL[doc.type]}${doc.semester ? ` ${doc.semester}` : ''}`;
  return (
    <li
      className="flex flex-col gap-3 rounded-sheet border border-line bg-surface p-3 aria-[current=true]:border-stroke"
      aria-current={current || undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="type-label text-ink">{name}</span>
        {doc.status === 'PENDING' ? (
          <Tag>{current ? 'Next to review' : 'Waiting for review'}</Tag>
        ) : (
          <Tag>{doc.status === 'VERIFIED' ? 'Verified' : 'Rejected'}</Tag>
        )}
      </div>
      <Viewer doc={doc} />
      {doc.status === 'REJECTED' && doc.rejectionReason && (
        <p className="type-body-dense text-ink-muted">Reason: {doc.rejectionReason}</p>
      )}
      {doc.status === 'PENDING' &&
        (rejecting ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!reason.trim()) return;
              review.mutate(
                { studentId, docId: doc.id, reason: reason.trim() },
                { onSuccess: () => onRejecting(false) },
              );
            }}
          >
            <label htmlFor={`reason-${doc.id}`} className="type-label text-ink">
              Why is it rejected? The student sees this.
            </label>
            <Input
              id={`reason-${doc.id}`}
              ref={reasonRef}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              onKeyDown={(event) => event.key === 'Escape' && onRejecting(false)}
            />
            <div className="flex gap-2">
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                icon={XIcon}
                loading={review.isPending}
              >
                Reject document
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => onRejecting(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={CheckIcon}
              loading={review.isPending}
              onClick={() => review.mutate({ studentId, docId: doc.id })}
              aria-keyshortcuts={current ? 'A' : undefined}
            >
              Approve<span className="sr-only"> {name}</span>
              {current && (
                <kbd aria-hidden className="ml-1 text-xs opacity-70">
                  A
                </kbd>
              )}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onRejecting(true)}
              aria-keyshortcuts={current ? 'R' : undefined}
            >
              Reject<span className="sr-only"> {name}</span>
              {current && (
                <kbd aria-hidden className="ml-1 text-xs opacity-70">
                  R
                </kbd>
              )}
            </Button>
          </div>
        ))}
      {review.isError && <FormAlert>{problemOf(review.error)}</FormAlert>}
    </li>
  );
}

function Summary({ p }: { p: StudentProfileDto }) {
  const photo = useFileUrl(p.photoKey);
  const facts: [string, string][] = [
    ['CGPA', p.cgpa?.toFixed(2) ?? 'Not given'],
    ['Backlogs (active / total)', `${p.activeBacklogs} / ${p.totalBacklogs}`],
    ['Gap years', String(p.gapYears)],
    ['Gender', p.gender ? GENDER_LABEL[p.gender] : 'Not given'],
    ['Date of birth', formatDay(p.dateOfBirth) || 'Not given'],
  ];
  return (
    <>
      <div className="flex items-center gap-3">
        <ArchAvatar name={p.name} src={photo.data} size={48} />
        <div className="flex min-w-0 flex-col">
          <h2 id="review-title" className="type-title text-ink">
            {p.name}
          </h2>
          <p className="type-body-dense text-ink-muted tabular-nums">
            {p.regNo} · {p.department.code} · {p.graduationYear}
          </p>
        </div>
      </div>
      <StatusTag
        stage={p.verificationStatus === 'VERIFIED' ? 'verified' : 'draft'}
        className="self-start"
      >
        {STATUS_LABEL[p.verificationStatus]}
      </StatusTag>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 type-body-dense">
        {facts.map(([term, value]) => (
          <div key={term}>
            <dt className="text-ink-muted">{term}</dt>
            <dd className="text-ink tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {p.academics.length > 0 && (
        <table className="w-full type-body-dense">
          <caption className="sr-only">Academic results</caption>
          <tbody>
            {p.academics.map((a) => (
              <tr key={a.id} className="border-t border-line">
                <th scope="row" className="h-9 text-left font-normal text-ink">
                  {resultName(a)}
                </th>
                <td className="h-9 text-right tabular-nums">
                  {a.scoreType === 'PERCENTAGE'
                    ? `${a.score.toFixed(2)}%`
                    : `${a.score.toFixed(2)} ${a.scoreType}`}
                </td>
                <td className="h-9 pl-3 text-right text-ink-muted tabular-nums">{a.passingYear}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

/**
 * One student's review: summary, every document with its viewer, and the decision.
 * Keys while open: A approves and R rejects the next pending document, V verifies the profile.
 */
export function ReviewPanel({
  id,
  onClose,
  onDecided,
}: {
  id: string;
  onClose: () => void;
  /** After verify or request changes: the screen moves on to the next student. */
  onDecided: () => void;
}) {
  const student = useStudent(id);
  const verify = useVerifyStudent();
  const review = useReviewDocument();
  const sendBack = useRequestChanges();
  const [rejectingId, setRejectingId] = useState<string>();
  const [commenting, setCommenting] = useState(false);
  const [comment, setComment] = useState('');

  const p = student.data;
  const pending = p?.documents.find((d) => d.status === 'PENDING');
  const canDecide = p?.verificationStatus === 'SUBMITTED';

  /** Announces the decision, then hands over to the next student. */
  const decided = (message: string) => () => {
    toast.success(message);
    onDecided();
  };

  const verifyNow = () => {
    if (!p || !canDecide || verify.isPending) return;
    verify.mutate(p.id, { onSuccess: decided(`Verified ${p.name}.`) });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event)) return;
      const key = event.key.toLowerCase();
      if (key === 'v') {
        event.preventDefault();
        verifyNow();
      } else if (key === 'a' && pending && p && !review.isPending) {
        event.preventDefault();
        review.mutate({ studentId: p.id, docId: pending.id });
      } else if (key === 'r' && pending) {
        event.preventDefault();
        setRejectingId(pending.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <aside
      aria-labelledby="review-title"
      className="flex flex-col gap-4 bg-muted p-4 max-lg:fixed max-lg:inset-x-0 max-lg:top-14 max-lg:bottom-0 max-lg:z-30 max-lg:overflow-y-auto lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:rounded-sheet lg:border lg:border-line"
    >
      <div className="flex justify-end">
        <Button variant="ghost" size="sm" icon={XIcon} onClick={onClose}>
          Close<span className="sr-only"> the review</span>
        </Button>
      </div>
      {student.isPending ? (
        <div className="flex flex-col gap-3" aria-busy>
          <Skeleton className="h-12 w-2/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : student.isError || !p ? (
        <ErrorState
          title="This student could not be loaded"
          description={errorMessage(student.error)}
          action={
            <Button variant="secondary" onClick={() => void student.refetch()}>
              Try again
            </Button>
          }
        />
      ) : (
        <>
          <Summary p={p} />
          <section aria-labelledby="review-docs" className="flex flex-col gap-3">
            <h3 id="review-docs" className="type-label text-ink">
              Documents
            </h3>
            {p.documents.length === 0 ? (
              <p className="type-body-dense text-ink-muted">No documents uploaded.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {p.documents.map((doc) => (
                  <DocumentReview
                    key={doc.id}
                    studentId={p.id}
                    doc={doc}
                    current={doc.id === pending?.id}
                    rejecting={rejectingId === doc.id}
                    onRejecting={(on) => setRejectingId(on ? doc.id : undefined)}
                  />
                ))}
              </ul>
            )}
          </section>

          {canDecide && (
            <section
              aria-label="Decision"
              className="flex flex-col gap-3 border-t border-line pt-4"
            >
              {verify.isError && <FormAlert>{problemOf(verify.error)}</FormAlert>}
              {sendBack.isError && <FormAlert>{problemOf(sendBack.error)}</FormAlert>}
              <Button
                icon={ShieldCheckIcon}
                loading={verify.isPending}
                onClick={verifyNow}
                aria-keyshortcuts="V"
              >
                Verify profile
                <kbd aria-hidden className="ml-1 text-xs opacity-70">
                  V
                </kbd>
              </Button>
              {commenting ? (
                <form
                  className="flex flex-col gap-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (!comment.trim()) return;
                    sendBack.mutate(
                      { id: p.id, comment: comment.trim() },
                      { onSuccess: decided(`Sent ${p.name}'s profile back.`) },
                    );
                  }}
                >
                  <label htmlFor="review-comment" className="type-label text-ink">
                    What should the student change?
                  </label>
                  <Textarea
                    id="review-comment"
                    rows={3}
                    value={comment}
                    autoFocus
                    onChange={(event) => setComment(event.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button
                      type="submit"
                      variant="secondary"
                      size="sm"
                      icon={MessageSquareReplyIcon}
                      loading={sendBack.isPending}
                    >
                      Send back to student
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setCommenting(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : (
                <Button
                  variant="ghost"
                  icon={MessageSquareReplyIcon}
                  onClick={() => setCommenting(true)}
                >
                  Request changes
                </Button>
              )}
            </section>
          )}
        </>
      )}
    </aside>
  );
}
