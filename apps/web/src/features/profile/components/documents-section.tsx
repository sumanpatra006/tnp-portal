'use client';

import type { AttachDocumentInput, StudentProfileDto } from '@tnp/shared';
import {
  Button,
  Field,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tag,
} from '@tnp/ui';
import {
  CircleAlertIcon,
  CircleCheckIcon,
  ClockIcon,
  ExternalLinkIcon,
  FileTextIcon,
  FileUpIcon,
  UploadIcon,
} from 'lucide-react';
import { useEffect, useId, useState, type DragEvent } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { ApiError } from '@/lib/api';
import { uploadFile, useAttachDocument, useRemoveItem, viewUrl } from '../api';
import {
  DOC_LABEL,
  DOC_TYPE_OPTIONS,
  SECTION,
  SEMESTERS as MAX_SEMESTER,
  UPLOAD_LIMIT_BYTES as UPLOAD_MAX_BYTES,
} from '../labels';
import { ConfirmRemove } from './confirm-remove';
import { Section } from './section';

type DocType = AttachDocumentInput['type'];
const TYPES = DOC_TYPE_OPTIONS.filter((t): t is DocType => t !== 'PROFILE_PHOTO');
const ACCEPT = ['application/pdf', 'image/jpeg', 'image/png'];

/** Choose a file, see it, say what it is, upload. */
function Dropzone() {
  const inputId = useId();
  const attach = useAttachDocument();
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string>();
  const [type, setType] = useState<DocType>('TENTH_MARKSHEET');
  const [semester, setSemester] = useState('1');
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  useEffect(() => {
    if (!file?.type.startsWith('image/')) return setPreview(undefined);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const choose = (next: File | undefined) => {
    setProblem(undefined);
    if (!next) return;
    if (!ACCEPT.includes(next.type)) return setProblem('Choose a PDF, JPG or PNG file.');
    if (next.size > UPLOAD_MAX_BYTES) return setProblem('The file is larger than 5 MB.');
    setFile(next);
  };

  const upload = async () => {
    if (!file) return setProblem('Choose a file first.');
    setBusy(true);
    setProblem(undefined);
    try {
      const storageKey = await uploadFile(file, 'STUDENT_DOCUMENT');
      await attach.mutateAsync({
        storageKey,
        type,
        ...(type === 'SEMESTER_MARKSHEET' ? { semester: Number(semester) } : {}),
      });
      setFile(undefined);
    } catch (error) {
      setProblem(
        error instanceof ApiError
          ? error.message
          : error instanceof Error && !(error instanceof TypeError)
            ? error.message
            : errorMessage(error),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <label
        htmlFor={inputId}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event: DragEvent) => {
          event.preventDefault();
          setOver(false);
          choose(event.dataTransfer.files[0]);
        }}
        className={`flex cursor-pointer flex-col items-center gap-2 rounded-sheet border border-dashed px-4 py-8 text-center transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink ${
          over ? 'border-ink bg-muted' : 'border-stroke bg-surface hover:bg-muted'
        }`}
      >
        {preview ? (
          <img src={preview} alt="" className="max-h-40 rounded-control object-contain" />
        ) : (
          <FileUpIcon aria-hidden className="size-6 text-ink-muted" />
        )}
        <span className="type-label break-all text-ink">
          {file ? file.name : 'Drop a document here, or choose a file'}
        </span>
        <span className="type-body-dense text-ink-muted">PDF, JPG or PNG, at most 5 MB</span>
        <input
          id={inputId}
          type="file"
          accept={ACCEPT.join(',')}
          className="sr-only"
          onChange={(event) => choose(event.target.files?.[0])}
        />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="What is it?">
          <Select value={type} onValueChange={(v) => setType(v as DocType)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {DOC_LABEL[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {type === 'SEMESTER_MARKSHEET' && (
          <Field label="Semester">
            <Select value={semester} onValueChange={setSemester}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: MAX_SEMESTER }, (_, i) => (
                  <SelectItem key={i + 1} value={String(i + 1)}>
                    Semester {i + 1}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}
      </div>
      {problem && <FormAlert>{problem}</FormAlert>}
      <Button
        variant="secondary"
        icon={UploadIcon}
        loading={busy}
        className="self-start"
        onClick={() => void upload()}
      >
        {busy ? 'Uploading and checking…' : 'Upload document'}
      </Button>
    </div>
  );
}

function DocStatus({ doc }: { doc: StudentProfileDto['documents'][number] }) {
  if (doc.status === 'VERIFIED') {
    return (
      <Tag>
        <CircleCheckIcon aria-hidden className="size-3.5 text-success" />
        Verified
      </Tag>
    );
  }
  if (doc.status === 'REJECTED') {
    return (
      <span className="flex items-start gap-1.5 type-body-dense text-danger">
        <CircleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
        Rejected: {doc.rejectionReason}. Remove it and upload a new one.
      </span>
    );
  }
  return (
    <Tag>
      <ClockIcon aria-hidden className="size-3.5" />
      Waiting for review
    </Tag>
  );
}

export function DocumentsSection({ profile }: { profile: StudentProfileDto }) {
  const remove = useRemoveItem('documents');
  const [problem, setProblem] = useState<string>();
  const open = async (key: string) => {
    // Opened first, so the browser treats it as a click; the signed link follows.
    const tab = window.open('', '_blank');
    try {
      const url = await viewUrl(key);
      if (tab) tab.location.href = url;
    } catch (error) {
      tab?.close();
      setProblem(errorMessage(error));
    }
  };

  return (
    <Section
      id={SECTION.documents}
      title="Documents"
      description="Upload your 10th and 12th (or diploma) marksheets, and any others T&P asks for. Verified documents cannot be removed."
    >
      {profile.documents.length > 0 && (
        <ul className="flex flex-col divide-y divide-line rounded-sheet border border-line">
          {profile.documents.map((doc) => {
            const name = `${DOC_LABEL[doc.type]}${doc.semester ? ` ${doc.semester}` : ''}`;
            return (
              <li
                key={doc.id}
                className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  <FileTextIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-muted" />
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="type-label text-ink">{name}</span>
                    <span className="truncate type-body-dense text-ink-muted">{doc.fileName}</span>
                    <DocStatus doc={doc} />
                  </div>
                </div>
                <div className="flex gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={ExternalLinkIcon}
                    onClick={() => void open(doc.storageKey)}
                  >
                    View<span className="sr-only"> {name}</span>
                  </Button>
                  {doc.status !== 'VERIFIED' && (
                    <ConfirmRemove
                      name={name}
                      showLabel
                      disabled={remove.isPending}
                      onConfirm={() => remove.mutate(doc.id)}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {(problem || remove.isError) && (
        <FormAlert>{problem ?? errorMessage(remove.error)}</FormAlert>
      )}
      <Dropzone />
    </Section>
  );
}
