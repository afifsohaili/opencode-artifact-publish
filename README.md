# opencode-artifact-publish

[![CI](https://github.com/afifsohaili/opencode-artifact-publish/actions/workflows/ci.yml/badge.svg)](https://github.com/afifsohaili/opencode-artifact-publish/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/afifsohaili/opencode-artifact-publish)](https://github.com/afifsohaili/opencode-artifact-publish/releases)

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

Requires OpenCode 2.4.5 or newer and `experimental.artifacts` enabled.

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "experimental": { "artifacts": true },
  "plugins": ["file://{env:HOME}/Projects/opencode-artifact-publish"]
}
```

Clone the repo, point the plugin at the checkout, and OpenCode loads the server tool, the TUI command, and the Desktop panel from the package exports. The GUI bundle is committed; no build step for users.

`{env:HOME}` keeps the same config working on every machine. Change `Projects/opencode-artifact-publish` if you clone somewhere else.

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

The companion `artifact-publish` skill checks Tailscale, picks the MagicDNS host, and forces that line into the final reply.

## Session Media

The OpenCode mobile app collects links from the assistant’s reply, not from tool output. The skill ends with:

```text
Published: http://mac.tailnet.ts.net:15001/api/experimental/artifacts/art_…/view/
```

That line appears in **Session Media → Links** under “Shared by the agent.” Republishing keeps the same URL, so the saved link keeps working.

If the link asks for a password, it is the OpenCode server password from `~/.config/opencode/service.json`.

## Surfaces

| Surface | How |
|---|---|
| Agent | `artifact_publish({ path, title })` |
| TUI | `/artifacts` lists this project’s artifacts and opens the selected one. |
| Desktop | The **Artifacts** side panel lists the session’s artifacts and opens one in the browser pane. |
| Mobile | The published link appears in Session Media → Links. |

## How it works

### Relative assets

Text files go through the OpenCode artifact API. Binary files are copied into the local provider folder after create/update. The page keeps its relative paths:

```html
<img src="screens/01-cart.png">
```

The view route serves both `index.html` and `screens/01-cart.png` from the same artifact folder. No data URLs, no base64, no rewriting.

### Identity and upsert

The default key is `projectID + realpath(path)`.

- First publish: `artifact_create`, returns an `art_…` ID and URL.
- Same folder, same content: `unchanged`, no write, same URL.
- Same folder, changed content: `artifact_update`, same URL.
- Artifact deleted elsewhere: the next publish recreates it.
- Folder moved: new artifact; the old URL still works.

Pass `key` to share one artifact across folders, or `title` to change the label without changing the URL.

### What gets published

- UTF-8 files: HTML, CSS, JS, JSON, Markdown, CSV, SVG, and friends.
- Binary files: PNG, JPEG, GIF, WebP, PDF, WOFF, and friends.
- Refused: `.env`, `.env.*`, `*.pem`, `*.key`, `id_rsa`, `id_ed25519`, `*.p12`, `*.pfx`, and credential-shaped text.
- Skipped: `.git`, `node_modules`, `.worktrees`, `.DS_Store`, symlinks.
- The source directory stays untouched.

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
| `maxFiles` | 500 | Per-publish file count |

```jsonc
{
  "plugins": [
    {
      "package": "file://{env:HOME}/Projects/opencode-artifact-publish",
      "options": {
        "publicBaseUrl": "http://mac.tailnet.ts.net:15001"
      }
    }
  ]
}
```

## Security

- Publishing is limited to the workspace unless `allowOutsideWorkspace` is true.
- Secret files and credential-shaped text are refused before upload.
- The link is an authenticated server URL. Anyone who can reach the server and pass its auth can read the artifact.
- Artifact HTML is untrusted. OpenCode serves it with `Content-Security-Policy: sandbox allow-scripts`.
- The tool reads the server password from the local OpenCode service config. It never logs or returns it.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Cannot publish: no OpenCode server URL` | Set `serverUrl` in plugin options, or check `~/.local/state/opencode/service.json`. |
| `Artifacts are disabled` | Set `"experimental": { "artifacts": true }` and reload config. |
| Link opens a password prompt | Use the OpenCode server password. For a phone link that should not prompt, pair the app or use a session token. |
| Relative image is broken | Confirm the file exists inside the published folder and the path matches exactly. |
| Artifact list is empty | The list is project-scoped; run it from a session in the project that published the artifact. |
| `unchanged` but a screenshot is missing | Publish again; binary repair is part of the upsert path. |
| `/reload` throws `DirectoryNotFoundError` for a deleted artifact folder | A stale location is cached. Evict it: `opencode api delete "/api/debug/location?location[directory]=<deleted path>"`, then reload. |

## Limits

- OpenCode artifacts are experimental.
- The built-in local provider has no gallery, versions, or comments. This plugin adds a TUI list and a Desktop panel; it does not add review threads.
- The link is not a public share. For a public snapshot, export the folder elsewhere.
- The local provider stores artifacts under the OpenCode data directory, outside the workspace.
- macOS and Linux are the tested platforms.

## Development

```sh
bun install
bun run typecheck
bun test
bun run build
```

One seam: `publishArtifact(input, deps)` in `src/publish.ts`. Tests use a temp directory and a fake artifact API. The tool adapter and UI only format and call it.

The GUI uses `@opencode/plugin/gui/vite` and must be rebuilt after changing `src/gui.tsx`:

```sh
bun run build
```

Commit `dist/gui-experimental.cjs` with the change.

## License

MIT
