'use client'

import React, { useEffect } from 'react'
import { DocumentSettingsTab } from './DocumentSettingsTab'
import { DocumentMetaTab } from './DocumentMetaTab'
import { BlockSettingsTab } from './BlockSettingsTab'
import { useBlocksField } from '../../hooks/useBlocksField'

export type SidebarTabKey = 'page' | 'block' | 'settings'

export type SidebarProps = {
  selectedBlockPath: string | null
  onClearSelection: () => void
  onSelectPath: (path: string | null) => void
  forceFullWidthFields: boolean
  blocksField: string
  hideBlocksField: boolean
  addBelowRequestId?: number
  /** Controlled active tab — lifted so reveal-and-scroll can switch tabs. */
  tab: SidebarTabKey
  onTabChange: (tab: SidebarTabKey) => void
}

type TabKey = SidebarTabKey

const TABS: ReadonlyArray<{ key: TabKey; label: string }> = [
  { key: 'page', label: 'Page' },
  { key: 'block', label: 'Blocks' },
  { key: 'settings', label: 'Settings' },
]

const ROOT_CLASS = 'better-editor-sidebar'
const TAB_CLASS = `${ROOT_CLASS}__tab`

const tabId = (key: TabKey) => `better-editor-tab-${key}`
const panelId = (key: TabKey) => `better-editor-panel-${key}`

type SidebarTabProps = {
  tabKey: TabKey
  label: string
  active: boolean
  onSelect: (key: TabKey) => void
}

const SidebarTab: React.FC<SidebarTabProps> = ({ tabKey, label, active, onSelect }) => (
  <button
    type="button"
    role="tab"
    id={tabId(tabKey)}
    aria-selected={active}
    aria-controls={panelId(tabKey)}
    tabIndex={active ? 0 : -1}
    className={active ? `${TAB_CLASS} ${TAB_CLASS}--active` : TAB_CLASS}
    onClick={() => onSelect(tabKey)}
  >
    {label}
  </button>
)

export const Sidebar: React.FC<SidebarProps> = ({
  selectedBlockPath,
  onClearSelection,
  onSelectPath,
  forceFullWidthFields,
  blocksField,
  hideBlocksField,
  addBelowRequestId = 0,
  tab,
  onTabChange,
}) => {
  const { availableBlocks } = useBlocksField(blocksField)
  const hasBlocks = availableBlocks.length > 0
  const visibleTabs = hasBlocks ? TABS : TABS.filter((t) => t.key !== 'block')

  // Auto-jump to the block tab when the iframe selects a new block.
  useEffect(() => {
    if (selectedBlockPath && hasBlocks) onTabChange('block')
  }, [selectedBlockPath, hasBlocks, onTabChange])

  // Never leave the user stranded on a hidden Blocks tab.
  useEffect(() => {
    if (!hasBlocks && tab === 'block') onTabChange('page')
  }, [hasBlocks, tab, onTabChange])

  const className = forceFullWidthFields
    ? `${ROOT_CLASS} ${ROOT_CLASS}--force-full-width`
    : ROOT_CLASS

  return (
    <div className={className}>
      <div role="tablist" className={`${ROOT_CLASS}__tabs`}>
        {visibleTabs.map((t) => (
          <SidebarTab
            key={t.key}
            tabKey={t.key}
            label={t.label}
            active={tab === t.key}
            onSelect={onTabChange}
          />
        ))}
      </div>

      <div
        className={`${ROOT_CLASS}__content`}
        role="tabpanel"
        id={panelId(tab)}
        aria-labelledby={tabId(tab)}
        tabIndex={0}
      >
        {tab === 'page' && (
          <DocumentSettingsTab blocksField={blocksField} hideBlocksField={hideBlocksField} />
        )}
        {tab === 'block' && hasBlocks && (
          <BlockSettingsTab
            selectedBlockPath={selectedBlockPath}
            onClearSelection={onClearSelection}
            onSelectPath={onSelectPath}
            blocksField={blocksField}
            addBelowRequestId={addBelowRequestId}
          />
        )}
        {tab === 'settings' && <DocumentMetaTab />}
      </div>

      <SelectionAnnouncer selectedBlockPath={selectedBlockPath} />
    </div>
  )
}

// Off-screen live region announces block-selection changes to screen
// readers; visible UI updates handle sighted users via the tab switch.
const SelectionAnnouncer: React.FC<{ selectedBlockPath: string | null }> = ({
  selectedBlockPath,
}) => (
  <div role="status" aria-live="polite" aria-atomic="true" className="better-editor-sr-only">
    {selectedBlockPath ? `Block selected: ${selectedBlockPath}` : 'No block selected'}
  </div>
)
