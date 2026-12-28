/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['undici', 'firebase', '@firebase/auth', '@firebase/app'],
  turbopack: {},
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'api.dicebear.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals = [...(config.externals || []), 'undici'];
    } else {
      config.resolve.alias = {
        ...config.resolve.alias,
        undici: false,
      };
    }
    return config;
  },
};

export default nextConfig;
