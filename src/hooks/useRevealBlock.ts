'use client'

import { useCallback } from 'react'
import { useAllFormFields, useConfig } from '@payloadcms/ui'
import type { ClientBlock, FormState } from 'payload'
import { useDocConfig } from './useDocConfig'
import { useLatestRef } from './useLatestRef'
import { findRichTextFieldContainingBlock } from '../internal/lexical'
import {
  computeRevealChain,
  type RevealStep,
} from '../admin/reveal/computeRevealChain'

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
const SCROLL_MARGIN_PX = 96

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
  tries = 60,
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

// Expand the element's own collapsible (a block/array row is collapsed by
// default) so its fields are visible for editing after we scroll to it.
const expandSelf = (el: HTMLElement): void => {
  const own = el.classList.contains(COLLAPSIBLE_COLLAPSED)
    ? el
    : el.querySelector<HTMLElement>(`:scope ${COLLAPSIBLE}.${COLLAPSIBLE_COLLAPSED}`)
  if (own?.classList.contains(COLLAPSIBLE_COLLAPSED)) ownToggle(own)?.click()
}

// Expand every collapsed collapsible ancestor — a safety net for `collapsible`
// field types or anything not covered by a row step. Rows stay mounted while
// collapsed, so this is purely about visibility.
const expandAncestors = (anchor: HTMLElement, stopAt: HTMLElement): void => {
  let el: HTMLElement | null = anchor.parentElement
  while (el && el !== stopAt.parentElement) {
    if (el.classList?.contains(COLLAPSIBLE_COLLAPSED)) ownToggle(el)?.click()
    el = el.parentElement
  }
}

// Find the tab button for a step within `scope`: prefer label match (robust
// across reordering), fall back to button index in the first tabs group.
const findTabButton = (scope: HTMLElement, step: Extract<RevealStep, { kind: 'tab' }>): HTMLElement | null => {
  if (step.label) {
    const byLabel = Array.from(scope.querySelectorAll<HTMLElement>(TAB_BUTTON)).find(
      (b) => b.textContent?.trim() === step.label,
    )
    if (byLabel) return byLabel
  }
  const group = scope.querySelector<HTMLElement>(TABS_FIELD)
  return group
    ? Array.from(group.querySelectorAll<HTMLElement>(TAB_BUTTON))[step.tabIndex] ?? null
    : null
}

// Scroll the target to the top of the sidebar (with a small margin) — *within
// the sidebar only*. `scrollIntoView` bubbles to every scrollable ancestor —
// including the admin `__main-wrapper` the overlay is absolutely positioned in
// — which would drag the native edit view into view and displace the overlay.
const scrollWithinSidebar = (target: HTMLElement): void => {
  const container = target.closest<HTMLElement>(SIDEBAR_CONTENT)
  if (!container) {
    target.scrollIntoView({ block: 'start' })
    return
  }
  const cRect = container.getBoundingClientRect()
  const tRect = target.getBoundingClientRect()
  const top = container.scrollTop + (tRect.top - cRect.top) - SCROLL_MARGIN_PX
  container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
}

const highlight = (el: HTMLElement): void => {
  el.classList.add(HIGHLIGHT_CLASS)
  window.setTimeout(() => el.classList.remove(HIGHLIGHT_CLASS), HIGHLIGHT_MS)
}

// Walk the reveal steps top-down: activate each tab and expand each row so the
// next (deeper) level mounts, narrowing the search scope as we descend. Returns
// the final scope, or null if a step's element never appears.
const processSteps = async (
  sidebarRoot: HTMLElement,
  steps: RevealStep[],
): Promise<HTMLElement | null> => {
  let scope = sidebarRoot
  for (const step of steps) {
    if (step.kind === 'tab') {
      const button = await waitFor(() => findTabButton(scope, step))
      if (!button) return null
      if (!button.classList.contains(TAB_BUTTON_ACTIVE)) button.click()
      scope = button.closest<HTMLElement>(TABS_FIELD)?.querySelector<HTMLElement>(TABS_CONTENT) ?? scope
      await nextFrame()
    } else {
      // Ids are unique within the sidebar; the same id also exists in the
      // native form behind the overlay, so prefer the current scope.
      const row = await waitFor(
        () =>
          scope.querySelector<HTMLElement>(`[id="${step.domId}"]`) ??
          sidebarRoot.querySelector<HTMLElement>(`[id="${step.domId}"]`),
      )
      if (!row) return null
      expandSelf(row)
      scope = row
      await nextFrame()
    }
  }
  return scope
}

type RevealOptions = {
  /** Field path used to compute the reveal steps + target tab. */
  chainFieldPath: string
  /** Locate the element to scroll to within the final (narrowed) scope. */
  findTarget: (scope: HTMLElement) => HTMLElement | null
  /** Dev warning when the target never appears. */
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
 * tabs, then walk the path top-down activating every ancestor `tabs` and
 * expanding every ancestor block/collapsible (each mounts the next level),
 * scroll the target to the top, and briefly highlight it. Editing then happens
 * through Payload's own inline UI — no write-back here. Works for
 * richText-embedded blocks (`revealEmbedded`) and for form-state blocks outside
 * the main blocks array (`revealPath`).
 */
export const useRevealBlock = ({ onSetTab }: UseRevealBlockArgs): UseRevealBlockReturn => {
  const [allFields] = useAllFormFields()
  const { fields: docFields } = useDocConfig()
  const { config } = useConfig()
  const blocksMap = (config as { blocksMap?: Record<string, ClientBlock> })?.blocksMap

  const allFieldsRef = useLatestRef(allFields)
  const docFieldsRef = useLatestRef(docFields)
  const blocksMapRef = useLatestRef(blocksMap)
  const onSetTabRef = useLatestRef(onSetTab)

  const runReveal = useCallback(
    (chainFormFields: FormState, opts: RevealOptions) => {
      const docFieldsNow = docFieldsRef.current
      if (!docFieldsNow) return
      const chain = computeRevealChain(
        docFieldsNow,
        opts.chainFieldPath,
        chainFormFields,
        blocksMapRef.current,
      )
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

        const scope = await processSteps(sidebarRoot, chain.steps)
        if (!scope) {
          if (isDev) console.warn(opts.notFoundWarning)
          return
        }

        // The editor mounts its form state (sometimes via a server call) before
        // the final element appears — allow a generous budget here.
        const target = await waitFor(() => opts.findTarget(scope), 180)
        if (!target) {
          if (isDev) console.warn(opts.notFoundWarning)
          return
        }

        expandAncestors(target, sidebarRoot)
        // Let collapse animations settle so the top-aligned scroll is accurate.
        await nextFrame()
        await nextFrame()

        scrollWithinSidebar(target)
        highlight(target)
      })()
    },
    [docFieldsRef, blocksMapRef, onSetTabRef],
  )

  const revealEmbedded = useCallback(
    (blockId: string) => {
      const allFieldsNow = allFieldsRef.current as FormState
      const fieldPath = findRichTextFieldContainingBlock(allFieldsNow, blockId)
      if (!fieldPath) {
        if (isDev) {
          console.warn(
            `[better-editor] clicked block "${blockId}" is not in the main blocks array and no richText field on the page contains it — if it's embedded in rich text, wrap its JSX converter with \`data-better-editor-id={node.fields.id}\`. Inline blocks are not supported.`,
          )
        }
        return
      }
      runReveal(allFieldsNow, {
        chainFieldPath: fieldPath,
        findTarget: (scope) => {
          const anchor = scope.querySelector<HTMLElement>(blockAnchorSelector(blockId))
          // `data-block-drawer-slug` sits on a `display:contents` wrapper with
          // no box of its own; scroll/highlight its first real child instead.
          return anchor ? ((anchor.firstElementChild as HTMLElement) ?? anchor) : null
        },
        notFoundWarning: `[better-editor] could not locate embedded block "${blockId}" in the admin after revealing its field — it may be inside an unsupported dynamic tab layout.`,
      })
    },
    [allFieldsRef, runReveal],
  )

  const revealPath = useCallback(
    (path: string) => {
      runReveal(allFieldsRef.current as FormState, {
        chainFieldPath: path,
        // The final step is the target row, so the narrowed scope is the row.
        findTarget: (scope) => scope,
        notFoundWarning: `[better-editor] could not locate block "${path}" in the admin after revealing its field — it may be inside an unsupported dynamic tab layout.`,
      })
    },
    [allFieldsRef, runReveal],
  )

  return { revealEmbedded, revealPath }
}
