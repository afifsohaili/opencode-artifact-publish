import { afterEach, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  publishArtifact,
  type ArtifactApi,
  type ArtifactApiInput,
  type ArtifactInfo,
  type PublishDeps,
  type PublishStorage,
} from "../src/publish"

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01, 0x02])
const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

interface FakeCall {
  type: "create" | "update" | "get"
  id?: string
  input?: ArtifactApiInput
}

function fakeapi(delay = 0) {
  const artifacts = new Map<string, { info: ArtifactInfo; files: Record<string, string> }>()
  const calls: FakeCall[] = []
  let sequence = 0

  const api: ArtifactApi = {
    async create(input) {
      calls.push({ type: "create", input })
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay))
      const id = `art_${++sequence}`
      const info = { id, title: input.title, entry: input.entry, url: `/api/experimental/artifacts/${id}/view/` }
      artifacts.set(id, { info, files: input.files })
      return info
    },
    async update(id, input) {
      calls.push({ type: "update", id, input })
      const info = { id, title: input.title, entry: input.entry, url: `/api/experimental/artifacts/${id}/view/` }
      artifacts.set(id, { info, files: input.files })
      return info
    },
    async get(id) {
      calls.push({ type: "get", id })
      return artifacts.get(id)?.info ?? null
    },
  }

  return {
    api,
    calls,
    artifacts,
    remove: (id: string) => artifacts.delete(id),
    creates: () => calls.filter((call) => call.type === "create"),
    updates: () => calls.filter((call) => call.type === "update"),
  }
}

function fakeStorage() {
  const values = new Map<string, unknown>()
  const storage: PublishStorage = {
    async get(key) {
      return values.get(key)
    },
    async set(key, value) {
      values.set(key, value)
    },
  }
  return { storage, values }
}

interface Fixture {
  base: string
  workspace: string
  dataHome: string
  folder: string
  deps: (overrides?: Partial<PublishDeps>) => PublishDeps
}

async function fixture(): Promise<Fixture> {
  const base = await mkdtemp(join(tmpdir(), "artifact-publish-"))
  tempDirs.push(base)
  const workspace = join(base, "workspace")
  const dataHome = join(base, "data")
  const folder = join(workspace, "report")
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, "index.html"), '<html><img src="screens/01.png"></html>')
  await mkdir(join(folder, "screens"), { recursive: true })
  await writeFile(join(folder, "screens/01.png"), PNG)
  await mkdir(join(folder, "raw"), { recursive: true })
  await writeFile(join(folder, "raw/submit-response.json"), '{"ok":true}')

  const storage = fakeStorage()
  const fake = fakeapi()

  return {
    base,
    workspace,
    dataHome,
    folder,
    deps: (overrides = {}) => ({
      workspace,
      projectID: "prj_1",
      sessionID: "ses_1",
      dataHome,
      storage: storage.storage,
      api: fake.api,
      ...overrides,
    }),
  }
}

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex")
}

test("publishes a folder and copies binary assets beside the entry", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const real = await realpath(context.folder)

  const result = await publishArtifact(
    { path: "report", baseUrl: "http://mac.tailnet.ts.net:15001" },
    context.deps({ api: fake.api, storage: storage.storage }),
  )

  expect(result.action).toBe("created")
  expect(result.id).toBe("art_1")
  expect(result.url).toBe("/api/experimental/artifacts/art_1/view/")
  expect(result.absoluteUrl).toBe("http://mac.tailnet.ts.net:15001/api/experimental/artifacts/art_1/view/")
  expect(result.title).toBe("report")
  expect(result.entry).toBe("index.html")
  expect(result.files).toBe(3)
  expect(result.textFiles).toBe(2)
  expect(result.binaryFiles).toBe(1)
  expect(result.bytes).toBe(61)

  const create = fake.creates()[0]
  expect(create?.input?.title).toBe("report")
  expect(create?.input?.entry).toBe("index.html")
  expect(create?.input?.sessionID).toBe("ses_1")
  expect(Object.keys(create?.input?.files ?? {}).sort()).toEqual(["index.html", "raw/submit-response.json"])
  expect(create?.input?.files["index.html"]).toContain('src="screens/01.png"')

  const copied = join(context.dataHome, "opencode", "artifacts", "art_1", "screens", "01.png")
  expect(new Uint8Array(await readFile(copied))).toEqual(new Uint8Array(PNG))

  const record = storage.values.get(`publish:${sha256(`prj_1:${real}`)}`) as Record<string, unknown>
  expect(record).toMatchObject({
    id: "art_1",
    title: "report",
    entry: "index.html",
    url: "/api/experimental/artifacts/art_1/view/",
    path: real,
  })
  expect(record.hash).toBeString()
  expect(record.updated).toBeNumber()
})

test("republishing unchanged content returns unchanged without writing", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })
  const real = await realpath(context.folder)
  const key = `publish:${sha256(`prj_1:${real}`)}`

  const first = await publishArtifact({ path: "report" }, deps)
  const recordAfterFirst = storage.values.get(key) as Record<string, unknown>
  const second = await publishArtifact({ path: "report" }, deps)
  const recordAfterSecond = storage.values.get(key) as Record<string, unknown>

  expect(second.action).toBe("unchanged")
  expect(second.id).toBe(first.id)
  expect(second.absoluteUrl).toBe(first.absoluteUrl)
  expect(fake.creates()).toHaveLength(1)
  expect(fake.updates()).toHaveLength(0)
  expect(recordAfterSecond.updated).toBe(recordAfterFirst.updated as number)
  expect(recordAfterSecond.hash).toBe(recordAfterFirst.hash as string)
})

test("changed content updates the same artifact", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })

  const first = await publishArtifact({ path: "report" }, deps)
  await writeFile(join(context.folder, "index.html"), "<html>changed</html>")
  const second = await publishArtifact({ path: "report" }, deps)

  expect(second.action).toBe("updated")
  expect(second.id).toBe(first.id)
  expect(fake.updates()).toHaveLength(1)
  expect(fake.updates()[0]?.id).toBe(first.id)
  expect(fake.updates()[0]?.input?.files["index.html"]).toBe("<html>changed</html>")
  expect(fake.creates()).toHaveLength(1)
})

test("a deleted artifact is recreated on the next publish", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })

  const first = await publishArtifact({ path: "report" }, deps)
  fake.remove(first.id)
  const second = await publishArtifact({ path: "report" }, deps)

  expect(second.action).toBe("created")
  expect(second.id).not.toBe(first.id)
  expect(fake.creates()).toHaveLength(2)
  expect(fake.updates()).toHaveLength(0)
})

test("changing only the title updates the same artifact", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })

  const first = await publishArtifact({ path: "report", title: "First" }, deps)
  const second = await publishArtifact({ path: "report", title: "Second" }, deps)

  expect(second.action).toBe("updated")
  expect(second.id).toBe(first.id)
  expect(second.title).toBe("Second")
  expect(fake.updates()).toHaveLength(1)
  expect(fake.updates()[0]?.input?.title).toBe("Second")
})

test("serializes concurrent publishes of the same identity", async () => {
  const context = await fixture()
  const fake = fakeapi(25)
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })

  const [first, second] = await Promise.all([
    publishArtifact({ path: "report" }, deps),
    publishArtifact({ path: "report" }, deps),
  ])

  expect(fake.creates()).toHaveLength(1)
  expect(fake.updates()).toHaveLength(0)
  expect(new Set([first.action, second.action])).toEqual(new Set(["created", "unchanged"]))
  expect(first.id).toBe(second.id)
})

test("missing entry names the file and the fix", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })
  await rm(join(context.folder, "index.html"))

  expect(publishArtifact({ path: "report" }, deps)).rejects.toThrow(/Entry file "index\.html" was not found.*pass entry/)
})

test("accepts an explicit entry file", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })
  await writeFile(join(context.folder, "report.html"), "<html>report</html>")

  const result = await publishArtifact({ path: "report", entry: "report.html" }, deps)

  expect(result.entry).toBe("report.html")
  expect(fake.creates()[0]?.input?.entry).toBe("report.html")
})

test("rejects an entry outside the folder", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })

  expect(publishArtifact({ path: "report", entry: "../index.html" }, deps)).rejects.toThrow(/relative file inside/)
})

test("rejects a binary entry file", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })

  expect(publishArtifact({ path: "report", entry: "screens/01.png" }, deps)).rejects.toThrow(/not a UTF-8 text file/)
})

test("rejects a path outside the workspace", async () => {
  const context = await fixture()
  const outside = join(context.base, "outside")
  await mkdir(outside, { recursive: true })
  await writeFile(join(outside, "index.html"), "<html>outside</html>")
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })

  expect(publishArtifact({ path: "../outside" }, deps)).rejects.toThrow(/outside the workspace/)
})

test("allowOutsideWorkspace permits an outside path", async () => {
  const context = await fixture()
  const outside = join(context.base, "outside")
  await mkdir(outside, { recursive: true })
  await writeFile(join(outside, "index.html"), "<html>outside</html>")
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({
    api: fake.api,
    storage: storage.storage,
    options: { allowOutsideWorkspace: true },
  })

  const result = await publishArtifact({ path: "../outside" }, deps)

  expect(result.action).toBe("created")
  expect(fake.creates()[0]?.input?.files).toEqual({ "index.html": "<html>outside</html>" })
})

test("rejects a missing publish path", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })

  expect(publishArtifact({ path: "nope" }, deps)).rejects.toThrow(/does not exist/)
})

test("refuses .env and private key files unless force", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })
  await writeFile(join(context.folder, ".env"), "TOKEN=1")
  await writeFile(join(context.folder, "server.pem"), "-----BEGIN PRIVATE KEY-----\n")

  expect(publishArtifact({ path: "report" }, deps)).rejects.toThrow(/credential file/)
  await rm(join(context.folder, ".env"))
  expect(publishArtifact({ path: "report" }, deps)).rejects.toThrow(/server\.pem/)
})

test("force publishes credential files", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })
  await writeFile(join(context.folder, ".env"), "TOKEN=1")

  const result = await publishArtifact({ path: "report", force: true }, deps)

  expect(result.action).toBe("created")
  expect(fake.creates()[0]?.input?.files[".env"]).toBe("TOKEN=1")
})

test("refuses credential-shaped text unless force", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })
  await writeFile(join(context.folder, "config.js"), 'const key = "sk-abcdefghijklmnopqrstuvwxyz012345"')

  expect(publishArtifact({ path: "report" }, deps)).rejects.toThrow(/credential-shaped text/)

  const forced = await publishArtifact({ path: "report", force: true }, context.deps({ api: fake.api, storage: storage.storage }))
  expect(forced.action).toBe("created")
  expect(fake.creates()[0]?.input?.files["config.js"]).toContain("sk-abcdefghijklmnopqrstuvwxyz012345")
})

test("enforces per-file, total, and file-count limits", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()

  expect(
    publishArtifact({ path: "report" }, context.deps({ api: fake.api, storage: storage.storage, options: { maxFileBytes: 10 } })),
  ).rejects.toThrow(/maxFileBytes/)
  expect(
    publishArtifact({ path: "report" }, context.deps({ api: fake.api, storage: storage.storage, options: { maxTotalBytes: 20 } })),
  ).rejects.toThrow(/maxTotalBytes/)
  expect(
    publishArtifact({ path: "report" }, context.deps({ api: fake.api, storage: storage.storage, options: { maxFiles: 1 } })),
  ).rejects.toThrow(/maxFiles/)
})

test("skips symlinks and tool directories", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })
  await symlink(join(context.folder, "index.html"), join(context.folder, "linked.html"))
  await mkdir(join(context.folder, "node_modules/pkg"), { recursive: true })
  await writeFile(join(context.folder, "node_modules/pkg/index.js"), "module.exports = 1")
  await mkdir(join(context.folder, ".git"), { recursive: true })
  await writeFile(join(context.folder, ".git/config"), "[core]")
  await writeFile(join(context.folder, ".DS_Store"), "junk")

  const result = await publishArtifact({ path: "report" }, deps)

  expect(result.files).toBe(3)
  expect(Object.keys(fake.creates()[0]?.input?.files ?? {}).sort()).toEqual(["index.html", "raw/submit-response.json"])
})

test("keeps unicode relative paths", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })
  await writeFile(join(context.folder, "café.html"), "<p>café</p>")

  const result = await publishArtifact({ path: "report" }, deps)

  expect(result.files).toBe(4)
  expect(fake.creates()[0]?.input?.files["café.html"]).toBe("<p>café</p>")
})

test("honours explicit base URL priority", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const options = { publicBaseUrl: "http://public.example:1" }

  const explicit = await publishArtifact(
    { path: "report", baseUrl: "http://input.example:3" },
    context.deps({ api: fake.api, storage: storage.storage, options, serverUrl: "http://server.example:2" }),
  )
  const publicBase = await publishArtifact(
    { path: "report" },
    context.deps({ api: fake.api, storage: storage.storage, options, serverUrl: "http://server.example:2" }),
  )
  const serverBase = await publishArtifact(
    { path: "report" },
    context.deps({ api: fake.api, storage: storage.storage, serverUrl: "http://server.example:2" }),
  )

  expect(explicit.absoluteUrl).toBe(`http://input.example:3/api/experimental/artifacts/${explicit.id}/view/`)
  expect(publicBase.absoluteUrl).toBe(`http://public.example:1/api/experimental/artifacts/${publicBase.id}/view/`)
  expect(serverBase.absoluteUrl).toBe(`http://server.example:2/api/experimental/artifacts/${serverBase.id}/view/`)
})

test("an explicit key shares one artifact across folders", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })
  const other = join(context.workspace, "other")
  await mkdir(other, { recursive: true })
  await writeFile(join(other, "index.html"), "<html>other</html>")

  const first = await publishArtifact({ path: "report", key: "shared" }, deps)
  const second = await publishArtifact({ path: "other", key: "shared" }, deps)

  expect(first.action).toBe("created")
  expect(second.action).toBe("updated")
  expect(second.id).toBe(first.id)
  expect(fake.creates()).toHaveLength(1)
  expect(fake.updates()).toHaveLength(1)
  expect([...storage.values.keys()]).toEqual([`publish:${sha256("shared")}`])
})

test("default keys do not collide across folders", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })
  const other = join(context.workspace, "other")
  await mkdir(other, { recursive: true })
  await writeFile(join(other, "index.html"), "<html>other</html>")

  const first = await publishArtifact({ path: "report" }, deps)
  const second = await publishArtifact({ path: "other" }, deps)

  expect(second.id).not.toBe(first.id)
  expect(fake.creates()).toHaveLength(2)
  expect(storage.values.size).toBe(2)
})

test("treats known binary extensions as binary even when bytes decode as text", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })
  await writeFile(join(context.folder, "font.woff"), "wOFF0000")

  const result = await publishArtifact({ path: "report" }, deps)

  expect(result.binaryFiles).toBe(2)
  expect(fake.creates()[0]?.input?.files["font.woff"]).toBeUndefined()
  expect(new Uint8Array(await readFile(join(context.dataHome, "opencode", "artifacts", result.id, "font.woff")))).toEqual(
    new Uint8Array(Buffer.from("wOFF0000")),
  )
})

test("a failed binary copy records dirty and the next publish repairs it", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const badDataHome = join(context.base, "not-a-directory")
  await writeFile(badDataHome, "x")
  const key = `publish:${sha256(`prj_1:${await realpath(context.folder)}`)}`

  expect(
    publishArtifact({ path: "report" }, context.deps({ api: fake.api, storage: storage.storage, dataHome: badDataHome })),
  ).rejects.toThrow(/Failed to copy/)

  const dirty = storage.values.get(key) as Record<string, unknown>
  expect(dirty.dirty).toBe(true)

  const repaired = await publishArtifact(
    { path: "report" },
    context.deps({ api: fake.api, storage: storage.storage, dataHome: context.dataHome }),
  )

  expect(repaired.action).toBe("updated")
  expect(fake.updates()).toHaveLength(1)
  expect(new Uint8Array(await readFile(join(context.dataHome, "opencode", "artifacts", repaired.id, "screens", "01.png")))).toEqual(
    new Uint8Array(PNG),
  )
  expect((storage.values.get(key) as Record<string, unknown>).dirty).toBeUndefined()
})

test("repairs a missing copied binary on an unchanged publish", async () => {
  const context = await fixture()
  const fake = fakeapi()
  const storage = fakeStorage()
  const deps = context.deps({ api: fake.api, storage: storage.storage })

  const first = await publishArtifact({ path: "report" }, deps)
  const copied = join(context.dataHome, "opencode", "artifacts", first.id, "screens", "01.png")
  await rm(copied)

  const second = await publishArtifact({ path: "report" }, deps)

  expect(second.action).toBe("unchanged")
  expect(second.id).toBe(first.id)
  expect(fake.creates()).toHaveLength(1)
  expect(fake.updates()).toHaveLength(0)
  expect(new Uint8Array(await readFile(copied))).toEqual(new Uint8Array(PNG))
})
