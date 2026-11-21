import { ContactForm } from '@/features/marketing/components/contact-form';
import { PageIntro, Section, Sheet } from '@/features/marketing/components/section';
import { pageMetadata } from '@/features/marketing/metadata';

export const metadata = pageMetadata({
  title: 'Book a demo',
  description:
    'Ask for a walkthrough of the placement portal with sample data from a demo college.',
  path: '/contact',
});

export default function ContactPage() {
  return (
    <>
      <PageIntro title="See it run on a demo college">
        <p>
          Tell us about your college and we will walk you through a placement season, from
          allow-list to accepted offer, on sample data.
        </p>
      </PageIntro>
      <Section ground="cream" labelledBy="contact-form-title">
        <Sheet className="flex flex-col gap-6 p-6 sm:p-8 lg:col-span-8">
          <h2 id="contact-form-title" className="type-title">
            Book a demo
          </h2>
          <ContactForm />
        </Sheet>
      </Section>
    </>
  );
}
