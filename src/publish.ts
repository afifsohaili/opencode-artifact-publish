import { createHash, randomUUID } from "node:crypto"
import { mkdir, readFile, readdir, realpath, rename, stat, unlink, writeFile } from "node:fs/promises"
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path"

export interface PublishInput {
  path: string
  title?: string
  entry?: string
  key?: string
  baseUrl?: string
  force?: boolean
}

export interface ArtifactApiInput {
  title: string
  entry: string
  files: Record<string, string>
  sessionID?: string
}

export interface ArtifactInfo {
  id: string
  title: string
  entry: string
  url: string
}

export interface ArtifactApi {
  create(input: ArtifactApiInput): Promise<ArtifactInfo>
  update(id: string, input: ArtifactApiInput): Promise<ArtifactInfo>
  get(id: string): Promise<ArtifactInfo | null>
}

export interface PublishStorage {
  get(key: string): Promise<unknown>
  set(key: string, value: unknown): Promise<void>
}

export interface PublishOptions {
  allowOutsideWorkspace?: boolean
  maxFileBytes?: number
  maxTotalBytes?: number
  maxFiles?: number
  publicBaseUrl?: string
}

export interface PublishDeps {
  workspace: string
  projectID: string
  sessionID?: string
  dataHome: string
  storage: PublishStorage
  api: ArtifactApi
  serverUrl?: string
  options?: PublishOptions
}

export interface PublishResult {
  id: string
  url: string
  absoluteUrl: string
  action: "created" | "updated" | "unchanged"
  title: string
  entry: string
  files: number
  textFiles: number
  binaryFiles: number
  bytes: number
}

export interface PublishRecord {
  id: string
  hash: string
  title: string
  entry: string
  url: string
  path: string
  updated: number
  dirty?: boolean
}

const DEFAULT_ENTRY = "index.html"
const DEFAULT_MAX_FILE_BYTES = 10 * 1024 * 1024
const DEFAULT_MAX_TOTAL_BYTES = 50 * 1024 * 1024
const DEFAULT_MAX_FILES = 500
const SKIP_NAMES = new Set([".git", "node_modules", ".worktrees", ".DS_Store"])
const BINARY_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "avif",
  "bmp",
  "ico",
  "tif",
  "tiff",
  "heic",
  "mp3",
  "wav",
  "ogg",
  "oga",
  "m4a",
  "aac",
  "flac",
  "opus",
  "weba",
  "mp4",
  "m4v",
  "webm",
  "mov",
  "ogv",
  "mkv",
  "pdf",
  "ttf",
  "otf",
  "woff",
  "woff2",
  "docx",
  "xlsx",
  "pptx",
  "zip",
  "gz",
  "br",
  "wasm",
])

interface CollectedFile {
  relative: string
  bytes: Uint8Array
  text?: string
}

interface Limits {
  maxFileBytes: number
  maxTotalBytes: number
  maxFiles: number
}

export async function publishArtifact(input: PublishInput, deps: PublishDeps): Promise<PublishResult> {
  const workspace = await realpath(deps.workspace)
  const root = await resolveRoot(input.path, workspace, deps.options?.allowOutsideWorkspace === true)
  const identity = input.key?.trim() || `${deps.projectID}:${root}`
  return withLock(identity, () => publishLocked(input, deps, root, identity))
}

async function publishLocked(input: PublishInput, deps: PublishDeps, root: string, identity: string): Promise<PublishResult> {
  const limits = resolveLimits(deps.options)
  const entry = resolveEntry(input.entry)
  const files = await collectFiles(root, entry, input.force === true, limits)
  const entryFile = files.find((file) => file.relative === entry)
  if (!entryFile) {
    throw new Error(`Entry file "${entry}" was not found in ${root}. Add it or pass entry with another HTML file name.`)
  }
  if (entryFile.text === undefined) {
    throw new Error(`Entry file "${entry}" is not a UTF-8 text file. Use an HTML entry file.`)
  }

  const title = input.title?.trim() || basename(root)
  const storageKey = `publish:${digest(identity)}`
  const hash = contentHash(files, entry)
  const textFiles = files.filter((file) => file.text !== undefined)
  const binaryFiles = files.filter((file) => file.text === undefined)
  const apiInput: ArtifactApiInput = {
    title,
    entry,
    files: Object.fromEntries(textFiles.map((file) => [file.relative, file.text as string])),
    sessionID: deps.sessionID,
  }
  const stored = asRecord(await deps.storage.get(storageKey))
  const existing = stored ? await deps.api.get(stored.id) : null

  if (existing && stored && !stored.dirty && stored.hash === hash && stored.title === title && stored.entry === entry) {
    if (!(await binariesIntact(deps.dataHome, existing.id, binaryFiles))) {
      await copyBinaries(deps.dataHome, existing.id, binaryFiles)
    }
    return result(existing, files, textFiles.length, binaryFiles.length, "unchanged", input, deps)
  }

  const info = existing && stored ? await deps.api.update(existing.id, apiInput) : await deps.api.create(apiInput)

  try {
    await copyBinaries(deps.dataHome, info.id, binaryFiles)
  } catch (error) {
    await deps.storage.set(storageKey, {
      id: info.id,
      hash,
      title,
      entry,
      url: info.url,
      path: root,
      updated: Date.now(),
      dirty: true,
    } satisfies PublishRecord)
    throw error
  }

  await deps.storage.set(storageKey, {
    id: info.id,
    hash,
    title,
    entry,
    url: info.url,
    path: root,
    updated: Date.now(),
  } satisfies PublishRecord)

  return result(info, files, textFiles.length, binaryFiles.length, existing ? "updated" : "created", input, deps)
}

function result(
  info: ArtifactInfo,
  files: CollectedFile[],
  textFiles: number,
  binaryFiles: number,
  action: PublishResult["action"],
  input: PublishInput,
  deps: PublishDeps,
): PublishResult {
  return {
    id: info.id,
    url: info.url,
    absoluteUrl: absoluteUrl(info.url, input.baseUrl ?? deps.options?.publicBaseUrl ?? deps.serverUrl),
    action,
    title: info.title,
    entry: info.entry,
    files: files.length,
    textFiles,
    binaryFiles,
    bytes: files.reduce((total, file) => total + file.bytes.byteLength, 0),
  }
}

function asRecord(value: unknown): PublishRecord | undefined {
  if (!value || typeof value !== "object") return undefined
  const record = value as Partial<PublishRecord>
  if (
    typeof record.id !== "string" ||
    typeof record.hash !== "string" ||
    typeof record.title !== "string" ||
    typeof record.entry !== "string" ||
    typeof record.url !== "string"
  ) {
    return undefined
  }
  return {
    id: record.id,
    hash: record.hash,
    title: record.title,
    entry: record.entry,
    url: record.url,
    path: typeof record.path === "string" ? record.path : "",
    updated: typeof record.updated === "number" ? record.updated : 0,
    dirty: record.dirty === true || undefined,
  }
}

const locks = new Map<string, Promise<void>>()

function withLock<T>(key: string, run: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve()
  const current = previous.catch(() => undefined).then(run)
  const tail = current.then(
    () => undefined,
    () => undefined,
  )
  locks.set(key, tail)
  void tail.then(() => {
    if (locks.get(key) === tail) locks.delete(key)
  })
  return current
}


function resolveLimits(options: PublishOptions = {}): Limits {
  return {
    maxFileBytes: positive(options.maxFileBytes, DEFAULT_MAX_FILE_BYTES),
    maxTotalBytes: positive(options.maxTotalBytes, DEFAULT_MAX_TOTAL_BYTES),
    maxFiles: positive(options.maxFiles, DEFAULT_MAX_FILES),
  }
}

function positive(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback
}

async function resolveRoot(path: string, workspace: string, allowOutside: boolean): Promise<string> {
  if (!path?.trim()) throw new Error("Publish path is required.")
  if (path.includes("\0")) throw new Error("Publish path contains a null byte.")

  const target = await realpath(resolve(workspace, path)).catch((cause: unknown) => {
    throw new Error(`Publish path "${path}" does not exist.`, { cause })
  })

  if (!allowOutside && !isInside(target, workspace)) {
    throw new Error(`Refusing to publish ${target} because it is outside the workspace ${workspace}. Pick a path inside the workspace or set allowOutsideWorkspace.`)
  }
  return target
}

function isInside(target: string, parent: string): boolean {
  return target === parent || target.startsWith(parent + sep)
}

function resolveEntry(entry: string | undefined): string {
  const value = entry?.trim() || DEFAULT_ENTRY
  const normalized = value.replaceAll("\\", "/").replace(/^\.\/+/, "")
  if (isAbsolute(normalized) || normalized.split("/").some((part) => part === ".." || part === "")) {
    throw new Error(`Entry "${value}" must be a relative file inside the published folder.`)
  }
  return normalized
}

async function collectFiles(root: string, entry: string, force: boolean, limits: Limits): Promise<CollectedFile[]> {
  const files: CollectedFile[] = []
  let bytes = 0

  const walk = async (directory: string, prefix: string): Promise<void> => {
    const entries = (await readdir(directory, { withFileTypes: true })).sort((left, right) => comparePaths(left.name, right.name))

    for (const item of entries) {
      if (SKIP_NAMES.has(item.name) || item.isSymbolicLink()) continue
      const relative = prefix ? `${prefix}/${item.name}` : item.name
      if (item.isDirectory()) {
        await walk(join(directory, item.name), relative)
        continue
      }
      if (!item.isFile()) continue
      if (files.length >= limits.maxFiles) {
        throw new Error(`Folder has more than ${limits.maxFiles} files. Raise maxFiles or publish a smaller folder.`)
      }
      if (!force && isSecretName(item.name)) {
        throw new Error(`Refusing to publish ${relative} because it looks like a credential file. Remove it or pass force: true.`)
      }

      const content = await readFile(join(directory, item.name))
      if (content.byteLength > limits.maxFileBytes) {
        throw new Error(`File ${relative} is ${content.byteLength} bytes; the limit is ${limits.maxFileBytes}. Raise maxFileBytes or remove the file.`)
      }
      bytes += content.byteLength
      if (bytes > limits.maxTotalBytes) {
        throw new Error(`Folder totals more than ${limits.maxTotalBytes} bytes. Raise maxTotalBytes or remove large files.`)
      }

      const text = isBinaryName(item.name) ? undefined : decodeText(content)
      if (!force && text !== undefined && hasCredentialText(text)) {
        throw new Error(`Refusing to publish ${relative} because it contains credential-shaped text. Remove it or pass force: true.`)
      }

      files.push({ relative, bytes: content, text })
    }
  }

  await walk(root, "")
  if (files.length === 0) {
    throw new Error(`Folder ${root} is empty. Add an ${entry} file before publishing.`)
  }
  return files
}

function isSecretName(name: string): boolean {
  const lower = name.toLowerCase()
  return (
    lower === ".env" ||
    lower.startsWith(".env.") ||
    lower.endsWith(".pem") ||
    lower.endsWith(".key") ||
    lower === "id_rsa" ||
    lower === "id_ed25519" ||
    lower.endsWith(".p12") ||
    lower.endsWith(".pfx")
  )
}

function isBinaryName(name: string): boolean {
  const index = name.lastIndexOf(".")
  if (index <= 0) return false
  return BINARY_EXTENSIONS.has(name.slice(index + 1).toLowerCase())
}

const CREDENTIAL_PATTERNS = [
  /-----BEGIN(?: [A-Z0-9]+)* PRIVATE KEY-----/,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
  /\bsk-[A-Za-z0-9_-]{20,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
]

function hasCredentialText(text: string): boolean {
  return CREDENTIAL_PATTERNS.some((pattern) => pattern.test(text))
}

function decodeText(bytes: Uint8Array): string | undefined {
  if (bytes.includes(0)) return undefined
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return undefined
  }
}

function contentHash(files: CollectedFile[], entry: string): string {
  const hash = createHash("sha256")
  for (const file of [...files].sort((left, right) => comparePaths(left.relative, right.relative))) {
    hash.update(file.relative)
    hash.update("\0")
    hash.update(file.bytes)
    hash.update("\0")
  }
  hash.update("entry\0")
  hash.update(entry)
  return hash.digest("hex")
}

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex")
}

function comparePaths(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0
}

async function binariesIntact(dataHome: string, id: string, files: CollectedFile[]): Promise<boolean> {
  const root = resolve(dataHome, "opencode", "artifacts", id)
  for (const file of files) {
    const target = resolve(root, file.relative)
    if (!isInside(target, root)) return false
    try {
      const info = await stat(target)
      if (!info.isFile() || info.size !== file.bytes.byteLength) return false
    } catch {
      return false
    }
  }
  return true
}

async function copyBinaries(dataHome: string, id: string, files: CollectedFile[]): Promise<void> {  const root = resolve(dataHome, "opencode", "artifacts", id)
  for (const file of files) {
    const target = resolve(root, file.relative)
    if (!isInside(target, root)) {
      throw new Error(`Refusing to copy ${file.relative} outside the artifact folder ${root}.`)
    }
    const temporary = join(dirname(target), `.${basename(target)}.${process.pid}.${randomUUID()}.tmp`)
    try {
      await mkdir(dirname(target), { recursive: true })
      await writeFile(temporary, file.bytes)
      await rename(temporary, target)
    } catch (cause) {
      await unlink(temporary).catch(() => undefined)
      throw new Error(`Failed to copy ${file.relative} into ${root}.`, { cause })
    }
  }
}

function absoluteUrl(url: string, base: string | undefined): string {
  if (!base) return url
  try {
    return new URL(url, base).href
  } catch {
    return url
  }
}
