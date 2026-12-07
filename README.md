# opencode-artifact-publish

Publish an agent-built HTML folder as a stable artifact link, without starting a Python server.

The agent writes the HTML it already writes. `artifact_publish` uploads the folder, copies the PNGs and PDFs that `img src` and `a href` already point at, and returns one MagicDNS URL. The same folder always maps to the same artifact; publishing again updates the page in place.

```text
evidence/checkout/
  index.html
  screens/01-cart.png
  raw/submit-response.json

artifact_publish({ path: "evidence/checkout", title: "Checkout verification" })
→ http://mac.tailnet.ts.net:15001/api/experimental/artifacts/art_…/view/
```

![Published verification report](docs/example.jpg)

## Why

Agents produce verification reports, diagrams, and visual explainers. The usual delivery is a folder plus `python3 -m http.server`, which leaves a process per report, a port to remember, and a link that dies with the terminal.

This plugin turns the folder into an OpenCode artifact:

- One tool: `artifact_publish`.
- Stable URL: publishing the same folder updates the same artifact.
- Relative assets work: `screens/01.png` is served beside `index.html`.
- Mobile: the link appears in Session Media → Links under “Shared by the agent”.
- No second server, no Next.js, no database.

## Install

Requires OpenCode 2.2.4 or newer and `experimental.artifacts` enabled.

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "experimental": { "artifacts": true },
  "plugins": ["file:///absolute/path/to/opencode-artifact-publish"]
}
```

Clone the repo, point the plugin at the checkout, and OpenCode loads the server tool, the TUI command, and the Desktop panel from the package exports. The GUI bundle is committed; no build step for users.

Restart is not required. OpenCode watches config and reloads plugins.

## Use

Ask the agent to publish a folder:

```text
Build the checkout verification report in evidence/checkout, then publish it.
```

The agent calls:

```ts
artifact_publish({
  path: "evidence/checkout",
  title: "Checkout verification",
})
```

The result includes:

```text
Published: http://mac.tailnet.ts.net:15001/api/experimental/artifacts/art_…/view/
```

The companion `artifact-publish` skill checks Tailscale, picks the MagicDNS host, and forces that line into the final reply so the mobile app indexes it.

## Configuration

Plugin options are optional.

| Option | Default | Purpose |
|---|---|---|
| `publicBaseUrl` | detected | Base URL used in returned links, e.g. `http://mac.tailnet.ts.net:15001` |
| `serverUrl` | service config | OpenCode server used by the tool |
| `password` | service config | Server password, if not using the service config |
| `allowOutsideWorkspace` | `false` | Allow publishing a directory outside the workspace |
| `maxFileBytes` | 10 MiB | Per-file limit |
| `maxTotalBytes` | 50 MiB | Per-publish limit |

```jsonc
{
  "plugins": [
    {
      "package": "opencode-artifact-publish",
      "options": {
        "publicBaseUrl": "http://mac.tailnet.ts.net:15001"
      }
    }
  ]
}
```

## What gets published

- UTF-8 files are sent to the artifact service: HTML, CSS, JS, JSON, Markdown, CSV, SVG, and friends.
- Binary files are copied into the local artifact folder after create/update: PNG, JPEG, GIF, WebP, PDF, WOFF, and friends.
- `.env`, private keys, and credential-shaped text are refused.
- Symlinks, `node_modules`, and `.git` are skipped.
- The source directory stays untouched.

## Identity

The default key is `projectID + realpath(path)`. Publishing the same folder from any session updates the same artifact. Move the folder and you get a new artifact; the old link still works.

Pass `key` to share one artifact across folders, or `title` to change the label without changing the URL.

## Limits

- OpenCode artifacts are experimental.
- The built-in local provider has no built-in gallery, versions, or comments. This plugin adds a TUI list and a Desktop panel; it does not add review threads.
- The link is an authenticated server URL, not a public share. For a public snapshot, export the folder elsewhere.
- The local provider stores artifacts under the OpenCode data directory, outside the workspace.

## Development

```sh
bun install
bun run typecheck
bun test
bun run build
```

One seam: `publishArtifact(input, deps)` in `src/publish.ts`. Tests use a temp directory and a fake artifact API. The tool adapter and UI only format and call it.

## License

MIT
