import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Unit tests sit beside the code. SWC builds them so that decorator metadata
// works, as the NestJS documentation recipe for Vitest says.
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
  },
  plugins: [swc.vite({ module: { type: 'es6' } })],
});
