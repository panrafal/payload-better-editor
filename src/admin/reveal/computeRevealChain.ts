import type { ClientField, ClientTab, FormState } from 'payload'
import { resolveFieldBlocks, type BlocksMap } from '../blocks/schema'

export type RevealStep =
  | { kind: 'tab'; tabIndex: number; label?: string; name?: string }
  | { kind: 'row'; domId: string }

export type RevealChain = {
  /** Which sidebar tab renders this field. */
  targetTab: 'page' | 'settings'
  /** Ordered document→target steps to mount + open the path to the target. */
  steps: RevealStep[]
}

const tabHasName = (tab: ClientTab): tab is ClientTab & { name: string } =>
  typeof (tab as { name?: unknown }).name === 'string'

const tabLabel = (tab: ClientTab): string | undefined => {
  const label = (tab as { label?: unknown }).label
  return typeof label === 'string' ? label : undefined
}

const tabName = (tab: ClientTab): string | undefined =>
  tabHasName(tab) ? tab.name : undefined

const isNumeric = (s: string | undefined): boolean => s !== undefined && /^\d+$/.test(s)

// Position of the top-level container leading to the field, to pick Page vs
// Settings. Descends transparent containers and tabs to find the field/tab
// matching the first segment.
const topLevelPosition = (
  fields: ClientField[],
  seg: string,
): 'sidebar' | undefined => {
  for (const field of fields) {
    if (!field || typeof field !== 'object') continue
    if ('name' in field && typeof field.name === 'string' && field.name === seg) {
      const position = (field as { admin?: { position?: string } }).admin?.position
      return position === 'sidebar' ? 'sidebar' : undefined
    }
    if (field.type === 'collapsible' || field.type === 'row') {
      const inner = topLevelPosition(field.fields, seg)
      if (inner) return inner
    }
    if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        if (tabHasName(tab) && tab.name === seg) return undefined // tabs have no sidebar position
        if (!tabHasName(tab)) {
          const inner = topLevelPosition(tab.fields, seg)
          if (inner) return inner
        }
      }
    }
  }
  return undefined
}

/**
 * Walk the full path document→target, emitting a `tab` step for every `tabs`
 * ancestor crossed and a `row` step for every array/blocks index segment. The
 * walk descends into array item fields and into blocks rows (resolving the
 * row's `blockType` from form state so the right block's fields are searched).
 * Returns whether the target was located; `steps` is built in place and
 * back-tracked when a `tabs` branch dead-ends.
 */
const walk = (
  fields: ClientField[],
  segments: string[],
  dataParts: string[],
  steps: RevealStep[],
  formFields: FormState,
  blocksMap?: BlocksMap,
): boolean => {
  if (segments.length === 0) return true
  const seg = segments[0]
  const rest = segments.slice(1)

  for (const field of fields) {
    if (!field || typeof field !== 'object') continue

    if ('name' in field && typeof field.name === 'string' && field.name === seg) {
      if (field.type === 'group') {
        return walk(field.fields, rest, [...dataParts, seg], steps, formFields, blocksMap)
      }

      if (field.type === 'array' || field.type === 'blocks') {
        if (!isNumeric(rest[0])) return true // the field itself is the target
        const index = Number(rest[0])
        const parentPath = [...dataParts, seg]
        steps.push({ kind: 'row', domId: `${parentPath.join('-')}-row-${index}` })

        const afterIndex = rest.slice(1)
        if (afterIndex.length === 0) return true // the row is the target

        let childFields: ClientField[] | null = null
        if (field.type === 'array') {
          childFields = field.fields
        } else {
          const rows = formFields[parentPath.join('.')]?.rows
          const blockType = Array.isArray(rows)
            ? (rows[index] as { blockType?: string } | undefined)?.blockType
            : undefined
          const blocks = resolveFieldBlocks(field, blocksMap)
          childFields = (blockType && blocks.find((b) => b.slug === blockType)?.fields) || null
        }
        if (!childFields) return true // can't descend; the row step is as far as we go

        return walk(
          childFields,
          afterIndex,
          [...parentPath, String(index)],
          steps,
          formFields,
          blocksMap,
        )
      }

      // Leaf field (richText, text, …) — reached the target's container field.
      return true
    }

    if (field.type === 'collapsible' || field.type === 'row') {
      if (walk(field.fields, segments, dataParts, steps, formFields, blocksMap)) return true
      continue
    }

    if (field.type === 'tabs') {
      for (let t = 0; t < field.tabs.length; t += 1) {
        const tab = field.tabs[t]
        const step: RevealStep = { kind: 'tab', tabIndex: t, label: tabLabel(tab), name: tabName(tab) }
        const mark = steps.length
        if (tabHasName(tab)) {
          if (tab.name === seg) {
            steps.push(step)
            if (walk(tab.fields, rest, [...dataParts, seg], steps, formFields, blocksMap)) {
              return true
            }
            steps.length = mark
          }
          // Named tab with a different name: its contents live under its own name.
        } else {
          steps.push(step)
          if (walk(tab.fields, segments, dataParts, steps, formFields, blocksMap)) return true
          steps.length = mark
        }
      }
    }
  }
  return false
}

/**
 * Given the document field schema and a target field path, compute which
 * sidebar tab renders it and the ordered steps (tab activations + row
 * expansions) needed to mount and open the whole path. `steps` is empty for a
 * top-level field with no `tabs`/array/blocks ancestors.
 */
export const computeRevealChain = (
  docFields: ClientField[],
  fieldPath: string,
  formFields: FormState,
  blocksMap?: BlocksMap,
): RevealChain => {
  const segments = fieldPath.split('.')
  const targetTab =
    segments.length > 0 && topLevelPosition(docFields, segments[0]) === 'sidebar'
      ? 'settings'
      : 'page'
  const steps: RevealStep[] = []
  walk(docFields, segments, [], steps, formFields, blocksMap)
  return { targetTab, steps }
}
