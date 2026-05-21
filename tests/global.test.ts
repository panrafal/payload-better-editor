import { describe, expect, it } from 'vitest'
import type { Field } from 'payload'
import { buildBetterEditorSettingsGlobal } from '../src/global'

// Walks the global's field tree (including tabs) to find a named field.
const findField = (fields: Field[], name: string): Field | undefined => {
  for (const field of fields) {
    if ('name' in field && field.name === name) return field
    if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        const found = findField(tab.fields, name)
        if (found) return found
      }
    }
    if (field.type === 'row' || field.type === 'collapsible' || field.type === 'group') {
      const found = findField(field.fields, name)
      if (found) return found
    }
  }
  return undefined
}

const sidebarPositionDefault = (global: ReturnType<typeof buildBetterEditorSettingsGlobal>) => {
  const field = findField(global.fields, 'sidebarPosition')
  expect(field).toBeDefined()
  return (field as { defaultValue?: unknown }).defaultValue
}

describe('buildBetterEditorSettingsGlobal', () => {
  it('defaults the sidebar position to "right" when no option is given', () => {
    expect(sidebarPositionDefault(buildBetterEditorSettingsGlobal())).toBe('right')
  })

  it('uses the configured default sidebar position', () => {
    expect(sidebarPositionDefault(buildBetterEditorSettingsGlobal({ defaultSidebarPosition: 'left' }))).toBe(
      'left',
    )
  })

  it('still defaults to "right" when explicitly passed', () => {
    expect(
      sidebarPositionDefault(buildBetterEditorSettingsGlobal({ defaultSidebarPosition: 'right' })),
    ).toBe('right')
  })
})
