import { ImageResponse } from 'next/og';
import { BRAND_DESCRIPTION, BRAND_NAME } from '@/config/brand';

export const alt = `${BRAND_NAME}: ${BRAND_DESCRIPTION}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// Raw values: next/og cannot read CSS variables. Same as the brand tokens.
const NAVY = '#111827';
const NAVY_LINE = '#283247';
const HIGHLIGHT = '#FFD6A5';
const CREAM = '#FFF7ED';

const HEADLINE = BRAND_DESCRIPTION.toUpperCase();
// Stripe counts from draft to placed; placed is the full stole.
const PROCESSION = [0, 1, 2, 3, 4, 'placed', 'placed'] as const;

/** next/og needs TTF/OTF data; the Google Fonts API returns it, subset to `text`, for a non-browser client. */
async function googleFont(family: string, weight: number, text: string) {
  const css = await fetch(
    `https://fonts.googleapis.com/css2?family=${family}:wght@${weight}&text=${encodeURIComponent(text)}`,
  ).then((r) => r.text());
  const url = /src: url\((.+?)\) format\('(?:opentype|truetype)'\)/.exec(css)?.[1];
  if (!url) throw new Error(`No TTF/OTF source for ${family} ${weight}`);
  return fetch(url).then((r) => r.arrayBuffer());
}

export default async function OpengraphImage() {
  const [khand, publicSans] = await Promise.all([
    googleFont('Khand', 700, HEADLINE),
    googleFont('Public+Sans', 600, BRAND_NAME),
  ]);

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 72,
        background: NAVY,
        color: CREAM,
      }}
    >
      <div style={{ display: 'flex', fontFamily: 'Public Sans', fontSize: 36 }}>{BRAND_NAME}</div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 28 }}>
        {PROCESSION.map((stripes, i) => (
          <div
            key={i}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              width: 44,
              height: 120,
              padding: '36px 4px 0',
              borderRadius: '999px 999px 0 0',
              border: `2px solid ${stripes === 0 ? CREAM : NAVY_LINE}`,
              background: stripes === 'placed' ? HIGHLIGHT : stripes === 0 ? NAVY : NAVY_LINE,
            }}
          >
            {typeof stripes === 'number' &&
              Array.from({ length: stripes }, (_, s) => (
                <div key={s} style={{ height: 6, background: HIGHLIGHT }} />
              ))}
          </div>
        ))}
      </div>
      <div
        style={{
          display: 'flex',
          fontFamily: 'Khand',
          fontSize: 112,
          lineHeight: 0.92,
          maxWidth: 1000,
        }}
      >
        {HEADLINE}
      </div>
    </div>,
    {
      ...size,
      fonts: [
        { name: 'Khand', data: khand, weight: 700 },
        { name: 'Public Sans', data: publicSans, weight: 600 },
      ],
    },
  );
}
