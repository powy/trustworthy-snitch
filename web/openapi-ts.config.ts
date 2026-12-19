import { defineConfig } from '@hey-api/openapi-ts';

// The generated client in src/lib/api is never edited by hand (rule 13 of
// AGENTS.md): regenerate it with `pnpm generate:client`.
export default defineConfig({
  input: '../api/openapi.json',
  output: 'src/lib/api',
  plugins: ['@hey-api/client-fetch'],
});
