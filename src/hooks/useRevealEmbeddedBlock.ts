'use client'

import { useCallback } from 'react'
import { useAllFormFields } from '@payloadcms/ui'
import type { FormState } from 'payload'
import { useDocConfig } from './useDocConfig'
import { useLatestRef } from './useLatestRef'
import { findRichTextFieldContainingBlock } from '../internal/lexical'
import { computeRevealChain, type RevealChain, type RevealTabStep } from '../admin/reveal/computeRevealChain'

const SIDEBAR_CONTENT = '.better-editor-sidebar__content'
const TABS_FIELD = '.tabs-field'
const TABS_CONTENT = '.tabs-field__content-wrap'
const TAB_BUTTON = 'button.tabs-field__tab-button'
const TAB_BUTTON_ACTIVE = 'tabs-field__tab-button--active'
const COLLAPSIBLE_COLLAPSED = 'collapsible--collapsed'
const COLLAPSIBLE_TOGGLE = 'button.collapsible__toggle'
const HIGHLIGHT_CLASS = 'better-editor-reveal-highlight'
const HIGHLIGHT_MS = 1800

const isDev = process.env.NODE_ENV !== 'production'

// Payload renders each embedded block as `<div data-block-drawer-slug>` whose
// value is `drawer_{depth}_lexical-blocks-create-{editorUuid}-{blockId}` (see
// formatDrawerSlug). Match the block-level marker and the trailing id —
// `lexical-blocks-create-` (not `lexical-inline-blocks-create-`) excludes
// inline blocks.
const blockAnchorSelector = (id: string): string =>
  `[data-block-drawer-slug*="lexical-blocks-create-"][data-block-drawer-slug$="-${id}"]`

const nextFrame = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()))

// Poll for an element within `root` until it appears or the attempt budget is
// spent. Polling (vs MutationObserver) keeps the flow simple and survives the
// async tab/collapsible mounts we trigger between checks.
const waitFor = async (
  find: () => HTMLElement | null,
  tries = 40,
): Promise<HTMLElement | null> => {
  for (let i = 0; i < tries; i += 1) {
    const el = find()
    if (el) return el
    await nextFrame()
  }
  return find()
}

// The collapsible's *own* toggle (not one belonging to a nested collapsible).
const ownToggle = (collapsible: HTMLElement): HTMLElement | null => {
  const toggles = collapsible.querySelectorAll<HTMLElement>(COLLAPSIBLE_TOGGLE)
  for (const toggle of toggles) {
    if (toggle.closest('.collapsible') === collapsible) return toggle
  }
  return null
}

// Expand every collapsed collapsible/array-row/blocks-row ancestor so the
// target becomes visible and scrollable. Rows stay mounted while collapsed, so
// this is purely about visibility.
const expandAncestors = (anchor: HTMLElement): void => {
  let el: HTMLElement | null = anchor.parentElement
  while (el) {
    if (el.classList?.contains(COLLAPSIBLE_COLLAPSED)) {
      ownToggle(el)?.click()
    }
    el = el.parentElement
  }
}

// Activate one Payload `tabs` group's target tab within `scope`. Prefer
// matching the tab button by label (robust across reordering); fall back to
// button index within the first tabs group in scope. Returns the content
// element to narrow the scope for the next (inner) step.
const activateTab = (scope: HTMLElement, step: RevealTabStep): HTMLElement => {
  const buttons = Array.from(scope.querySelectorAll<HTMLElement>(TAB_BUTTON))
  let button: HTMLElement | undefined
  if (step.label) {
    button = buttons.find((b) => b.textContent?.trim() === step.label)
  }
  if (!button) {
    const group = scope.querySelector<HTMLElement>(TABS_FIELD)
    button = group
      ? Array.from(group.querySelectorAll<HTMLElement>(TAB_BUTTON))[step.tabIndex]
      : undefined
  }
  if (!button) return scope
  if (!button.classList.contains(TAB_BUTTON_ACTIVE)) button.click()
  const field = button.closest<HTMLElement>(TABS_FIELD)
  return field?.querySelector<HTMLElement>(TABS_CONTENT) ?? scope
}

// Scroll the target into view *within the sidebar only*. `scrollIntoView`
// bubbles to every scrollable ancestor — including the admin `__main-wrapper`
// the overlay is absolutely positioned in — which would drag the native edit
// view into view and displace the overlay. Adjusting the container's scrollTop
// directly keeps the scroll contained.
const scrollWithinSidebar = (target: HTMLElement): void => {
  const container = target.closest<HTMLElement>(SIDEBAR_CONTENT)
  if (!container) {
    target.scrollIntoView({ block: 'center' })
    return
  }
  const cRect = container.getBoundingClientRect()
  const tRect = target.getBoundingClientRect()
  const top =
    container.scrollTop +
    (tRect.top - cRect.top) -
    (container.clientHeight - tRect.height) / 2
  container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
}

const highlight = (el: HTMLElement): void => {
  el.classList.add(HIGHLIGHT_CLASS)
  window.setTimeout(() => el.classList.remove(HIGHLIGHT_CLASS), HIGHLIGHT_MS)
}

export type UseRevealEmbeddedBlockArgs = {
  /** Switch the sidebar to the tab that renders document fields. */
  onSetTab: (tab: 'page' | 'settings') => void
}

export type UseRevealEmbeddedBlockReturn = {
  revealEmbedded: (blockId: string) => void
}

/**
 * Reveal a richText-embedded block in the native Page/Settings fields and
 * scroll to it: switch tabs, activate any `tabs` ancestors, expand collapsed
 * rows, then scroll + briefly highlight. Editing then happens through Payload's
 * own inline richText UI — no write-back here.
 */
export const useRevealEmbeddedBlock = ({
  onSetTab,
}: UseRevealEmbeddedBlockArgs): UseRevealEmbeddedBlockReturn => {
  const [allFields] = useAllFormFields()
  const { fields: docFields } = useDocConfig()

  const allFieldsRef = useLatestRef(allFields)
  const docFieldsRef = useLatestRef(docFields)
  const onSetTabRef = useLatestRef(onSetTab)

  const revealEmbedded = useCallback(
    (blockId: string) => {
      const allFieldsNow = allFieldsRef.current as FormState
      const docFieldsNow = docFieldsRef.current
      const fieldPath = findRichTextFieldContainingBlock(allFieldsNow, blockId)
      if (!fieldPath || !docFieldsNow) {
        if (isDev) {
          console.warn(
            `[better-editor] clicked block "${blockId}" is not in the main blocks array and no richText field on the page contains it — if it's embedded in rich text, wrap its JSX converter with \`data-better-editor-id={node.fields.id}\`. Inline blocks are not supported.`,
          )
        }
        return
      }

      const chain: RevealChain = computeRevealChain(docFieldsNow, fieldPath)
      onSetTabRef.current(chain.targetTab)

      void (async () => {
        // The native Payload edit view is still mounted behind the overlay, so
        // the same richText editor (and its `data-block-drawer-slug` markers)
        // exists twice in the document. Every lookup must stay inside the
        // better-editor sidebar, or we'd grab the native copy and scroll the
        // admin wrapper behind the overlay.
        const sidebarRoot = await waitFor(
          () => document.querySelector<HTMLElement>(SIDEBAR_CONTENT),
        )
        if (!sidebarRoot) return
        let scope = sidebarRoot

        for (const step of chain.tabSteps) {
          // Let the tab content mount before searching for the next group.
          await nextFrame()
          scope = activateTab(scope, step)
          await nextFrame()
        }

        // Switching to the Page tab mounts the richText editor, which computes
        // each block's form state (sometimes via a server call) before the
        // block element appears — allow a generous budget here.
        const anchor = await waitFor(
          () => sidebarRoot.querySelector<HTMLElement>(blockAnchorSelector(blockId)),
          180,
        )
        if (!anchor) {
          if (isDev) {
            console.warn(
              `[better-editor] could not locate embedded block "${blockId}" in the admin after revealing its field — it may be inside an unsupported dynamic tab layout.`,
            )
          }
          return
        }

        expandAncestors(anchor)
        await nextFrame()

        // `data-block-drawer-slug` sits on a `display:contents` wrapper with no
        // box of its own; scroll/highlight its first real child instead.
        const target = (anchor.firstElementChild as HTMLElement) ?? anchor
        scrollWithinSidebar(target)
        highlight(target)
      })()
    },
    [allFieldsRef, docFieldsRef, onSetTabRef],
  )

  return { revealEmbedded }
}
