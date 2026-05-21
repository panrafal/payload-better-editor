'use client'

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { BETTER_EDITOR_SETTINGS_SLUG } from '../global'
import {
  DEFAULT_BETTER_EDITOR_SETTINGS,
  HOVER_TOOLBAR_POSITIONS,
  SIDEBAR_POSITIONS,
  type HoverToolbarPosition,
  type SidebarPosition,
} from '../internal/constants'

export type { HoverToolbarPosition }

export type BetterEditorSettings = {
  sidebarPosition: SidebarPosition
  forceFullWidthFields: boolean
  tabletWidth: number
  mobileWidth: number
  hoverColorTopLevel: string
  hoverColorNested: string
  hoverOutlineWidth: number
  showHoverToolbar: boolean
  hoverToolbarPosition: HoverToolbarPosition
}

const DEFAULTS: BetterEditorSettings = { ...DEFAULT_BETTER_EDITOR_SETTINGS }

const Ctx = createContext<BetterEditorSettings>(DEFAULTS)

export const useBetterEditorSettings = (): BetterEditorSettings => useContext(Ctx)

const pick = <T,>(value: unknown, isValid: (v: unknown) => v is T, fallback: T): T =>
  isValid(value) ? value : fallback

const isOneOf = <T extends string>(allowed: readonly T[]) =>
  (v: unknown): v is T => typeof v === 'string' && (allowed as readonly string[]).includes(v)

const isBool = (v: unknown): v is boolean => typeof v === 'boolean'
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.length > 0

const normalizeSettings = (
  raw: unknown,
  defaults: BetterEditorSettings = DEFAULTS,
): BetterEditorSettings => {
  if (!raw || typeof raw !== 'object') return defaults
  const d = raw as Partial<BetterEditorSettings>
  return {
    sidebarPosition: pick(d.sidebarPosition, isOneOf(SIDEBAR_POSITIONS), defaults.sidebarPosition),
    forceFullWidthFields: pick(d.forceFullWidthFields, isBool, defaults.forceFullWidthFields),
    tabletWidth: pick(d.tabletWidth, isFiniteNumber, defaults.tabletWidth),
    mobileWidth: pick(d.mobileWidth, isFiniteNumber, defaults.mobileWidth),
    hoverColorTopLevel: pick(d.hoverColorTopLevel, isNonEmptyString, defaults.hoverColorTopLevel),
    hoverColorNested: pick(d.hoverColorNested, isNonEmptyString, defaults.hoverColorNested),
    hoverOutlineWidth: pick(d.hoverOutlineWidth, isFiniteNumber, defaults.hoverOutlineWidth),
    showHoverToolbar: pick(d.showHoverToolbar, isBool, defaults.showHoverToolbar),
    hoverToolbarPosition: pick(
      d.hoverToolbarPosition,
      isOneOf(HOVER_TOOLBAR_POSITIONS),
      defaults.hoverToolbarPosition,
    ),
  }
}

export const BetterEditorSettingsProvider: React.FC<{
  children: React.ReactNode
  defaultSidebarPosition?: SidebarPosition
}> = ({ children, defaultSidebarPosition }) => {
  // Seed initial state from the plugin-config default so the first render
  // matches what the settings fetch will return — no right→left flip.
  const defaults = useMemo<BetterEditorSettings>(
    () =>
      defaultSidebarPosition
        ? { ...DEFAULTS, sidebarPosition: defaultSidebarPosition }
        : DEFAULTS,
    [defaultSidebarPosition],
  )
  const [settings, setSettings] = useState<BetterEditorSettings>(defaults)

  useEffect(() => {
    const controller = new AbortController()
    const isDev = process.env.NODE_ENV !== 'production'

    fetch(`/api/globals/${BETTER_EDITOR_SETTINGS_SLUG}?depth=0`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then((r) => {
        if (r.ok) return r.json()
        if (isDev) {
          console.warn(
            `[better-editor] settings fetch returned HTTP ${r.status} — falling back to defaults`,
          )
        }
        return null
      })
      .then((data: unknown) => {
        if (data != null) setSettings(normalizeSettings(data, defaults))
      })
      .catch((err: unknown) => {
        // AbortError on unmount is expected and silent.
        if (err instanceof DOMException && err.name === 'AbortError') return
        if (isDev) {
          console.warn(
            '[better-editor] settings fetch failed — falling back to defaults:',
            err,
          )
        }
      })

    return () => controller.abort()
  }, [defaults])

  const value = useMemo(() => settings, [settings])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
