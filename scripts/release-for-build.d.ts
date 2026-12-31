/** See release-for-build.js. */
export interface NewsOf {
  version: string
  note: string
}
export function releaseForBuild(
  root: string,
  version: string
): { note: string; quiet: boolean; newsOf: NewsOf | null }
export function readNewsOf(root: string): NewsOf | { problem: string } | null
export function isOlder(a: string, b: string): boolean
