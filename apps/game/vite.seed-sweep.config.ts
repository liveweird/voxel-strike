import { defineConfig } from 'vite';

/** Bundle workspace kernels once for a reproducible engine-independent seed sweep. */
export default defineConfig({
  build: {
    ssr: 'src/sortie-seed-sweep.ts',
    outDir: '.perf/seed-sweep',
    emptyOutDir: true,
    target: 'node24',
    minify: false,
    rolldownOptions: {
      output: { entryFileNames: 'sortie-seed-sweep.mjs' },
    },
  },
  ssr: { noExternal: true },
});
