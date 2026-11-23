import type { Metadata } from 'next';
import { CompanyEmailScreen } from '@/features/email/components/company-email-screen';

export const metadata: Metadata = { title: 'Email the company' };

export default async function CompanyEmailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CompanyEmailScreen driveId={id} />;
}
