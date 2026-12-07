import { expect, test } from "bun:test"
import { artifactRows, formatAge, panelKey, panelTabs, sessionResourceKey } from "../src/panel"

test("lists the artifacts tab only when it is open", () => {
  expect(panelTabs(["artifacts"])).toEqual([{ id: "artifacts", title: "Artifacts", closable: "compact" }])
  expect(panelTabs(["other"])).toEqual([])
  expect(panelTabs([])).toEqual([])
})

test("returns the same tab object on every call", () => {
  expect(panelTabs(["artifacts"])[0]).toBe(panelTabs(["artifacts"])[0])
})

test("builds the host panel key from the plugin id", () => {
  expect(panelKey("artifact-publish")).toBe("artifact-publish:artifacts")
})

test("formats recent ages in minutes and hours", () => {
  expect(formatAge(1_000, 1_000)).toBe("just now")
  expect(formatAge(0, 59_999)).toBe("just now")
  expect(formatAge(0, 60_000)).toBe("1m ago")
  expect(formatAge(0, 59 * 60_000 + 59_000)).toBe("59m ago")
  expect(formatAge(0, 3_600_000)).toBe("1h ago")
  expect(formatAge(0, 23 * 3_600_000 + 59 * 60_000)).toBe("23h ago")
})

test("formats ages in days, then as a date", () => {
  expect(formatAge(0, 86_400_000)).toBe("1d ago")
  expect(formatAge(0, 6 * 86_400_000 + 3_600_000)).toBe("6d ago")
  expect(formatAge(Date.UTC(2026, 0, 5, 12), Date.UTC(2026, 0, 20))).toBe("2026-01-05")
})

test("treats a future update time as now", () => {
  expect(formatAge(2_000, 1_000)).toBe("just now")
})

test("keys the resource by session id and directory", () => {
  expect(sessionResourceKey({ id: "ses_1", directory: "/repo" })).toBe("ses_1:/repo")
  expect(sessionResourceKey({ id: "ses_1", directory: "/repo" })).not.toBe(
    sessionResourceKey({ id: "ses_2", directory: "/repo" }),
  )
})

test("joins each artifact URL to the base and shows its age", () => {
  const now = 10 * 60_000
  const rows = artifactRows(
    [
      {
        id: "art_1",
        title: "Report",
        url: "/api/experimental/artifacts/art_1/view/",
        time: { updated: now - 2 * 60_000 },
      },
    ],
    "http://mac.tailnet.ts.net:15001",
    now,
  )

  expect(rows).toEqual([
    {
      id: "art_1",
      title: "Report",
      age: "2m ago",
      href: "http://mac.tailnet.ts.net:15001/api/experimental/artifacts/art_1/view/",
    },
  ])
})

test("lists the newest artifact first", () => {
  const now = 60 * 60_000
  const rows = artifactRows(
    [
      {
        id: "old",
        title: "Old",
        url: "/api/experimental/artifacts/old/view/",
        time: { updated: now - 30 * 60_000 },
      },
      {
        id: "new",
        title: "New",
        url: "/api/experimental/artifacts/new/view/",
        time: { updated: now - 60_000 },
      },
    ],
    "http://127.0.0.1:15001",
    now,
  )

  expect(rows.map((row) => row.id)).toEqual(["new", "old"])
})

test("keeps an absolute artifact URL", () => {
  const rows = artifactRows(
    [{ id: "art_1", title: "Report", url: "https://cdn.example/report/", time: { updated: 0 } }],
    "http://127.0.0.1:15001",
    0,
  )

  expect(rows[0].href).toBe("https://cdn.example/report/")
})
