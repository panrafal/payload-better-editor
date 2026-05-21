import { describe, expect, it } from 'vitest'
import type { ClientField } from 'payload'
import { computeRevealChain } from '../../../src/admin/reveal/computeRevealChain'

const richText = (name: string, position?: 'sidebar'): ClientField =>
  ({ name, type: 'richText', admin: position ? { position } : undefined }) as unknown as ClientField

const group = (name: string, fields: ClientField[]): ClientField =>
  ({ name, type: 'group', fields }) as unknown as ClientField

const collapsible = (fields: ClientField[]): ClientField =>
  ({ type: 'collapsible', fields }) as unknown as ClientField

const tabs = (
  entries: { name?: string; label?: string; fields: ClientField[] }[],
): ClientField => ({ type: 'tabs', tabs: entries }) as unknown as ClientField

describe('computeRevealChain', () => {
  it('targets the Page tab with no steps for a top-level richText', () => {
    const docFields = [richText('content')]
    expect(computeRevealChain(docFields, 'content')).toEqual({
      targetTab: 'page',
      tabSteps: [],
    })
  })

  it('targets the Settings tab for a sidebar-positioned field', () => {
    const docFields = [richText('notes', 'sidebar')]
    expect(computeRevealChain(docFields, 'notes').targetTab).toBe('settings')
  })

  it('records an unnamed-tab activation without consuming a path segment', () => {
    const docFields = [
      tabs([
        { label: 'Main', fields: [richText('content')] },
        { label: 'Other', fields: [richText('aside')] },
      ]),
    ]
    expect(computeRevealChain(docFields, 'content')).toEqual({
      targetTab: 'page',
      tabSteps: [{ tabIndex: 0, label: 'Main', name: undefined }],
    })
    expect(computeRevealChain(docFields, 'aside').tabSteps).toEqual([
      { tabIndex: 1, label: 'Other', name: undefined },
    ])
  })

  it('records a named-tab activation and consumes its name segment', () => {
    const docFields = [
      tabs([
        { name: 'meta', label: 'Meta', fields: [richText('content')] },
      ]),
    ]
    expect(computeRevealChain(docFields, 'meta.content').tabSteps).toEqual([
      { tabIndex: 0, label: 'Meta', name: 'meta' },
    ])
  })

  it('descends through groups (named) and collapsibles (transparent)', () => {
    const docFields = [group('seo', [collapsible([richText('description')])])]
    expect(computeRevealChain(docFields, 'seo.description')).toEqual({
      targetTab: 'page',
      tabSteps: [],
    })
  })

  it('handles tabs nested inside tabs', () => {
    const docFields = [
      tabs([
        {
          label: 'Outer',
          fields: [tabs([{ label: 'Inner', fields: [richText('content')] }])],
        },
      ]),
    ]
    expect(computeRevealChain(docFields, 'content').tabSteps).toEqual([
      { tabIndex: 0, label: 'Outer', name: undefined },
      { tabIndex: 0, label: 'Inner', name: undefined },
    ])
  })
})
