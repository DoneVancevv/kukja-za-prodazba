import { defineConfig } from 'vite';

// Статички сајт: build -> dist/ (Netlify/Vercel). public/ се копира како што е (слики, 3d маски).
export default defineConfig({
  base: '/',
  build: {
    target: 'es2019',
    chunkSizeWarningLimit: 900, // 3D делот (three.js) е посебен chunk, се вчитува на клик
  },
  server: { port: 5173 },
});
