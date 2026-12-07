import { expect, test } from "bun:test"
import { artifactUrl, isLoopback, pickBaseUrl } from "../src/url"

test("publicBaseUrl wins over server URLs", () => {
  expect(pickBaseUrl(["http://100.64.0.1:15001"], "http://mac.tailnet.ts.net:15001/")).toBe(
    "http://mac.tailnet.ts.net:15001",
  )
})

test("picks the first non-loopback server URL", () => {
  expect(pickBaseUrl(["http://127.0.0.1:15001", "http://mac.tailnet.ts.net:15001"])).toBe(
    "http://mac.tailnet.ts.net:15001",
  )
})

test("falls back to the first URL, then loopback", () => {
  expect(pickBaseUrl(["http://127.0.0.1:4096"])).toBe("http://127.0.0.1:4096")
  expect(pickBaseUrl([])).toBe("http://127.0.0.1:15001")
})

test("joins a relative artifact URL to the base", () => {
  expect(artifactUrl("/api/experimental/artifacts/art_1/view/", "http://mac.tailnet.ts.net:15001")).toBe(
    "http://mac.tailnet.ts.net:15001/api/experimental/artifacts/art_1/view/",
  )
})

test("keeps an absolute artifact URL", () => {
  expect(artifactUrl("https://cdn.example/report/", "http://mac.tailnet.ts.net:15001")).toBe(
    "https://cdn.example/report/",
  )
})

test("recognizes loopback hosts", () => {
  expect(isLoopback("http://127.0.0.1:15001")).toBe(true)
  expect(isLoopback("http://localhost:4096")).toBe(true)
  expect(isLoopback("http://[::1]:4096")).toBe(true)
  expect(isLoopback("http://100.96.82.59:15001")).toBe(false)
})
