/** @type {import('next').NextConfig} */
const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000';

const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [
      {
        source: '/__dev/backend-lab',
        destination: '/dev-lab',
      },
      {
        source: '/api/v1/:path*',
        destination: `${BACKEND_URL}/api/v1/:path*`,
      },
      {
        source: '/healthz',
        destination: `${BACKEND_URL}/healthz`,
      },
      // Legacy API rewrites to authoritative Express backend (preserved for backward compatibility)
      {
        source: '/api/auth/:path*',
        destination: `${BACKEND_URL}/api/auth/:path*`,
      },
      {
        source: '/api/analyze',
        destination: `${BACKEND_URL}/api/analyze`,
      },
      {
        source: '/api/webscan',
        destination: `${BACKEND_URL}/api/webscan`,
      },
      {
        source: '/api/summarize',
        destination: `${BACKEND_URL}/api/summarize`,
      },
      {
        source: '/api/history',
        destination: `${BACKEND_URL}/api/history`,
      },
    ];
  },
};

export default nextConfig;
