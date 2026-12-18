import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

const approvedPublicHome: Plugin = {
  name: 'outwise-approved-public-home',
  configureServer(server) {
    server.middlewares.use((request, _response, next) => {
      if (request.url?.split('?')[0] === '/') request.url = '/home/index.html' + request.url.slice(1);
      next();
    });
  },
  configurePreviewServer(server) {
    server.middlewares.use((request, _response, next) => {
      if (request.url?.split('?')[0] === '/') request.url = '/home/index.html' + request.url.slice(1);
      next();
    });
  },
};

// https://vite.dev/config/
export default defineConfig({
  plugins: [approvedPublicHome, react()],
  resolve: { dedupe: ['react', 'react-dom'] },
  server: {
    allowedHosts: ['writing-web'],
    fs: {
      allow: ['..'],
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.secrets/**'],
    },
    watch: { ignored: ['**/playwright-report/**', '**/test-results/**', '**/_codex_artifacts/**'] },
    proxy: {
      ...(process.env.WRITING_API_TARGET ? Object.fromEntries(
        ['/api', '/socket.io'].map(path => [path, { target: process.env.WRITING_API_TARGET, changeOrigin: true, ws: true, proxyTimeout: 300000 }]),
      ) : {}),
      ...(process.env.SPEAKING_API_TARGET ? Object.fromEntries(
        ['/speaking/api', '/speaking/socket.io'].map(path => [path, {
          target: process.env.SPEAKING_API_TARGET, changeOrigin: true, ws: true, proxyTimeout: 300000,
          rewrite: (value: string) => value.replace(/^\/speaking/, ''),
        }]),
      ) : {}),
      ...(process.env.ACCOUNTS_API_TARGET ? {
        '/accounts/api': {
          target: process.env.ACCOUNTS_API_TARGET, changeOrigin: true, proxyTimeout: 300000,
          rewrite: (value: string) => value.replace(/^\/accounts/, ''),
        },
      } : {}),
      ...(process.env.OUTWISE_BACKEND_TARGET ? Object.fromEntries(
        ['/api', '/socket.io', '/speaking/api', '/speaking/socket.io'].map(path => [path, {
          target: process.env.OUTWISE_BACKEND_TARGET,
          changeOrigin: true,
          ws: true,
          timeout: 300000,
          proxyTimeout: 300000,
        }]),
      ) : {}),
      '/speaking': {
        target: process.env.SPEAKING_WEB_TARGET ?? 'http://127.0.0.1:5174',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('pdfjs-dist')) return 'pdf-reader';
            if (/node_modules[/\\](react|react-dom|scheduler)[/\\]/.test(id)) return 'react';
            if (id.includes('react-router')) return 'router';
            if (id.includes('@astryxdesign') || id.includes('@stylexjs')) return 'design-system';
            if (id.includes('@tiptap') || id.includes('prosemirror')) return 'editor';
            if (id.includes('xlsx')) return 'spreadsheet';
            if (id.includes('lucide-react')) return 'icons';
            return 'vendor';
          }
        }
      }
    }
  }
})
