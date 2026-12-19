import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['test/**/*.integration.spec.ts'],
    // Builds dist/ from the current sources before the startup test spawns it.
    globalSetup: ['./test/helpers/global-build.ts'],
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
