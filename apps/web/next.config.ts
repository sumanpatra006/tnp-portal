import { fileURLToPath } from 'node:url';
import createMDX from '@next/mdx';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The monorepo root, so a stray lockfile elsewhere on the machine is never taken for it.
  outputFileTracingRoot: fileURLToPath(new URL('../..', import.meta.url)),
  transpilePackages: ['@tnp/ui'],
  // Import only the components and icons a page uses, not the whole barrel.
  experimental: { optimizePackageImports: ['@tnp/ui', '@tnp/shared', 'lucide-react', 'radix-ui'] },
  // Linting runs as its own task (pnpm lint) with the shared monorepo config.
  eslint: { ignoreDuringBuilds: true },
};

export default createMDX()(nextConfig);
