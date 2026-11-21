import { TriangleAlertIcon } from 'lucide-react';
import type { MDXContent } from 'mdx/types';
import { notFound } from 'next/navigation';
import { PageIntro, Section } from '@/features/marketing/components/section';
import { pageMetadata } from '@/features/marketing/metadata';

const DOCS: Record<string, { title: string; load: () => Promise<{ default: MDXContent }> }> = {
  terms: { title: 'Terms of service', load: () => import('@/content/legal/terms.mdx') },
  privacy: { title: 'Privacy policy', load: () => import('@/content/legal/privacy.mdx') },
  dpa: { title: 'Data processing agreement', load: () => import('@/content/legal/dpa.mdx') },
  cookies: { title: 'Cookie policy', load: () => import('@/content/legal/cookies.mdx') },
};

type Props = { params: Promise<{ doc: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(DOCS).map((doc) => ({ doc }));

export async function generateMetadata({ params }: Props) {
  const { doc } = await params;
  return pageMetadata({ title: DOCS[doc]?.title, path: `/legal/${doc}` });
}

export default async function LegalPage({ params }: Props) {
  const { doc } = await params;
  const entry = DOCS[doc];
  if (!entry) notFound();
  const { default: Content } = await entry.load();

  return (
    <>
      <PageIntro title={entry.title}>
        <p
          role="note"
          className="flex gap-2 rounded-control border border-warning px-3 py-2.5 type-body-dense text-ink"
        >
          <TriangleAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          Draft, to be reviewed by a lawyer. This page is a structural template only; it is not
          legal advice and not yet an agreement.
        </p>
      </PageIntro>
      <Section ground="white" labelledBy="page-title">
        <article className="max-w-measure lg:col-span-8">
          <Content />
        </article>
      </Section>
    </>
  );
}
