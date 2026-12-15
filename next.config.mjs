/** @type {import('next').NextConfig} */
const rawBase = process.env.NEXT_PUBLIC_BASE_PATH || ''

const normalizedBase =
  rawBase && rawBase.trim() !== '/'
    ? `/${rawBase.trim().replace(/^\/+|\/+$/g, '')}`
    : ''

const nextConfig = {
  ...(normalizedBase ? { basePath: normalizedBase } : {}),
  env: {
    NEXT_PUBLIC_BASE_PATH: normalizedBase,
  },
  compress: true,
  poweredByHeader: false,
  experimental: {
    instrumentationHook: true,
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: 'https', hostname: '**' },
      { protocol: 'http', hostname: '**' },
    ],
  },
}

export default nextConfig
