import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { Plugin } from "@opencode/plugin/tui"
import { artifactUrl, pickBaseUrl } from "./url"

const runFile = promisify(execFile)

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const MONTH = 30 * DAY
const YEAR = 365 * DAY

export interface BrowserCommand {
  command: string
  args: string[]
}

export function platformCommand(url: string, platform: NodeJS.Platform = process.platform): BrowserCommand {
  if (platform === "darwin") return { command: "open", args: [url] }
  if (platform === "win32") return { command: "cmd", args: ["/c", "start", "", url] }
  return { command: "xdg-open", args: [url] }
}

export function formatAge(updated: number, now = Date.now()): string {
  const elapsed = Math.max(0, now - updated)
  if (elapsed < MINUTE) return "just now"
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)}m ago`
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)}h ago`
  if (elapsed < MONTH) return `${Math.floor(elapsed / DAY)}d ago`
  if (elapsed < YEAR) return `${Math.floor(elapsed / MONTH)}mo ago`
  return `${Math.floor(elapsed / YEAR)}y ago`
}

async function listArtifacts(context: Plugin.Context) {
  const location = context.location ?? context.data.location.default()
  const { data: artifacts } = await context.client.experimental.artifacts.list({ location })

  if (artifacts.length === 0) {
    context.ui.toast.show({ message: "No artifacts published in this project yet.", variant: "info" })
    return
  }

  const publicBaseUrl = stringOption(context.options, "publicBaseUrl")
  const base = pickBaseUrl(publicBaseUrl ? [] : await serverUrls(context), publicBaseUrl)
  const selected = await context.ui.dialog.select({
    title: "Artifacts",
    placeholder: "Search artifacts",
    options: artifacts.map((artifact) => ({
      title: artifact.title,
      value: artifact,
      description: formatAge(artifact.time.updated),
    })),
  })
  if (!selected) return

  const url = artifactUrl(selected.url, base)
  const { command, args } = platformCommand(url)
  try {
    await runFile(command, args)
  } catch {
    context.ui.toast.show({
      message: `Could not open the browser. Open this URL: ${url}`,
      variant: "warning",
    })
  }
}

async function serverUrls(context: Plugin.Context): Promise<string[]> {
  return (await context.client.server.info()).urls
}

function stringOption(options: Readonly<Record<string, unknown>>, key: string): string | undefined {
  const value = options[key]
  return typeof value === "string" ? value : undefined
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export default Plugin.define({
  id: "artifact-publish.tui",
  async setup(context) {
    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "artifact-publish.artifacts",
          title: "List artifacts",
          group: "Artifacts",
          palette: true,
          slash: { name: "artifacts", aliases: ["artifact"] },
          run: async () => {
            try {
              await listArtifacts(context)
            } catch (cause) {
              context.ui.toast.show({ message: `Could not list artifacts: ${messageOf(cause)}`, variant: "error" })
            }
          },
        },
      ],
    }))
  },
})
