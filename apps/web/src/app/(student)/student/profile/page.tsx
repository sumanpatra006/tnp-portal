import type { Metadata } from 'next';
import { ProfileBuilder } from '@/features/profile/components/profile-builder';

export const metadata: Metadata = { title: 'Your profile' };

export default function ProfilePage() {
  return <ProfileBuilder />;
}
