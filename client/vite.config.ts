import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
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
