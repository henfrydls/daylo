import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { releaseForBuild } from './scripts/release-for-build.js'

// Read version from package.json for tests
const packageJson = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8'))

// What this version says after an update, and whether it says it at all (#194).
const release = releaseForBuild(__dirname, packageJson.version)

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
    __RELEASE_NOTE__: JSON.stringify(release.note),
    __RELEASE_IS_QUIET__: JSON.stringify(release.quiet),
    __NEWS_OF__: JSON.stringify(release.newsOf),
  },
  test: {
    // Las pruebas corren donde vive la gente, no en UTC.
    //
    // CI corre en UTC y esta maquina en UTC-4, asi que cualquier fallo de fecha que nazca
    // de confundir el dia UTC con el dia local es invisible justo donde se comprueba todo.
    // Kolkata porque es media hora: un desfase de media hora rompe tambien la aritmetica
    // que sobrevive a los desfases enteros, y porque el 48 % de las sesiones de la Store
    // salen de ahi.
    env: { TZ: 'Asia/Kolkata' },
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: true,
    // Glob paths, not bare names: '.claude' keeps old copies of the repo from
    // agent sessions and vitest was picking them up, failing tests that pass here.
    exclude: ['**/node_modules/**', '**/dist/**', '**/.claude/**', 'e2e/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      exclude: [
        'node_modules/',
        'src/test/',
        '**/*.d.ts',
        '**/*.config.*',
        // Re-export barrels: they have no logic to cover.
        // There used to be a generic '**/index.ts' that also excluded
        // src/store/index.ts, that is, the whole store: the file with the most
        // logic in the project was left out of the coverage threshold. The
        // storage durability defect lived right there, unmeasured.
        'src/components/**/index.ts',
        'src/hooks/index.ts',
        'src/types/index.ts',
      ],
      thresholds: {
        statements: 80,
        branches: 80,
        functions: 80,
        lines: 80,
      },
    },
  },
})
