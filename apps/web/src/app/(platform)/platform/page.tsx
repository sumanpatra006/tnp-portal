import { redirect } from 'next/navigation';

/** The console starts at the institutions list. */
export default function PlatformPage() {
  redirect('/platform/institutions');
}
