import type { NextConfig } from 'next';

// The pages are plain files that the FastAPI server sends, so one address and one server are enough.
// During development "npm run dev" serves the pages and passes /api on to the FastAPI server on port 8000.
const dev = process.env.NODE_ENV === 'development';
const config: NextConfig = {
  trailingSlash: true,
  ...(dev
    ? { skipTrailingSlashRedirect: true, rewrites: async () => [{ source: '/api/:path*', destination: 'http://127.0.0.1:8000/api/:path*' }] }
    : { output: 'export' }),
};
export default config;
