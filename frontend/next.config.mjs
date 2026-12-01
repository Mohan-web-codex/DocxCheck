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
      {
        source: '/readyz',
        destination: `${BACKEND_URL}/readyz`,
      },
    ];
  },
};

export default nextConfig;
