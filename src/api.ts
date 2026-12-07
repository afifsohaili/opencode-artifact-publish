import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import type { ArtifactApi, ArtifactApiInput, ArtifactInfo } from "./publish"

export interface ServiceConfig {
  url?: string
  hostname?: string
  port?: number
  password?: string
}

export interface ServiceEndpoint {
  url: string
  password?: string
}

export interface ResolveEndpointInput {
  serverUrl?: string
  password?: string
  configPath?: string
  env?: Record<string, string | undefined>
}

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>

export interface CreateArtifactApiInput {
  directory: string
  endpoint: ServiceEndpoint
  fetch?: FetchLike
  signal?: AbortSignal
}

const DEFAULT_PORT = 4096

export function serviceConfigPaths(env: Record<string, string | undefined> = process.env): string[] {
  const state = env.XDG_STATE_HOME || join(homedir(), ".local", "state")
  const config = env.XDG_CONFIG_HOME || join(homedir(), ".config")
  return [join(state, "opencode", "service.json"), join(config, "opencode", "service.json")]
}

export async function resolveEndpoint(input: ResolveEndpointInput = {}): Promise<ServiceEndpoint | undefined> {
  const env = input.env ?? process.env
  const config = await readFirstConfig(input.configPath ? [input.configPath] : serviceConfigPaths(env))
  const url = normalizeUrl(input.serverUrl || env.OPENCODE_SERVER_URL || config?.url || fromConfig(config))
  if (!url) return undefined
  return { url, password: input.password || config?.password }
}

async function readFirstConfig(paths: string[]): Promise<ServiceConfig | undefined> {
  for (const path of paths) {
    const config = await readServiceConfig(path)
    if (config) return config
  }
  return undefined
}

async function readServiceConfig(path: string): Promise<ServiceConfig | undefined> {
  try {
    const value = JSON.parse(await readFile(path, "utf8")) as unknown
    if (!value || typeof value !== "object") return undefined
    return value as ServiceConfig
  } catch {
    return undefined
  }
}

function fromConfig(config: ServiceConfig | undefined): string | undefined {
  if (!config) return undefined
  const host =
    !config.hostname || config.hostname === "0.0.0.0" || config.hostname === "::" || config.hostname === "[::]"
      ? "127.0.0.1"
      : config.hostname
  const port = typeof config.port === "number" && Number.isFinite(config.port) ? config.port : DEFAULT_PORT
  return `http://${host}:${port}`
}

function normalizeUrl(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  if (!trimmed) return undefined
  const withScheme = trimmed.includes("://") ? trimmed : `http://${trimmed}`
  try {
    const parsed = new URL(withScheme)
    if (parsed.hostname === "0.0.0.0" || parsed.hostname === "::" || parsed.hostname === "[::]") {
      parsed.hostname = "127.0.0.1"
    }
    return parsed.pathname === "/" && !parsed.search && !parsed.hash ? parsed.href.slice(0, -1) : parsed.href
  } catch {
    return withScheme
  }
}

export function createArtifactApi(input: CreateArtifactApiInput): ArtifactApi {
  const request = input.fetch ?? fetch

  const call = async (method: string, path: string, body?: ArtifactApiInput, allowMissing = false): Promise<ArtifactInfo | null> => {
    const url = new URL(path, baseUrl(input.endpoint.url))
    url.searchParams.set("location[directory]", input.directory)
    const headers: Record<string, string> = {}
    if (body) headers["content-type"] = "application/json"
    if (input.endpoint.password) {
      headers.authorization = `Basic ${Buffer.from(`opencode:${input.endpoint.password}`).toString("base64")}`
    }

    const response = await request(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: input.signal,
    })

    if (allowMissing && response.status === 404) return null

    const text = await response.text()
    if (!response.ok) {
      throw new Error(`Artifact API ${method} ${url.pathname} failed with ${response.status}: ${excerpt(text)}`)
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch (cause) {
      throw new Error(`Artifact API ${method} ${url.pathname} returned invalid JSON.`, { cause })
    }

    const info = readInfo(parsed)
    if (!info) throw new Error(`Artifact API ${method} ${url.pathname} returned no artifact info.`)
    return info
  }

  return {
    create: (body) => requireInfo(call("POST", "/api/experimental/artifacts", body)),
    update: (id, body) => requireInfo(call("PATCH", `/api/experimental/artifacts/${encodeURIComponent(id)}`, body)),
    get: (id) => call("GET", `/api/experimental/artifacts/${encodeURIComponent(id)}`, undefined, true),
  }
}

async function requireInfo(value: Promise<ArtifactInfo | null>): Promise<ArtifactInfo> {
  const info = await value
  if (!info) throw new Error("Artifact API returned no artifact.")
  return info
}

function baseUrl(value: string): string {
  return value.endsWith("/") ? value : `${value}/`
}

function readInfo(value: unknown): ArtifactInfo | undefined {
  if (!value || typeof value !== "object") return undefined
  const envelope = value as { data?: unknown; info?: unknown }
  const payload = envelope.data ?? envelope.info ?? value
  if (!payload || typeof payload !== "object") return undefined
  const candidate = (payload as { info?: unknown }).info ?? payload
  if (!candidate || typeof candidate !== "object") return undefined
  const info = candidate as Partial<ArtifactInfo>
  if (
    typeof info.id === "string" &&
    typeof info.title === "string" &&
    typeof info.entry === "string" &&
    typeof info.url === "string"
  ) {
    return { id: info.id, title: info.title, entry: info.entry, url: info.url }
  }
  return undefined
}

function excerpt(value: string): string {
  const text = value.trim()
  return text.length > 300 ? `${text.slice(0, 300)}…` : text
}
