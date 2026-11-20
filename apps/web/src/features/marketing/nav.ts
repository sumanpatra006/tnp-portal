export type NavLink = { href: string; label: string };

export const PRIMARY_NAV: NavLink[] = [
  { href: '/product', label: 'Product' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/security', label: 'Security' },
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
];

export const LEGAL_NAV: NavLink[] = [
  { href: '/legal/terms', label: 'Terms' },
  { href: '/legal/privacy', label: 'Privacy' },
  { href: '/legal/dpa', label: 'Data processing agreement' },
  { href: '/legal/cookies', label: 'Cookie policy' },
];

export const LOGIN_HREF = '/login';
// The trial form sits in the home hero.
export const TRIAL_HREF = '/#start-trial';
