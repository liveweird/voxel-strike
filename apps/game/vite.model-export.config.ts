import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    ssr: 'scripts/export-models.ts',
    outDir: '.perf/model-export',
    emptyOutDir: true,
    target: 'node24',
    minify: false,
    rolldownOptions: {
      output: { entryFileNames: 'export-models.mjs' },
    },
  },
});
