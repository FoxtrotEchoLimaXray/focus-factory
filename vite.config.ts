import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { serviceWorkerPlugin } from './build/pwa.ts';

export default defineConfig({
  // Relative paths so the build works from any sub-folder (e.g. GitHub Pages).
  base: './',
  plugins: [svelte(), serviceWorkerPlugin()],
  test: {
    include: ['src/**/*.test.ts', 'build/**/*.test.ts'],
    environment: 'node',
  },
});
