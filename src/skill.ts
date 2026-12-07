import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { Skill } from "@opencode/plugin"

export const SKILL_PATH = resolve(import.meta.dir, "..", "skills", "artifact-publish", "SKILL.md")

export function createArtifactPublishSkill(path: string = SKILL_PATH): Skill.Info {
  return {
    id: Skill.ID.make("artifact-publish"),
    name: Skill.Name.make("Artifact Publish"),
    description: "Publish an HTML report folder and return a MagicDNS link for Session Media.",
    autoinvoke: true,
    path: Skill.Info.fields.path.make(path),
    content: readSkillBody(path),
  }
}

export function readSkillBody(path: string = SKILL_PATH): string {
  const source = readFileSync(path, "utf8")
  const frontmatter = source.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/)
  return (frontmatter ? source.slice(frontmatter[0].length) : source).trim()
}
