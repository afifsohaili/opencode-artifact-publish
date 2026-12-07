import { expect, test } from "bun:test"
import { resolve } from "node:path"
import plugin from "../src/index"

interface RegisteredSkill {
  id: string
  name: string
  description?: string
  autoinvoke?: boolean
  path: string
  content: string
}

async function setupSkills(): Promise<RegisteredSkill[]> {
  const skills: RegisteredSkill[] = []
  const context = {
    options: {},
    location: { directory: "/workspace", project: { id: "prj_1" } },
    storage: { get: async () => undefined, set: async () => undefined },
    tool: {
      transform: async (callback: (editor: unknown) => void) => {
        callback({ namespace: () => undefined, add: () => undefined })
        return { dispose: async () => undefined }
      },
    },
    skill: {
      transform: async (callback: (editor: unknown) => void) => {
        callback({
          list: () => [] as const,
          get: () => undefined,
          add: (skill: RegisteredSkill) => {
            skills.push(skill)
          },
          update: () => undefined,
          remove: () => undefined,
        })
        return { dispose: async () => undefined }
      },
      reload: async () => undefined,
    },
  }

  await plugin.setup(context as never)
  return skills
}

test("registers one artifact-publish skill for the companion instructions", async () => {
  const skills = await setupSkills()

  expect(skills).toHaveLength(1)
  const skill = skills[0] as RegisteredSkill
  expect(skill.id).toBe("artifact-publish")
  expect(skill.name).toBe("Artifact Publish")
  expect(skill.description).toBe("Publish an HTML report folder and return a MagicDNS link for Session Media.")
  expect(skill.autoinvoke).toBe(true)
  expect(skill.path).toBe(resolve(import.meta.dir, "..", "skills", "artifact-publish", "SKILL.md"))
})

test("registers the SKILL.md body without frontmatter", async () => {
  const [skill] = (await setupSkills()) as RegisteredSkill[]

  expect(skill.content.startsWith("# Artifact publish")).toBe(true)
  expect(skill.content).not.toContain("name: artifact-publish")
  expect(skill.content).toContain("tailscale status")
  expect(skill.content).toContain("baseUrl")
  expect(skill.content).toContain("Published:")
})
