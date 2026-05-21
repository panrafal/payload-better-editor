'use client'

import { useMemo } from 'react'
import type { ClientBlock, ClientField } from 'payload'
import { useConfig } from '@payloadcms/ui'
import { useDocConfig } from './useDocConfig'
import { findNamedField, resolveFieldBlocks } from '../admin/blocks/schema'

export type BlocksFieldInfo = {
  field: ClientField | null
  schemaPath: string
  availableBlocks: ClientBlock[]
}

/**
 * Locates the configured blocks field on the current document and resolves its
 * available block configs. Shared by the sidebar (to decide whether to show the
 * Blocks tab) and `BlockSettingsTab` (to render the add-block UI).
 */
export const useBlocksField = (blocksField: string): BlocksFieldInfo => {
  const { fields: docFields, slug: docSlug } = useDocConfig()
  const { config } = useConfig()
  const blocksMap = (config as { blocksMap?: Record<string, ClientBlock> })?.blocksMap
  return useMemo(() => {
    if (!docFields) return { field: null, schemaPath: '', availableBlocks: [] }
    const info = findNamedField(docFields, blocksField, docSlug || '')
    const field = info?.field ?? null
    const availableBlocks =
      field && field.type === 'blocks' ? resolveFieldBlocks(field, blocksMap) : []
    return { field, schemaPath: info?.schemaPath || '', availableBlocks }
  }, [docFields, docSlug, blocksField, blocksMap])
}
