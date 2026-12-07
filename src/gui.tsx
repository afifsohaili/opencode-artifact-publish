import { createEffect, createResource, For, on, Show } from "solid-js"
import { Command, Panel, Plugin, Style, usePanel, usePlugin, type MountedSession } from "@opencode/plugin/gui"
import { Browser } from "@opencode/plugin/gui/browser"
import { artifactRows, panelKey, panelTabs, sessionResourceKey, type ArtifactRow } from "./panel"
import { pickBaseUrl } from "./url"
import css from "./gui.css?inline"

function ArtifactsPanel(props: { readonly session: MountedSession }) {
  const ctx = usePlugin()
  const browser = ctx.use(Browser)
  const panel = usePanel()

  const [rows, { refetch }] = createResource(
    () => sessionResourceKey(props.session),
    async () => {
      const id = props.session.id
      const directory = props.session.directory
      const [list, info] = await Promise.all([
        ctx.client.experimental.artifacts.list({ location: { directory }, sessionID: id }),
        ctx.client.server.info(),
      ])
      const configured = ctx.options.publicBaseUrl
      const base = pickBaseUrl(info.urls, typeof configured === "string" ? configured : undefined)

      return artifactRows(list.data, base, Date.now())
    },
  )

  createEffect(
    on(
      () => panel.visible(),
      (visible) => {
        if (visible) void refetch()
      },
      { defer: true },
    ),
  )

  const open = (row: ArtifactRow) => {
    const live = browser()

    if (live.status === "active" && live.value.canOpen(props.session, row.href)) {
      live.value.open(props.session, row.href)
      return
    }

    ctx.system.openExternal(row.href)
  }

  return (
    <div class="ap-panel">
      <Show when={rows.error}>
        <p class="ap-note ap-error">{message(rows.error)}</p>
      </Show>
      <Show when={rows.loading}>
        <p class="ap-note">Loading artifacts…</p>
      </Show>
      <Show when={!rows.loading && !rows.error && rows()?.length === 0}>
        <p class="ap-note">No artifacts for this session.</p>
      </Show>
      <ul class="ap-list">
        <For each={rows() ?? []}>
          {(row) => (
            <li class="ap-row">
              <span class="ap-meta">
                <span class="ap-title" title={row.title}>
                  {row.title}
                </span>
                <span class="ap-age">{row.age}</span>
              </span>
              <button type="button" class="ap-open" onClick={() => open(row)}>
                Open
              </button>
            </li>
          )}
        </For>
      </ul>
    </div>
  )
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export default Plugin.define({
  setup(ctx) {
    ctx.add(Style, css)

    ctx.add(Panel, {
      id: "artifacts",
      region: "side",
      width: "narrow",
      list: (input) => panelTabs(input.open),
      render: (props) => <ArtifactsPanel session={props.session} />,
    })

    ctx.add(Command, () => ({
      id: "artifacts.open",
      title: "Open artifacts",
      run: () => {
        const session = ctx.sessions.current()
        if (session) ctx.layout.open(panelKey(ctx.id), session)
      },
    }))
  },
})
