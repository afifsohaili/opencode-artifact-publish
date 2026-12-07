import { afterEach, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createArtifactApi, resolveEndpoint, serviceConfigPaths, type ServiceConfig } from "../src/api"
import type { ArtifactInfo } from "../src/publish"

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

async function configFile(config: ServiceConfig): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "artifact-api-"))
  tempDirs.push(directory)
  const path = join(directory, "service.json")
  await writeFile(path, JSON.stringify(config))
  return path
}

async function serviceDirectory(config: ServiceConfig): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "artifact-api-"))
  tempDirs.push(directory)
  await mkdir(join(directory, "opencode"), { recursive: true })
  await writeFile(join(directory, "opencode", "service.json"), JSON.stringify(config))
  return directory
}

interface FetchCall {
  url: URL
  init: RequestInit
}

function fakeFetch(handler: (url: URL, init: RequestInit) => Response | Promise<Response>) {
  const calls: FetchCall[] = []
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    calls.push({ url, init: init ?? {} })
    return handler(url, init ?? {})
  }
  return { fetch, calls }
}

const INFO: ArtifactInfo = {
  id: "art_1",
  title: "Report",
  entry: "index.html",
  url: "/api/experimental/artifacts/art_1/view/",
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
}

test("serviceConfigPaths prefers the state record, then the config file", () => {
  expect(serviceConfigPaths({ XDG_STATE_HOME: "/state", XDG_CONFIG_HOME: "/config" })).toEqual([
    "/state/opencode/service.json",
    "/config/opencode/service.json",
  ])
})

test("resolveEndpoint prefers the state service record when both exist", async () => {
  const state = await serviceDirectory({ url: "http://state.example:1", password: "state" })
  const config = await serviceDirectory({ url: "http://config.example:2", password: "config" })

  expect(await resolveEndpoint({ env: { XDG_STATE_HOME: state, XDG_CONFIG_HOME: config } })).toEqual({
    url: "http://state.example:1",
    password: "state",
  })
})

test("resolveEndpoint falls back to the config service record", async () => {
  const config = await serviceDirectory({ url: "http://config.example:2", password: "config" })
  const state = await mkdtemp(join(tmpdir(), "artifact-api-"))
  tempDirs.push(state)

  expect(await resolveEndpoint({ env: { XDG_STATE_HOME: state, XDG_CONFIG_HOME: config } })).toEqual({
    url: "http://config.example:2",
    password: "config",
  })
})

test("resolveEndpoint reads host, port, and password from the service config", async () => {
  const configPath = await configFile({ hostname: "0.0.0.0", port: 15001, password: "secret" })

  expect(await resolveEndpoint({ configPath, env: {} })).toEqual({
    url: "http://127.0.0.1:15001",
    password: "secret",
  })
})

test("resolveEndpoint normalizes wildcard hosts in the service URL", async () => {
  const wildcard = await configFile({ url: "http://0.0.0.0:15001", password: "secret" })
  expect(await resolveEndpoint({ configPath: wildcard, env: {} })).toEqual({
    url: "http://127.0.0.1:15001",
    password: "secret",
  })

  const ipv6 = await configFile({ url: "http://[::]:15001" })
  expect(await resolveEndpoint({ configPath: ipv6, env: {} })).toEqual({
    url: "http://127.0.0.1:15001",
    password: undefined,
  })
})

test("resolveEndpoint prefers the plugin option, then the environment", async () => {
  const configPath = await configFile({ hostname: "0.0.0.0", port: 15001, password: "file-secret" })

  expect(
    await resolveEndpoint({
      serverUrl: "http://option.example:1",
      password: "option-secret",
      configPath,
      env: { OPENCODE_SERVER_URL: "http://env.example:2" },
    }),
  ).toEqual({ url: "http://option.example:1", password: "option-secret" })

  expect(await resolveEndpoint({ configPath, env: { OPENCODE_SERVER_URL: "http://env.example:2" } })).toEqual({
    url: "http://env.example:2",
    password: "file-secret",
  })
})

test("resolveEndpoint returns undefined without a config or URL", async () => {
  expect(await resolveEndpoint({ configPath: "/does/not/exist/service.json", env: {} })).toBeUndefined()
})

test("create sends a POST with auth, location, and session", async () => {
  const api = fakeFetch(() => json({ location: { directory: "/work/project" }, data: INFO }))
  const artifact = createArtifactApi({
    directory: "/work/project",
    endpoint: { url: "http://127.0.0.1:15001", password: "secret" },
    fetch: api.fetch,
  })

  const info = await artifact.create({
    title: "Report",
    entry: "index.html",
    files: { "index.html": "<html></html>" },
    sessionID: "ses_1",
  })

  expect(info).toEqual(INFO)
  expect(api.calls).toHaveLength(1)
  expect(api.calls[0]?.init.method).toBe("POST")
  expect(api.calls[0]?.url.pathname).toBe("/api/experimental/artifacts")
  expect(api.calls[0]?.url.searchParams.get("location[directory]")).toBe("/work/project")
  expect((api.calls[0]?.init.headers as Record<string, string>).authorization).toBe(
    `Basic ${Buffer.from("opencode:secret").toString("base64")}`,
  )
  expect(JSON.parse(String(api.calls[0]?.init.body))).toEqual({
    title: "Report",
    entry: "index.html",
    files: { "index.html": "<html></html>" },
    sessionID: "ses_1",
  })
})

test("get returns null on 404", async () => {
  const api = fakeFetch(() => json({ error: "not found" }, 404))
  const artifact = createArtifactApi({
    directory: "/work/project",
    endpoint: { url: "http://127.0.0.1:15001" },
    fetch: api.fetch,
  })

  expect(await artifact.get("art_1")).toBeNull()
})

test("get unwraps the artifact from data.info", async () => {
  const api = fakeFetch(() => json({ location: { directory: "/work/project" }, data: { info: INFO, files: {} } }))
  const artifact = createArtifactApi({
    directory: "/work/project",
    endpoint: { url: "http://127.0.0.1:15001" },
    fetch: api.fetch,
  })

  expect(await artifact.get("art_1")).toEqual(INFO)
})

test("update sends a PATCH to the artifact id", async () => {
  const api = fakeFetch(() => json({ location: { directory: "/work/project" }, data: INFO }))
  const artifact = createArtifactApi({
    directory: "/work/project",
    endpoint: { url: "http://127.0.0.1:15001" },
    fetch: api.fetch,
  })

  await artifact.update("art_1", {
    title: "Report",
    entry: "index.html",
    files: { "index.html": "<html>changed</html>" },
  })

  expect(api.calls[0]?.init.method).toBe("PATCH")
  expect(api.calls[0]?.url.pathname).toBe("/api/experimental/artifacts/art_1")
  expect(JSON.parse(String(api.calls[0]?.init.body))).toEqual({
    title: "Report",
    entry: "index.html",
    files: { "index.html": "<html>changed</html>" },
  })
})

test("create reports the status and body on failure", async () => {
  const api = fakeFetch(() => json({ error: "artifacts are disabled" }, 503))
  const artifact = createArtifactApi({
    directory: "/work/project",
    endpoint: { url: "http://127.0.0.1:15001" },
    fetch: api.fetch,
  })

  expect(
    artifact.create({ title: "Report", entry: "index.html", files: {} }),
  ).rejects.toThrow(/503.*artifacts are disabled/)
})
