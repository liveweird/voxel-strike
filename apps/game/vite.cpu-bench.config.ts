import { defineConfig } from 'vitest/config';

/** Bundle the benchmark and workspace kernels once so Vitest's module export getters
 * do not contribute to every hot voxel lookup or fixed-tick call. */
export default defineConfig({
  build: {
    ssr: 'src/voxel-core.bench.ts',
    outDir: '.perf',
    emptyOutDir: true,
    target: 'node24',
    minify: false,
    rolldownOptions: {
      output: { entryFileNames: 'voxel-core.bench.mjs' },
    },
  },
  ssr: { noExternal: true, external: ['vitest'] },
  test: {
    benchmark: { include: ['.perf/voxel-core.bench.mjs'] },
    experimental: { viteModuleRunner: false },
  },
});
