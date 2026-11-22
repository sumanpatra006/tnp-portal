'use client';

import { issueOfferSchema, lpaToPaise, type DriveApplicant } from '@tnp/shared';
import {
  Button,
  Field,
  Input,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  toast,
} from '@tnp/ui';
import { format } from 'date-fns';
import { SendIcon } from 'lucide-react';
import { useState } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { uploadFile } from '@/features/profile/api';
import { ApiError } from '@/lib/api';
import { formatInr, formatLpa } from '@/lib/money';
import { useIssueOffer } from '../mutations';

const WEEK = 7 * 86_400_000;

type Values = { ctc: string; stipend: string; joining: string; acceptBy: string };

/** The offer for one selected applicant: pay, joining date, letter and the answer deadline. */
export function OfferSheet({
  driveId,
  applicant,
  defaultCtcPaise,
  onClose,
}: {
  driveId: string;
  applicant: DriveApplicant;
  defaultCtcPaise: number | null;
  onClose: () => void;
}) {
  const issue = useIssueOffer(driveId);
  const [values, setValues] = useState<Values>({
    ctc: defaultCtcPaise === null ? '' : String(defaultCtcPaise / 10_000_000),
    stipend: '',
    joining: '',
    acceptBy: format(new Date(Date.now() + WEEK), "yyyy-MM-dd'T'HH:mm"),
  });
  const [letter, setLetter] = useState<File>();
  const [errors, setErrors] = useState<Partial<Record<keyof Values | 'letter', string>>>({});
  const [alert, setAlert] = useState<string>();
  const [uploading, setUploading] = useState(false);
  const set = (key: keyof Values) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setValues((v) => ({ ...v, [key]: event.target.value }));

  const ctcPaise = values.ctc.trim() ? lpaToPaise(values.ctc) : null;
  const stipendRupees = values.stipend.replace(/[,\s]/g, '');

  const submit = async () => {
    setAlert(undefined);
    const next: typeof errors = {};
    if (values.ctc.trim() && ctcPaise === null) next.ctc = 'Enter the CTC in lakhs, like 12.5.';
    if (stipendRupees && !/^\d{1,9}$/.test(stipendRupees)) {
      next.stipend = 'Enter whole rupees a month, like 25000.';
    }
    const body = {
      ctcPaise,
      stipendPaise: stipendRupees ? Number(stipendRupees) * 100 : null,
      joiningDate: values.joining || null,
      acceptBy: values.acceptBy ? new Date(values.acceptBy).toISOString() : '',
    };
    const parsed = issueOfferSchema.safeParse(body);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field =
          issue.path[0] === 'acceptBy'
            ? 'acceptBy'
            : issue.path[0] === 'joiningDate'
              ? 'joining'
              : 'ctc';
        next[field] ??= issue.message;
      }
    }
    if (letter && letter.type !== 'application/pdf') next.letter = 'Attach the letter as a PDF.';
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsed.success) return;

    try {
      let offerLetterKey: string | null = null;
      if (letter) {
        setUploading(true);
        offerLetterKey = await uploadFile(letter, 'OFFER_LETTER');
      }
      await issue.mutateAsync({
        applicationId: applicant.id,
        body: { ...parsed.data, offerLetterKey },
      });
      toast.success(`Offer sent to ${applicant.student.name}.`);
      onClose();
    } catch (error) {
      setAlert(error instanceof ApiError ? error.message : errorMessage(error));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex w-full flex-col gap-6 overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Offer for {applicant.student.name}</SheetTitle>
          <SheetDescription>
            {applicant.student.regNo} · {applicant.jobProfile.title}
          </SheetDescription>
        </SheetHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="CTC (LPA)"
              hint={
                ctcPaise !== null
                  ? `${formatLpa(ctcPaise)} (${formatInr(ctcPaise)} a year)`
                  : undefined
              }
              error={errors.ctc}
            >
              <Input inputMode="decimal" value={values.ctc} onChange={set('ctc')} />
            </Field>
            <Field label="Stipend (₹ a month, optional)" error={errors.stipend}>
              <Input inputMode="numeric" value={values.stipend} onChange={set('stipend')} />
            </Field>
            <Field label="Joining date (optional)" error={errors.joining}>
              <Input type="date" value={values.joining} onChange={set('joining')} />
            </Field>
            <Field label="Answer by" hint="The offer expires after this." error={errors.acceptBy}>
              <Input type="datetime-local" value={values.acceptBy} onChange={set('acceptBy')} />
            </Field>
          </div>
          <Field label="Offer letter (PDF, optional)" error={errors.letter}>
            <Input
              type="file"
              accept="application/pdf,.pdf"
              onChange={(e) => setLetter(e.target.files?.[0])}
            />
          </Field>
          {alert && <FormAlert>{alert}</FormAlert>}
          <Button
            type="submit"
            icon={SendIcon}
            loading={issue.isPending || uploading}
            className="self-start"
          >
            Send offer
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
