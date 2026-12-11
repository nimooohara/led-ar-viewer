import { defineConfig } from 'vite';

// GitHub Pages など、サブフォルダ配信でも動くよう相対パスにする。
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
  test: { include: ['tests/**/*.test.js'] },
});
