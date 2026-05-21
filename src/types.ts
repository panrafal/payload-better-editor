import type { SidebarPosition } from './internal/constants'

export type BetterEditorConfig = {
  /** Skip plugin installation entirely (e.g. behind a feature flag). */
  disabled?: boolean
  /**
   * Collection slugs that should get the "Open Better Editor" toggle in
   * their `beforeDocumentControls`. Each collection must have an
   * `admin.livePreview.url` configured for the preview to render.
   */
  collections?: string[]
  /**
   * Global slugs that should get the "Open Better Editor" toggle in
   * their `beforeDocumentControls`. Each global must have an
   * `admin.livePreview.url` configured for the preview to render.
   */
  globals?: string[]
  /**
   * Name of the `blocks` field inside the configured collections/globals
   * that the sidebar should target. Top-level only for now; nested paths
   * (e.g. `content.layout`) are not supported. Defaults to `'layout'`.
   */
  blocksField?: string
  /**
   * When `true` (default), the configured `blocksField` is removed from the
   * "Page" tab and edited only through the dedicated "Blocks" tab. Set to
   * `false` to render the blocks field inline in the Page tab as a normal
   * Payload field — keeping native drag-and-drop / add / remove — while still
   * allowing block selection in the live preview to open the Blocks tab.
   * Defaults to `true`.
   */
  hideBlocksField?: boolean
  /**
   * CSS selector for the Payload admin element the overlay portals into.
   * Override only if the default selector breaks against a future Payload
   * version. The plugin falls back to `<main>` and finally `<body>`.
   */
  adminPortalSelector?: string
  /**
   * Prefix for all `localStorage` keys the editor writes (sidebar width,
   * responsive viewport width, …). Set this if multiple Better Editor
   * instances share the same origin and would otherwise collide.
   * Defaults to `'better-editor'`.
   */
  storageNamespace?: string
  /**
   * Show the plugin info banner (version, GitHub links, "Report a bug")
   * at the top of the `BetterEditorSettings` global. Set to `false` to
   * hide it for end users. Defaults to `true`.
   */
  showSettingsBanner?: boolean
  /**
   * Default side the editor sidebar opens on (`'left'` | `'right'`).
   * Sets both the first-render position and the `better-editor-settings`
   * global's default. An admin can still override this per-deployment in the
   * Settings global. Defaults to `'right'`.
   */
  defaultSidebarPosition?: SidebarPosition
}
