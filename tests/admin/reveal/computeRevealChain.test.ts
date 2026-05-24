import { describe, expect, it } from 'vitest'
import type { ClientBlock, ClientField, FormState } from 'payload'
import { computeRevealChain } from '../../../src/admin/reveal/computeRevealChain'

const richText = (name: string, position?: 'sidebar'): ClientField =>
  ({ name, type: 'richText', admin: position ? { position } : undefined }) as unknown as ClientField

const group = (name: string, fields: ClientField[]): ClientField =>
  ({ name, type: 'group', fields }) as unknown as ClientField

const collapsible = (fields: ClientField[]): ClientField =>
  ({ type: 'collapsible', fields }) as unknown as ClientField

const block = (slug: string, fields: ClientField[]): ClientBlock =>
  ({ slug, fields }) as unknown as ClientBlock

const blocksField = (name: string, blocks: ClientBlock[]): ClientField =>
  ({ name, type: 'blocks', blocks }) as unknown as ClientField

const tabs = (
  entries: { name?: string; label?: string; fields: ClientField[] }[],
): ClientField => ({ type: 'tabs', tabs: entries }) as unknown as ClientField

const fs = (entries: Record<string, unknown>): FormState => entries as unknown as FormState

describe('computeRevealChain', () => {
  it('targets the Page tab with no steps for a top-level richText', () => {
    expect(computeRevealChain([richText('content')], 'content', fs({}))).toEqual({
      targetTab: 'page',
      steps: [],
    })
  })

  it('targets the Settings tab for a sidebar-positioned field', () => {
    expect(computeRevealChain([richText('notes', 'sidebar')], 'notes', fs({})).targetTab).toBe(
      'settings',
    )
  })

  it('records an unnamed-tab activation without consuming a path segment', () => {
    const docFields = [
      tabs([
        { label: 'Main', fields: [richText('content')] },
        { label: 'Other', fields: [richText('aside')] },
      ]),
    ]
    expect(computeRevealChain(docFields, 'content', fs({})).steps).toEqual([
      { kind: 'tab', tabIndex: 0, label: 'Main', name: undefined },
    ])
    expect(computeRevealChain(docFields, 'aside', fs({})).steps).toEqual([
      { kind: 'tab', tabIndex: 1, label: 'Other', name: undefined },
    ])
  })

  it('records a named-tab activation and consumes its name segment', () => {
    const docFields = [tabs([{ name: 'meta', label: 'Meta', fields: [richText('content')] }])]
    expect(computeRevealChain(docFields, 'meta.content', fs({})).steps).toEqual([
      { kind: 'tab', tabIndex: 0, label: 'Meta', name: 'meta' },
    ])
  })

  it('descends through groups (named) and collapsibles (transparent)', () => {
    const docFields = [group('seo', [collapsible([richText('description')])])]
    expect(computeRevealChain(docFields, 'seo.description', fs({}))).toEqual({
      targetTab: 'page',
      steps: [],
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
    expect(computeRevealChain(docFields, 'content', fs({})).steps).toEqual([
      { kind: 'tab', tabIndex: 0, label: 'Outer', name: undefined },
      { kind: 'tab', tabIndex: 0, label: 'Inner', name: undefined },
    ])
  })

  it('emits row steps for a block nested inside another block', () => {
    const docFields = [
      blocksField('content', [
        block('section', [blocksField('inner', [block('card', [richText('body')])])]),
      ]),
    ]
    const formFields = fs({
      content: { rows: [{ blockType: 'section' }] },
      'content.0.inner': { rows: [{ blockType: 'card' }, { blockType: 'card' }] },
    })
    expect(computeRevealChain(docFields, 'content.0.inner.1', formFields).steps).toEqual([
      { kind: 'row', domId: 'content-row-0' },
      { kind: 'row', domId: 'content-0-inner-row-1' },
    ])
  })

  it('activates a tab nested inside a block on the way to a richText field', () => {
    const docFields = [
      blocksField('content', [
        block('section', [tabs([{ label: 'Meta', fields: [richText('note')] }])]),
      ]),
    ]
    const formFields = fs({ content: { rows: [{ blockType: 'section' }] } })
    expect(computeRevealChain(docFields, 'content.0.note', formFields).steps).toEqual([
      { kind: 'row', domId: 'content-row-0' },
      { kind: 'tab', tabIndex: 0, label: 'Meta', name: undefined },
    ])
  })
})
