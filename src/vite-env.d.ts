/// <reference types="vite/client" />

/**
 * App version injected by Vite at build time from package.json
 */
declare const __APP_VERSION__: string

/** This version's one line, from changelog.d/RELEASE-NOTE.md at build time (#194). */
declare const __RELEASE_NOTE__: string

/** Whether this version ships in silence: changelog.d/SILENT names it (#194). */
declare const __RELEASE_IS_QUIET__: boolean
/** The news a version in silence carries of an older one (changelog.d/NEWS-OF), or null. */
declare const __NEWS_OF__: { version: string; note: string } | null
