import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Reduce JS bundle size
  compiler: {
    removeConsole: process.env.NODE_ENV === 'production',
  },
  // Turbopack for faster dev
  experimental: {
    optimizePackageImports: ['lucide-react', 'recharts', 'date-fns'],
  },
};

export default nextConfig;
