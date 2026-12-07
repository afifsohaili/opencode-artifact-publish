import { homedir } from "node:os"
import { join } from "node:path"
import { Plugin, type PluginOptions } from "@opencode/plugin"
import { createArtifactApi, resolveEndpoint } from "./api"
import { publishArtifact, type PublishInput, type PublishOptions, type PublishResult } from "./publish"
import { createArtifactPublishSkill } from "./skill"

const INPUT_SCHEMA = {
  type: "object",
  properties: {
    path: {
      type: "string",
      description: "Folder to publish, relative to the workspace or absolute inside it.",
    },
    title: {
      type: "string",
      description: "Artifact title. Defaults to the folder name.",
    },
    entry: {
      type: "string",
      description: "Entry file inside the folder. Defaults to index.html.",
    },
    key: {
      type: "string",
      description: "Stable identity override. Reuse a key to publish one artifact from several folders.",
    },
    baseUrl: {
      type: "string",
      description: "Base URL for the returned link. Defaults to the plugin publicBaseUrl, then the server URL.",
    },
    force: {
      type: "boolean",
      description: "Publish credential-looking files and text. Use only for intentional examples.",
    },
  },
  required: ["path"],
  additionalProperties: false,
} as const

const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    id: { type: "string" },
    url: { type: "string" },
    absoluteUrl: { type: "string" },
    action: { type: "string", enum: ["created", "updated", "unchanged"] },
    title: { type: "string" },
    entry: { type: "string" },
    files: { type: "number" },
    textFiles: { type: "number" },
    binaryFiles: { type: "number" },
    bytes: { type: "number" },
  },
  required: ["id", "url", "absoluteUrl", "action", "title", "entry", "files", "textFiles", "binaryFiles", "bytes"],
  additionalProperties: false,
} as const

export function formatPublishResult(result: PublishResult): string {
  const state =
    result.action === "unchanged"
      ? "Artifact unchanged; the URL is stable."
      : result.action === "created"
        ? "Artifact created."
        : "Artifact updated in place."
  return [
    `Published: ${result.absoluteUrl}`,
    `Action: ${result.action}`,
    `Title: ${result.title}`,
    `Entry: ${result.entry}`,
    `Files: ${result.files} (${result.textFiles} text, ${result.binaryFiles} binary), ${formatBytes(result.bytes)}`,
    state,
  ].join("\n")
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
}

function readOptions(options: PluginOptions): PublishOptions {
  return {
    allowOutsideWorkspace: booleanOption(options, "allowOutsideWorkspace"),
    maxFileBytes: numberOption(options, "maxFileBytes"),
    maxTotalBytes: numberOption(options, "maxTotalBytes"),
    maxFiles: numberOption(options, "maxFiles"),
    publicBaseUrl: stringOption(options, "publicBaseUrl"),
  }
}

function stringOption(options: PluginOptions, key: string): string | undefined {
  const value = options[key]
  return typeof value === "string" && value.trim() ? value.trim() : undefined
}

function numberOption(options: PluginOptions, key: string): number | undefined {
  const value = options[key]
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

function booleanOption(options: PluginOptions, key: string): boolean | undefined {
  return options[key] === true ? true : undefined
}

function resolveDataHome(): string {
  return process.env.XDG_DATA_HOME || join(homedir(), ".local", "share")
}

export default Plugin.define({
  id: "artifact-publish",
  async setup(ctx) {
    const options = readOptions(ctx.options)

    await ctx.tool.transform((editor) => {
      editor.namespace({
        name: "artifact",
        description: "Publish HTML folders and screenshots as stable OpenCode artifacts.",
      })
      editor.add({
        name: "publish",
        description:
          "Publish a folder as an OpenCode artifact and return a stable URL. Creates the artifact on first publish, updates the same artifact when content changes, and skips unchanged content. Text files go through the artifact API; binary files are copied beside the artifact so relative image paths keep working. Report the returned URL on its own line as `Published: <url>`.",
        input: INPUT_SCHEMA,
        output: OUTPUT_SCHEMA,
        options: { namespace: "artifact", codemode: true },
        execute: async (input, context) => {
          const parsed = input as PublishInput
          const endpoint = await resolveEndpoint({
            serverUrl: stringOption(ctx.options, "serverUrl"),
            password: stringOption(ctx.options, "password"),
          })
          if (!endpoint) {
            throw new Error(
              "Cannot publish: no OpenCode server URL. Set the plugin serverUrl option, OPENCODE_SERVER_URL, or ~/.config/opencode/service.json.",
            )
          }

          const result = await publishArtifact(parsed, {
            workspace: ctx.location.directory,
            projectID: ctx.location.project.id,
            sessionID: context.sessionID,
            dataHome: resolveDataHome(),
            serverUrl: endpoint.url,
            options,
            storage: {
              get: (key) => ctx.storage.get(key),
              set: (key, value) => ctx.storage.set(key, value as Parameters<typeof ctx.storage.set>[1]),
            },
            api: createArtifactApi({
              directory: ctx.location.directory,
              endpoint,
              signal: context.signal,
            }),
          })

          return { content: formatPublishResult(result), output: result }
        },
      })
    })

    await ctx.skill.transform((editor) => {
      editor.add(createArtifactPublishSkill())
    })
  },
})
