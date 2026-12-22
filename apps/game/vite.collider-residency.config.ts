import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    ssr: 'src/collider-residency-benchmark.ts',
    outDir: '.perf/collider-residency',
    emptyOutDir: true,
    target: 'node24',
    minify: false,
    rolldownOptions: { output: { entryFileNames: 'collider-residency-benchmark.mjs' } },
  },
  ssr: { noExternal: true },
});
