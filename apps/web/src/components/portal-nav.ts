import type { NavItem } from '@tnp/ui';
import {
  BarChart3Icon,
  BellIcon,
  BriefcaseIcon,
  Building2Icon,
  CalendarDaysIcon,
  DownloadIcon,
  FileTextIcon,
  HandshakeIcon,
  HouseIcon,
  ListChecksIcon,
  MegaphoneIcon,
  ShieldCheckIcon,
  UserIcon,
  UsersIcon,
} from 'lucide-react';

export type Portal = 'student' | 'tnp' | 'recruiter' | 'platform';

// Sections follow the MVP feature list per role. Permission-based filtering arrives with auth.
export const PORTAL_NAV: Record<Portal, readonly NavItem[]> = {
  student: [
    { href: '/student', label: 'Home', icon: HouseIcon },
    { href: '/student/announcements', label: 'Announcements', icon: MegaphoneIcon },
    { href: '/student/profile', label: 'Profile', icon: UserIcon },
    { href: '/student/resume', label: 'Resume', icon: FileTextIcon },
    { href: '/student/drives', label: 'Drives', icon: BriefcaseIcon },
    { href: '/student/applications', label: 'Applications', icon: ListChecksIcon },
    { href: '/student/offers', label: 'Offers', icon: HandshakeIcon },
    { href: '/student/notifications', label: 'Notifications', icon: BellIcon },
  ],
  tnp: [
    { href: '/tnp', label: 'Home', icon: HouseIcon },
    { href: '/tnp/students', label: 'Students', icon: UsersIcon },
    { href: '/tnp/verification', label: 'Verification', icon: ShieldCheckIcon },
    { href: '/tnp/companies', label: 'Companies', icon: Building2Icon },
    { href: '/tnp/drives', label: 'Drives', icon: BriefcaseIcon },
    { href: '/tnp/calendar', label: 'Calendar', icon: CalendarDaysIcon },
    { href: '/tnp/offers', label: 'Offers', icon: HandshakeIcon },
    { href: '/tnp/announcements', label: 'Announcements', icon: MegaphoneIcon },
    { href: '/tnp/analytics', label: 'Analytics', icon: BarChart3Icon },
    { href: '/tnp/exports', label: 'Exports', icon: DownloadIcon },
  ],
  recruiter: [
    { href: '/recruiter', label: 'Home', icon: HouseIcon },
    { href: '/recruiter/drives', label: 'Drives', icon: BriefcaseIcon },
  ],
  platform: [
    { href: '/platform', label: 'Home', icon: HouseIcon },
    { href: '/platform/institutions', label: 'Institutions', icon: Building2Icon },
  ],
};
