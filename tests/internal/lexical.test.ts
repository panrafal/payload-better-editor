import { describe, expect, it } from 'vitest'
import type { FormState } from 'payload'
import { findRichTextFieldContainingBlock } from '../../src/internal/lexical'

// Build a minimal Lexical state value with the given children.
const lexical = (children: unknown[]): { value: unknown } => ({
  value: { root: { type: 'root', children } },
})

const blockNode = (id: string) => ({ type: 'block', fields: { id, blockType: 'banner' } })
const para = (children: unknown[]) => ({ type: 'paragraph', children })

const state = (entries: Record<string, unknown>): FormState => entries as unknown as FormState

describe('findRichTextFieldContainingBlock', () => {
  it('finds a top-level block node by id', () => {
    const fields = state({
      content: lexical([para([{ type: 'text', text: 'hi' }]), blockNode('abc')]),
    })
    expect(findRichTextFieldContainingBlock(fields, 'abc')).toBe('content')
  })

  it('finds a block nested deeper in the tree', () => {
    const fields = state({
      body: lexical([para([para([blockNode('deep')])])]),
    })
    expect(findRichTextFieldContainingBlock(fields, 'deep')).toBe('body')
  })

  it('ignores non-lexical fields and returns null when absent', () => {
    const fields = state({
      title: { value: 'A title' },
      content: lexical([blockNode('other')]),
    })
    expect(findRichTextFieldContainingBlock(fields, 'missing')).toBeNull()
  })

  it('ignores inline blocks (only block-level nodes match)', () => {
    const fields = state({
      content: lexical([
        para([{ type: 'inlineBlock', fields: { id: 'inline-1' } }]),
      ]),
    })
    expect(findRichTextFieldContainingBlock(fields, 'inline-1')).toBeNull()
  })

  it('returns the right field when multiple richText fields exist', () => {
    const fields = state({
      intro: lexical([blockNode('a')]),
      outro: lexical([blockNode('b')]),
    })
    expect(findRichTextFieldContainingBlock(fields, 'b')).toBe('outro')
  })

  it('returns null for an empty id', () => {
    const fields = state({ content: lexical([blockNode('a')]) })
    expect(findRichTextFieldContainingBlock(fields, '')).toBeNull()
  })
})
