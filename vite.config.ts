import { defineConfig } from 'vite';

// Relative base so the build runs from any folder (thaw.playtoki.app, a preview, a file server).
export default defineConfig({
  base: './',
  build: { target: 'es2022', cssTarget: ['chrome107', 'safari16', 'firefox104'], chunkSizeWarningLimit: 1500 },
  server: { host: true },
});
