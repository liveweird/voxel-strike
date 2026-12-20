import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    ssr: 'src/residency-benchmark.ts',
    outDir: '.perf/residency-benchmark',
    emptyOutDir: true,
    target: 'node24',
    minify: false,
    rolldownOptions: { output: { entryFileNames: 'residency-benchmark.mjs' } },
  },
  ssr: { noExternal: true },
});
