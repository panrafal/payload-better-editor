'use client'

import { useCallback } from 'react'
import { useAllFormFields } from '@payloadcms/ui'
import type { ClientField, FormState } from 'payload'
import { useDocConfig } from './useDocConfig'
import { useLatestRef } from './useLatestRef'
import { rowDomId } from '../internal/path'
import { findRichTextFieldContainingBlock } from '../internal/lexical'
import { computeRevealChain, type RevealTabStep } from '../admin/reveal/computeRevealChain'

const SIDEBAR_CONTENT = '.better-editor-sidebar__content'
const TABS_FIELD = '.tabs-field'
const TABS_CONTENT = '.tabs-field__content-wrap'
const TAB_BUTTON = 'button.tabs-field__tab-button'
const TAB_BUTTON_ACTIVE = 'tabs-field__tab-button--active'
const COLLAPSIBLE = '.collapsible'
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

// Poll for an element until it appears or the attempt budget is spent. Polling
// (vs MutationObserver) keeps the flow simple and survives the async tab /
// collapsible mounts we trigger between checks.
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
    if (toggle.closest(COLLAPSIBLE) === collapsible) return toggle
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

// Expand the anchor's own collapsible (a block/array row is collapsed by
// default), so its fields are visible for editing after we scroll to it.
const expandSelf = (anchor: HTMLElement): void => {
  const own = anchor.matches(COLLAPSIBLE_COLLAPSED)
    ? anchor
    : anchor.querySelector<HTMLElement>(`:scope ${COLLAPSIBLE}.${COLLAPSIBLE_COLLAPSED}`)
  if (own && own.classList.contains(COLLAPSIBLE_COLLAPSED)) ownToggle(own)?.click()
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

type RevealOptions = {
  /** Field path used to compute the tab-activation chain + target tab. */
  chainFieldPath: string
  /** Locate the anchor element within the sidebar once mounted. */
  findAnchor: (sidebarRoot: HTMLElement) => HTMLElement | null
  /** Element to scroll/highlight, derived from the anchor. */
  getScrollTarget: (anchor: HTMLElement) => HTMLElement
  /** Expand the anchor's own collapsible (block/array rows). */
  selfExpand?: boolean
  /** Dev warning when the anchor never appears. */
  notFoundWarning: string
}

export type UseRevealBlockArgs = {
  /** Switch the sidebar to the tab that renders document fields. */
  onSetTab: (tab: 'page' | 'settings') => void
}

export type UseRevealBlockReturn = {
  /** Reveal a richText-embedded block by its Lexical node id. */
  revealEmbedded: (blockId: string) => void
  /** Reveal a form-state block/array row by its field path. */
  revealPath: (path: string) => void
}

/**
 * Reveal a block in the native Page/Settings fields and scroll to it: switch
 * tabs, activate any `tabs` ancestors, expand collapsed rows, then scroll +
 * briefly highlight. Editing then happens through Payload's own inline UI — no
 * write-back here. Works for richText-embedded blocks (`revealEmbedded`) and
 * for form-state blocks outside the main blocks array (`revealPath`).
 */
export const useRevealBlock = ({ onSetTab }: UseRevealBlockArgs): UseRevealBlockReturn => {
  const [allFields] = useAllFormFields()
  const { fields: docFields } = useDocConfig()

  const allFieldsRef = useLatestRef(allFields)
  const docFieldsRef = useLatestRef(docFields)
  const onSetTabRef = useLatestRef(onSetTab)

  const runReveal = useCallback(
    (docFieldsNow: ClientField[], opts: RevealOptions) => {
      const chain = computeRevealChain(docFieldsNow, opts.chainFieldPath)
      onSetTabRef.current(chain.targetTab)

      void (async () => {
        // The native Payload edit view is still mounted behind the overlay, so
        // the document's fields exist twice in the DOM. Every lookup must stay
        // inside the better-editor sidebar, or we'd grab the native copy and
        // scroll the admin wrapper behind the overlay.
        const sidebarRoot = await waitFor(() =>
          document.querySelector<HTMLElement>(SIDEBAR_CONTENT),
        )
        if (!sidebarRoot) return
        let scope = sidebarRoot

        for (const step of chain.tabSteps) {
          await nextFrame()
          scope = activateTab(scope, step)
          await nextFrame()
        }

        // Switching to the Page tab mounts the editor, which computes its form
        // state (sometimes via a server call) before the element appears —
        // allow a generous budget here.
        const anchor = await waitFor(() => opts.findAnchor(sidebarRoot), 180)
        if (!anchor) {
          if (isDev) console.warn(opts.notFoundWarning)
          return
        }

        if (opts.selfExpand) expandSelf(anchor)
        expandAncestors(anchor)
        await nextFrame()

        const target = opts.getScrollTarget(anchor)
        scrollWithinSidebar(target)
        highlight(target)
      })()
    },
    [onSetTabRef],
  )

  const revealEmbedded = useCallback(
    (blockId: string) => {
      const docFieldsNow = docFieldsRef.current
      const fieldPath = findRichTextFieldContainingBlock(
        allFieldsRef.current as FormState,
        blockId,
      )
      if (!fieldPath || !docFieldsNow) {
        if (isDev) {
          console.warn(
            `[better-editor] clicked block "${blockId}" is not in the main blocks array and no richText field on the page contains it — if it's embedded in rich text, wrap its JSX converter with \`data-better-editor-id={node.fields.id}\`. Inline blocks are not supported.`,
          )
        }
        return
      }
      runReveal(docFieldsNow, {
        chainFieldPath: fieldPath,
        findAnchor: (root) => root.querySelector<HTMLElement>(blockAnchorSelector(blockId)),
        // `data-block-drawer-slug` sits on a `display:contents` wrapper with no
        // box of its own; scroll/highlight its first real child instead.
        getScrollTarget: (anchor) => (anchor.firstElementChild as HTMLElement) ?? anchor,
        notFoundWarning: `[better-editor] could not locate embedded block "${blockId}" in the admin after revealing its field — it may be inside an unsupported dynamic tab layout.`,
      })
    },
    [allFieldsRef, docFieldsRef, runReveal],
  )

  const revealPath = useCallback(
    (path: string) => {
      const docFieldsNow = docFieldsRef.current
      const rowId = rowDomId(path)
      if (!rowId || !docFieldsNow) {
        if (isDev) {
          console.warn(`[better-editor] cannot reveal block at path "${path}" — unexpected path shape.`)
        }
        return
      }
      runReveal(docFieldsNow, {
        chainFieldPath: path,
        findAnchor: (root) => root.querySelector<HTMLElement>(`[id="${rowId}"]`),
        getScrollTarget: (anchor) => anchor,
        selfExpand: true,
        notFoundWarning: `[better-editor] could not locate block "${path}" in the admin after revealing its field — it may be inside an unsupported dynamic tab layout.`,
      })
    },
    [docFieldsRef, runReveal],
  )

  return { revealEmbedded, revealPath }
}
