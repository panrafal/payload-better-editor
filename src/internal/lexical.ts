import type { FormState } from 'payload'

// Minimal shape of the bits of a Lexical serialized state we care about. The
// editor stores its whole JSON tree as the richText field's form-state `value`.
type LexicalNode = {
  type?: string
  children?: unknown
  fields?: { id?: unknown }
}

type LexicalState = {
  root?: { children?: unknown }
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null

const asNodeArray = (v: unknown): LexicalNode[] =>
  Array.isArray(v) ? (v.filter(isRecord) as LexicalNode[]) : []

// Depth-first search for a block-level node (`type: 'block'`) whose
// `fields.id` matches. Inline blocks (`type: 'inlineBlock'`) are intentionally
// ignored — they're out of scope.
const containsBlockId = (children: unknown, blockId: string): boolean => {
  for (const node of asNodeArray(children)) {
    if (node.type === 'block' && isRecord(node.fields) && node.fields.id === blockId) {
      return true
    }
    if (node.children && containsBlockId(node.children, blockId)) return true
  }
  return false
}

const looksLikeLexicalState = (value: unknown): value is LexicalState =>
  isRecord(value) && isRecord((value as LexicalState).root)

/**
 * Find which richText field's value holds a Lexical block-node with the given
 * id. Returns the field path (the form-state key), or null when no richText
 * field contains it. The full Lexical JSON — including every embedded block's
 * `fields` — always lives in form state, so this works regardless of whether
 * the editor is currently mounted in the DOM.
 */
export const findRichTextFieldContainingBlock = (
  allFields: FormState,
  blockId: string,
): string | null => {
  if (!blockId) return null
  for (const key of Object.keys(allFields)) {
    const value = allFields[key]?.value
    if (!looksLikeLexicalState(value)) continue
    if (containsBlockId(value.root?.children, blockId)) return key
  }
  return null
}
