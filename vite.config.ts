import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: 'check-production-google-client',
    apply: 'build',
    configResolved(config) {
      if (process.env.VERCEL_ENV !== 'production') return;
      const client = config.env.VITE_GOOGLE_CLIENT_ID;
      if (!client || client !== process.env.GOOGLE_CLIENT_ID) {
        throw new Error('Production Google client IDs are missing or do not match.');
      }
    },
  }],
  optimizeDeps: { include: ['csv-parse/browser/esm/sync', 'exceljs'] },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
});
