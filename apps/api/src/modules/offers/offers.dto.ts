import type { Offer } from '@tnp/db';
import type { MyOfferDto, OfferDto } from '@tnp/shared';

const paise = (v: bigint | null) => (v === null ? null : Number(v));

export const toOffer = (o: Offer): OfferDto => ({
  id: o.id,
  applicationId: o.applicationId,
  status: o.status,
  ctcPaise: paise(o.ctcPaise),
  stipendPaise: paise(o.stipendPaise),
  joiningDate: o.joiningDate?.toISOString().slice(0, 10) ?? null,
  acceptBy: o.acceptBy.toISOString(),
  respondedAt: o.respondedAt?.toISOString() ?? null,
  hasLetter: o.offerLetterKey !== null,
  createdAt: o.createdAt.toISOString(),
});

export const toMyOffer = (
  o: Offer,
  extra: Pick<MyOfferDto, 'drive' | 'jobProfile' | 'letterUrl' | 'ifAccepted'>,
): MyOfferDto => ({ ...toOffer(o), ...extra });
