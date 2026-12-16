import { defineConfig } from 'vite';

export default defineConfig(({ command }) => ({
  base: process.env.VITE_BASE_PATH ?? (command === 'build' ? '/threejs-playground/' : '/'),
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      input: {
        main: new URL('./index.html', import.meta.url).pathname,
        lab: new URL('./lab.html', import.meta.url).pathname,
        pe: new URL('./pe.html', import.meta.url).pathname,
        me: new URL('./me.html', import.meta.url).pathname,
      },
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
}));
