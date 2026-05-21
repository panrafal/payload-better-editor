import type { ClientField, ClientTab } from 'payload'

export type RevealTabStep = {
  /** Index of the target tab within its `tabs` group (button order). */
  tabIndex: number
  /** Tab label as a plain string, when available — used for robust DOM matching. */
  label?: string
  /** Named-tab name, when the tab carries one. */
  name?: string
}

export type RevealChain = {
  /** Which sidebar tab renders this field. */
  targetTab: 'page' | 'settings'
  /** Payload `tabs` to activate, document→field order. */
  tabSteps: RevealTabStep[]
}

const tabHasName = (tab: ClientTab): tab is ClientTab & { name: string } =>
  typeof (tab as { name?: unknown }).name === 'string'

const tabName = (tab: ClientTab): string | undefined =>
  tabHasName(tab) ? tab.name : undefined

const tabLabel = (tab: ClientTab): string | undefined => {
  const label = (tab as { label?: unknown }).label
  return typeof label === 'string' ? label : undefined
}

const isNumeric = (s: string | undefined): boolean => s !== undefined && /^\d+$/.test(s)

/**
 * Collect the `tabs` activations needed to reach the field addressed by
 * `segments`, descending document→field. Transparent containers (unnamed tabs,
 * collapsible, row) are crossed without consuming a segment; named tabs and
 * groups consume their name segment. Stops at the first array/blocks index
 * segment (best-effort): those rows are already mounted, so only tab
 * activation — handled here — matters for reaching the field. Returns null when
 * the segment can't be located in this subtree.
 */
const collectTabSteps = (
  fields: ClientField[],
  segments: string[],
): RevealTabStep[] | null => {
  if (segments.length === 0) return []
  const seg = segments[0]

  for (const field of fields) {
    if (!field || typeof field !== 'object') continue

    if ('name' in field && typeof field.name === 'string' && field.name === seg) {
      if (field.type === 'group') {
        const res = collectTabSteps(field.fields, segments.slice(1))
        if (res) return res
        continue
      }
      // Reached the addressed field (richText leaf, or an array/blocks whose
      // remaining index segments we don't need to activate tabs for).
      return []
    }

    if (field.type === 'collapsible' || field.type === 'row') {
      const res = collectTabSteps(field.fields, segments)
      if (res) return res
      continue
    }

    if (field.type === 'tabs') {
      for (let t = 0; t < field.tabs.length; t += 1) {
        const tab = field.tabs[t]
        const step: RevealTabStep = { tabIndex: t, label: tabLabel(tab), name: tabName(tab) }
        if (tabHasName(tab)) {
          if (tab.name === seg) {
            const res = collectTabSteps(tab.fields, segments.slice(1))
            if (res) return [step, ...res]
          }
          // Named tab with a different name: its contents live under its own
          // name, so `seg` isn't inside it transparently.
        } else {
          const res = collectTabSteps(tab.fields, segments)
          if (res) return [step, ...res]
        }
      }
    }
  }
  return null
}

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
 * Given the document field schema and a richText field's form-state path,
 * compute which sidebar tab renders it and the `tabs` activations needed to
 * mount it. `tabSteps` is empty for fields not behind any Payload `tabs`.
 */
export const computeRevealChain = (
  docFields: ClientField[],
  fieldPath: string,
): RevealChain => {
  const segments = fieldPath.split('.').filter((s) => !isNumeric(s))
  const targetTab =
    segments.length > 0 && topLevelPosition(docFields, segments[0]) === 'sidebar'
      ? 'settings'
      : 'page'
  const tabSteps = collectTabSteps(docFields, segments) ?? []
  return { targetTab, tabSteps }
}
