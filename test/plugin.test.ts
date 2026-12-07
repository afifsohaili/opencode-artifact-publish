import { expect, test } from "bun:test"
import plugin from "../src/index"

test("server plugin exposes the artifact-publish id", () => {
  expect(plugin.id).toBe("artifact-publish")
})
