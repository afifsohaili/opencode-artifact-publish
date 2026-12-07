import { describe, expect, test } from "bun:test"
import { formatAge, platformCommand } from "../src/tui"

const URL_UNDER_TEST = "http://mac.tailnet.ts.net:15001/api/experimental/artifacts/art_1/view/"

describe("platformCommand", () => {
  test("opens with open on macOS", () => {
    expect(platformCommand(URL_UNDER_TEST, "darwin")).toEqual({ command: "open", args: [URL_UNDER_TEST] })
  })

  test("opens with xdg-open on Linux", () => {
    expect(platformCommand(URL_UNDER_TEST, "linux")).toEqual({ command: "xdg-open", args: [URL_UNDER_TEST] })
  })

  test("opens with cmd start on Windows", () => {
    expect(platformCommand(URL_UNDER_TEST, "win32")).toEqual({
      command: "cmd",
      args: ["/c", "start", "", URL_UNDER_TEST],
    })
  })

  test("passes the URL to each platform unchanged", () => {
    const url = "http://127.0.0.1:4096/view/?a=1&b=two"
    expect(platformCommand(url, "linux").args.at(-1)).toBe(url)
    expect(platformCommand(url, "win32").args.at(-1)).toBe(url)
  })
})

describe("formatAge", () => {
  const now = Date.UTC(2026, 11, 7, 12, 0, 0)

  test("treats the last minute and future timestamps as just now", () => {
    expect(formatAge(now - 30_000, now)).toBe("just now")
    expect(formatAge(now + 60_000, now)).toBe("just now")
  })

  test("formats minutes, hours, days, months, and years", () => {
    expect(formatAge(now - 5 * 60_000, now)).toBe("5m ago")
    expect(formatAge(now - 2 * 3_600_000, now)).toBe("2h ago")
    expect(formatAge(now - 3 * 86_400_000, now)).toBe("3d ago")
    expect(formatAge(now - 40 * 86_400_000, now)).toBe("1mo ago")
    expect(formatAge(now - 400 * 86_400_000, now)).toBe("1y ago")
  })
})
