import type { Local, NewsFile, Scene } from './types'

/**
 * Every scene file there is, read at build time. One file per version, named after it:
 * src/whatsNew/scenes/<version>.tsx. scripts/check-whats-new.js holds the folder to exactly
 * one, the version being prepared, so an old drawing cannot ship with a new version.
 */
const FILES = import.meta.glob<NewsFile>('./scenes/*.tsx', { eager: true })

/** What a version draws on this device, and its line for what is not drawn. */
export interface News {
  scenes: Scene[]
  also: string | null
}

/** A sheet has room for three things drawn, with dots and Next between them. */
const AT_MOST = 3

/** The news of `version` among `files`, keyed by path as import.meta.glob gives them. */
export function newsFrom(files: Record<string, NewsFile>, version: string, local: Local): News {
  const file = Object.entries(files).find(([path]) => path.endsWith(`/${version}.tsx`))?.[1]
  if (!file) return { scenes: [], also: null }
  return {
    scenes: file.scenes.filter((scene) => scene.applies(local)).slice(0, AT_MOST),
    also: file.also ?? null,
  }
}

/** The news of `version`, from the scene files in the repository. */
export function newsFor(version: string, local: Local): News {
  return newsFrom(FILES, version, local)
}
