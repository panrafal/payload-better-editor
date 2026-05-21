export type SplitFieldPath = { parent: string; index: number } | null

export const splitFieldPath = (path: string): SplitFieldPath => {
  const lastDot = path.lastIndexOf('.')
  if (lastDot < 0) return null
  const tail = path.slice(lastDot + 1)
  if (!/^\d+$/.test(tail)) return null
  return { parent: path.slice(0, lastDot), index: Number(tail) }
}

/** Whether a form-state block path lives inside the configured (top-level) blocks array. */
export const isInsideBlocksField = (path: string, blocksField: string): boolean =>
  path === blocksField || path.startsWith(`${blocksField}.`)

/**
 * DOM id Payload gives an array/blocks row wrapper:
 * `${parentPath.replace(/\./g,'-')}-row-${index}` (ArrayRow.js / BlockRow.js).
 * Returns null when the path isn't a row path.
 */
export const rowDomId = (path: string): string | null => {
  const split = splitFieldPath(path)
  if (!split) return null
  return `${split.parent.split('.').join('-')}-row-${split.index}`
}
