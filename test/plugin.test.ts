import { expect, test } from "bun:test"
import plugin, { formatPublishResult } from "../src/index"

interface AddedTool {
  name: string
  description: string
  input: { type: string; properties: Record<string, unknown>; required: string[]; additionalProperties: boolean }
  output?: { type: string }
  options?: { namespace?: string; codemode?: boolean }
  execute: (input: unknown, context: unknown) => Promise<{ content: string; output: unknown }>
}

test("server plugin exposes the artifact-publish id", () => {
  expect(plugin.id).toBe("artifact-publish")
})

test("registers artifact_publish with a JSON schema input", async () => {
  const added: AddedTool[] = []
  const namespaces: { name: string; description: string }[] = []
  const context = {
    options: {},
    location: { directory: "/workspace", project: { id: "prj_1" } },
    storage: { get: async () => undefined, set: async () => undefined },
    tool: {
      transform: async (callback: (editor: unknown) => void) => {
        callback({
          namespace: (namespace: { name: string; description: string }) => namespaces.push(namespace),
          add: (tool: AddedTool) => added.push(tool),
        })
        return { dispose: async () => undefined }
      },
    },
    skill: {
      transform: async (callback: (editor: unknown) => void) => {
        callback({ add: () => undefined })
        return { dispose: async () => undefined }
      },
    },
  }

  await plugin.setup(context as never)

  expect(added).toHaveLength(1)
  const tool = added[0] as AddedTool
  expect(tool.name).toBe("publish")
  expect(tool.options?.namespace).toBe("artifact")
  expect(tool.options?.codemode).toBe(true)
  expect(namespaces[0]?.name).toBe("artifact")
  expect(tool.description).toContain("artifact")
  expect(tool.input.type).toBe("object")
  expect(tool.input.required).toEqual(["path"])
  expect(Object.keys(tool.input.properties).sort()).toEqual(["baseUrl", "entry", "force", "key", "path", "title"])
  expect(tool.input.additionalProperties).toBe(false)
  expect(tool.output?.type).toBe("object")
  expect(tool.execute).toBeFunction()
})

test("formats the published URL and action for the model", () => {
  const content = formatPublishResult({
    id: "art_1",
    url: "/api/experimental/artifacts/art_1/view/",
    absoluteUrl: "http://mac.tailnet.ts.net:15001/api/experimental/artifacts/art_1/view/",
    action: "created",
    title: "Checkout verification",
    entry: "index.html",
    files: 4,
    textFiles: 3,
    binaryFiles: 1,
    bytes: 2048,
  })

  expect(content).toContain("Published: http://mac.tailnet.ts.net:15001/api/experimental/artifacts/art_1/view/")
  expect(content).toContain("Action: created")
  expect(content).toContain("Checkout verification")
  expect(content).toContain("index.html")
})
