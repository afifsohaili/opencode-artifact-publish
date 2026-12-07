import type { PanelTab } from "@opencode/plugin/gui"
import { artifactUrl } from "./url"

export const ARTIFACTS_TAB = "artifacts"

const TAB: PanelTab = {
  id: ARTIFACTS_TAB,
  title: "Artifacts",
  closable: "compact",
}

export function panelTabs(open: readonly string[]): readonly PanelTab[] {
  return open.includes(ARTIFACTS_TAB) ? [TAB] : []
}

export function panelKey(pluginID: string): string {
  return `${pluginID}:${ARTIFACTS_TAB}`
}

export function sessionResourceKey(session: { readonly id: string; readonly directory: string }): string {
  return `${session.id}:${session.directory}`
}

export interface ArtifactLike {
  readonly id: string
  readonly title: string
  readonly url: string
  readonly time: { readonly updated: number }
}

export interface ArtifactRow {
  readonly id: string
  readonly title: string
  readonly age: string
  readonly href: string
}

export function artifactRows(items: readonly ArtifactLike[], base: string, now: number): ArtifactRow[] {
  return [...items]
    .sort((a, b) => b.time.updated - a.time.updated)
    .map((item) => ({
      id: item.id,
      title: item.title,
      age: formatAge(item.time.updated, now),
      href: artifactUrl(item.url, base),
    }))
}

export function formatAge(updated: number, now: number): string {
  const diff = now - updated
  if (!Number.isFinite(diff) || diff < 60_000) return "just now"
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return new Date(updated).toISOString().slice(0, 10)
}
