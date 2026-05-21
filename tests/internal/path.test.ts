import { describe, expect, it } from 'vitest'
import { splitFieldPath, isInsideBlocksField, rowDomId } from '../../src/internal/path'

describe('splitFieldPath', () => {
  it('splits a normal blocks-row path', () => {
    expect(splitFieldPath('layout.0')).toEqual({ parent: 'layout', index: 0 })
    expect(splitFieldPath('layout.7')).toEqual({ parent: 'layout', index: 7 })
  })

  it('splits a deeply nested path', () => {
    expect(splitFieldPath('layout.0.columns.2')).toEqual({
      parent: 'layout.0.columns',
      index: 2,
    })
  })

  it('returns null when there is no dot', () => {
    expect(splitFieldPath('layout')).toBeNull()
    expect(splitFieldPath('')).toBeNull()
  })

  it('returns null when the trailing segment is not a non-negative integer', () => {
    expect(splitFieldPath('layout.abc')).toBeNull()
    expect(splitFieldPath('layout.-1')).toBeNull()
    expect(splitFieldPath('layout.')).toBeNull()
  })

  it('only splits on the last dot (so x.1.5 keeps x.1 as the parent)', () => {
    expect(splitFieldPath('layout.1.5')).toEqual({ parent: 'layout.1', index: 5 })
  })
})

describe('isInsideBlocksField', () => {
  it('matches the field itself and its descendants', () => {
    expect(isInsideBlocksField('layout', 'layout')).toBe(true)
    expect(isInsideBlocksField('layout.0', 'layout')).toBe(true)
    expect(isInsideBlocksField('layout.0.columns.1', 'layout')).toBe(true)
  })

  it('does not match other fields', () => {
    expect(isInsideBlocksField('gallery.0', 'layout')).toBe(false)
    expect(isInsideBlocksField('layoutExtra.0', 'layout')).toBe(false)
    expect(isInsideBlocksField('content', 'layout')).toBe(false)
  })
})

describe('rowDomId', () => {
  it('builds the Payload row wrapper id from a row path', () => {
    expect(rowDomId('gallery.2')).toBe('gallery-row-2')
    expect(rowDomId('extras.0.items.3')).toBe('extras-0-items-row-3')
  })

  it('returns null for a non-row path', () => {
    expect(rowDomId('content')).toBeNull()
    expect(rowDomId('')).toBeNull()
  })
})
