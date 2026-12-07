const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]"])

export function pickBaseUrl(urls: readonly string[], publicBaseUrl?: string): string {
  if (publicBaseUrl?.trim()) return trimSlash(publicBaseUrl.trim())
  const reachable = urls.find((url) => !isLoopback(url))
  return trimSlash(reachable ?? urls[0] ?? "http://127.0.0.1:15001")
}

export function artifactUrl(url: string, base: string): string {
  try {
    return new URL(url, base).href
  } catch {
    return url
  }
}

export function isLoopback(value: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase()
    return LOOPBACK_HOSTS.has(host)
  } catch {
    return false
  }
}

function trimSlash(value: string): string {
  return value.replace(/\/+$/, "")
}
