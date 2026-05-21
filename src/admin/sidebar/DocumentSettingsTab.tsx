'use client'

import React, { useCallback } from 'react'
import type { ClientField, ClientTab } from 'payload'
import { DocumentFieldsTab } from './DocumentFieldsTab'
import { useBlocksField } from '../../hooks/useBlocksField'

const isNotSidebar = (f: ClientField): boolean =>
  !('admin' in f) || f.admin?.position !== 'sidebar'

// The Blocks tab owns editing of the configured `blocksField`; removing only
// that one field here avoids rendering it twice while leaving every other field
// (including unrelated `blocks` fields) inline in this tab. Matching by object
// identity keeps this consistent with what the Blocks tab can actually reach:
// when `useBlocksField` can't resolve the field, `target` is null and nothing
// is stripped.
const stripField = (fields: ClientField[], target: ClientField): ClientField[] => {
  const result: ClientField[] = []
  for (const field of fields) {
    if (field === target) continue

    const type = field.type

    if (type === 'tabs') {
      const newTabs: ClientTab[] = []
      for (const tab of field.tabs) {
        const inner = stripField(tab.fields ?? [], target)
        if (inner.length > 0) newTabs.push({ ...tab, fields: inner })
      }
      if (newTabs.length === 0) continue
      result.push({ ...field, tabs: newTabs })
      continue
    }

    if (type === 'collapsible' || type === 'row' || type === 'group') {
      const inner = stripField(field.fields, target)
      if (inner.length === 0) continue
      result.push({ ...field, fields: inner })
      continue
    }

    result.push(field)
  }
  return result
}

type DocumentSettingsTabProps = {
  blocksField: string
  hideBlocksField: boolean
}

export const DocumentSettingsTab: React.FC<DocumentSettingsTabProps> = ({
  blocksField,
  hideBlocksField,
}) => {
  const { field } = useBlocksField(blocksField)
  const target = hideBlocksField ? field : null
  const transform = useCallback(
    (fields: ClientField[]) => (target ? stripField(fields, target) : fields),
    [target],
  )

  return (
    <DocumentFieldsTab
      filter={isNotSidebar}
      transform={target ? transform : undefined}
      emptyText="No document-level fields found."
    />
  )
}
