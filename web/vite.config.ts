import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// En développement, l'API Laravel tourne sur http://127.0.0.1:8000 (php artisan serve).
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@shared': path.resolve(__dirname, '../shared') } },
  server: { proxy: { '/api': 'http://127.0.0.1:8000' }, fs: { allow: ['..'] } },
  build: { outDir: 'dist', sourcemap: false },
});
