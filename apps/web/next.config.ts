import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@tnp/ui'],
  // Linting runs as its own task (pnpm lint) with the shared monorepo config.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
