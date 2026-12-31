import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { releaseForBuild } from './scripts/release-for-build.js'
import { textZoom } from './scripts/text-zoom-css.js'

// Read version from package.json
const packageJson = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf-8'))

// What this version says after an update, and whether it says it at all (#194).
const release = releaseForBuild(__dirname, packageJson.version)

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Every font size times the phone's text size, which the page applies itself on Android
  // because the WebView's own text zoom leaves em behind (scripts/text-zoom-css.js).
  css: { postcss: { plugins: [textZoom()] } },
  define: {
    __APP_VERSION__: JSON.stringify(packageJson.version),
    __RELEASE_NOTE__: JSON.stringify(release.note),
    __RELEASE_IS_QUIET__: JSON.stringify(release.quiet),
    __NEWS_OF__: JSON.stringify(release.newsOf),
  },
})
