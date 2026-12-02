'use client';

import { lpaToPaise, submitOfferSchema, type DriveApplicant } from '@tnp/shared';
import {
  Button,
  Field,
  Input,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Textarea,
  toast,
} from '@tnp/ui';
import { SendIcon } from 'lucide-react';
import { useState } from 'react';
import { FormAlert } from '@/features/auth/components/form-alert';
import { errorMessage } from '@/features/auth/errors';
import { uploadFile } from '@/features/profile/api';
import { ApiError } from '@/lib/api';
import { formatInr, formatLpa } from '@/lib/money';
import { useSubmitOffer } from '../api';

type Values = { ctc: string; stipend: string; joining: string; note: string };

/**
 * The company's own paperwork for a selected applicant. Nothing in it is required: T&P fills in
 * whatever is missing and releases the offer, so the student sees none of this until then.
 */
export function OfferPanel({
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
  const submit = useSubmitOffer(driveId);
  const [values, setValues] = useState<Values>({
    ctc: defaultCtcPaise === null ? '' : String(defaultCtcPaise / 10_000_000),
    stipend: '',
    joining: '',
    note: '',
  });
  const [letter, setLetter] = useState<File>();
  const [errors, setErrors] = useState<Partial<Record<keyof Values | 'letter', string>>>({});
  const [alert, setAlert] = useState<string>();
  const [uploading, setUploading] = useState(false);
  const set = (key: keyof Values) => (value: string) => setValues((v) => ({ ...v, [key]: value }));

  const ctcPaise = values.ctc.trim() ? lpaToPaise(values.ctc) : null;
  const stipendRupees = values.stipend.replace(/[,\s]/g, '');

  const send = async () => {
    setAlert(undefined);
    const next: typeof errors = {};
    if (values.ctc.trim() && ctcPaise === null) next.ctc = 'Enter the CTC in lakhs, like 12.5.';
    if (stipendRupees && !/^\d{1,9}$/.test(stipendRupees)) {
      next.stipend = 'Enter whole rupees a month, like 25000.';
    }
    if (letter && letter.type !== 'application/pdf') next.letter = 'Attach the letter as a PDF.';
    const body = {
      ctcPaise,
      stipendPaise: stipendRupees ? Number(stipendRupees) * 100 : null,
      joiningDate: values.joining || null,
      note: values.note.trim() || null,
    };
    const parsed = submitOfferSchema.safeParse(body);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] === 'joiningDate' ? 'joining' : 'ctc';
        next[field] ??= issue.message;
      }
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsed.success) return;

    try {
      let offerLetterKey: string | null = null;
      if (letter) {
        setUploading(true);
        offerLetterKey = await uploadFile(letter, 'OFFER_LETTER');
      }
      await submit.mutateAsync({
        applicationId: applicant.id,
        body: { ...parsed.data, offerLetterKey },
      });
      toast.success('Sent to the T&P cell. They release it to the student.');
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
            {applicant.student.regNo} · {applicant.jobProfile.title}. The T&amp;P cell checks this
            and releases the offer; the student sees nothing until then.
          </SheetDescription>
        </SheetHeader>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="CTC (LPA, optional)"
              hint={
                ctcPaise !== null
                  ? `${formatLpa(ctcPaise)} (${formatInr(ctcPaise)} a year)`
                  : undefined
              }
              error={errors.ctc}
            >
              <Input
                inputMode="decimal"
                value={values.ctc}
                onChange={(e) => set('ctc')(e.target.value)}
              />
            </Field>
            <Field label="Stipend (₹ a month, optional)" error={errors.stipend}>
              <Input
                inputMode="numeric"
                value={values.stipend}
                onChange={(e) => set('stipend')(e.target.value)}
              />
            </Field>
            <Field label="Joining date (optional)" error={errors.joining}>
              <Input
                type="date"
                value={values.joining}
                onChange={(e) => set('joining')(e.target.value)}
              />
            </Field>
            <Field label="Offer letter (PDF, optional)" error={errors.letter}>
              <Input
                type="file"
                accept="application/pdf,.pdf"
                onChange={(e) => setLetter(e.target.files?.[0])}
              />
            </Field>
          </div>
          <Field label="Note for the T&P cell (optional)" error={undefined}>
            <Textarea
              rows={3}
              value={values.note}
              onChange={(e) => set('note')(e.target.value)}
              maxLength={500}
            />
          </Field>
          {alert && <FormAlert>{alert}</FormAlert>}
          <Button
            type="submit"
            icon={SendIcon}
            loading={submit.isPending || uploading}
            className="self-start"
          >
            Send to T&amp;P
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  );
}
