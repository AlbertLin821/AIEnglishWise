import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const srcDir = fileURLToPath(new URL('./src', import.meta.url));

export default defineConfig({
  base: '/speaking/',
  plugins: [react(), tailwindcss()],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      '@speakingwise/shared': fileURLToPath(
        new URL('../../packages/shared/src/index.ts', import.meta.url),
      ),
      '@speakingwise/ui/styles.css': fileURLToPath(
        new URL('../../packages/ui/src/styles.css', import.meta.url),
      ),
      '@speakingwise/ui': fileURLToPath(new URL('../../packages/ui/src/index.ts', import.meta.url)),
      '@speakingwise/i18n': fileURLToPath(
        new URL('../../packages/i18n/src/index.ts', import.meta.url),
      ),
      '@': srcDir,
    },
  },
  server: {
    allowedHosts: ['speaking-web'],
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.secrets/**'] },
    port: 5174,
    strictPort: true,
    hmr: { path: '/speaking/vite-hmr' },
    proxy: {
      '/speaking/api': {
        target: process.env.SPEAKING_API_TARGET ?? 'http://127.0.0.1:3002',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/speaking/, ''),
      },
      '/speaking/socket.io': {
        target: process.env.SPEAKING_API_TARGET ?? 'http://127.0.0.1:3002',
        ws: true,
        rewrite: (path) => path.replace(/^\/speaking/, ''),
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
