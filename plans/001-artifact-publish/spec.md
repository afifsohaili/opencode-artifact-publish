# Spec: artifact_publish

## Problem Statement

An agent that builds a verification report produces an HTML folder with screenshots and raw responses. Delivering it today means starting `python3 -m http.server` for that folder, remembering a port, and handing over a link that dies with the terminal. The same report published twice creates two links. The mobile app cannot see the report in Session Media → Links unless the URL appears in the assistant reply.

## Solution

A public OpenCode plugin with one tool, `artifact_publish`, that turns a server-local folder into a built-in OpenCode artifact:

- Upserts by a stable key, so the same folder always returns the same URL.
- Sends UTF-8 files through the artifact API and copies binary files into the local provider folder, so `img src="screens/01.png"` works unchanged.
- Returns an absolute MagicDNS URL.
- Ships a companion `artifact-publish` skill that checks Tailscale and puts the URL on its own line in the final reply, which is what Session Media → Links indexes.
- Adds a TUI `/artifacts` list and a Desktop side panel.

No second web app, no Next.js, no database, no per-report server.

## User Stories

1. As an agent, I want to publish a folder with `artifact_publish`, so that the report has a durable URL without starting a server.
2. As an agent, I want to republish the same folder, so that the reader keeps the same link.
3. As an agent, I want screenshots referenced by relative paths to work, so that I do not rewrite the HTML.
4. As an agent, I want the tool to tell me whether it created, updated, or skipped the artifact, so that I can report the result honestly.
5. As an agent, I want a deleted artifact to be recreated on the next publish, so that a stale mapping does not block me.
6. As an agent, I want a clear error when the entry file is missing, so that I can fix the folder.
7. As an agent, I want a clear error when a secret file is present, so that I do not leak credentials.
8. As an agent, I want a clear error when the path is outside the workspace, so that I do not publish unrelated files.
9. As an agent, I want the source folder left untouched, so that publishing does not dirty the repository.
10. As an agent, I want an optional explicit key, so that one artifact can be fed from more than one folder.
11. As an agent, I want the title to change without changing the URL, so that a report can be renamed.
12. As an agent, I want to choose the entry file, so that `report.html` works as well as `index.html`.
13. As a developer, I want the default key scoped by project and real path, so that two repositories cannot collide.
14. As a developer, I want a content hash, so that an unchanged publish does not churn `time.updated`.
15. As a developer, I want binary files copied after create and update, so that the local provider serves them.
16. As a developer, I want a `force` escape hatch for intentional credential-looking example text.
17. As a developer, I want plugin options for base URL, server URL, password, and size limits, so that a remote or unusual setup works.
18. As a mobile user, I want the MagicDNS link to appear in Session Media → Links, so that I can open the report from my phone.
19. As a mobile user, I want the link to survive a republish, so that a saved link does not go stale.
20. As a TUI user, I want `/artifacts` to list this project’s artifacts, so that I can reopen one without remembering an ID.
21. As a TUI user, I want selecting an artifact to open it, so that I do not copy URLs by hand.
22. As a Desktop user, I want a side panel of artifacts for the current session, so that I can open one beside the chat.
23. As a Desktop user, I want the panel to open the artifact in the browser pane, so that I stay in the app.
24. As a user, I want one install command and one config flag, so that adoption is trivial.
25. As a user, I want the README to explain the limits, so that I do not expect comments or versions.
26. As a maintainer, I want one tested seam, so that the API and UI cannot drift.
27. As a maintainer, I want the GUI to build in CI, so that the experimental bundle does not rot.
28. As a user, I want a fallback to localhost when Tailscale is down, so that local work still publishes.

## Implementation Decisions

### Tool contract

`artifact_publish` takes:

- `path`: relative to the workspace or absolute inside it.
- `title?`: defaults to the folder name.
- `entry?`: defaults to `index.html`.
- `key?`: overrides the default identity.
- `baseUrl?`: overrides the returned link base.
- `force?`: allows credential-looking text.

Returns:

```ts
{
  id: string
  url: string
  absoluteUrl: string
  action: "created" | "updated" | "unchanged"
  title: string
  entry: string
  files: number
  textFiles: number
  binaryFiles: number
  bytes: number
}
```

### Identity and upsert

- Default key: `projectID + ":" + realpath(path)`.
- Storage key: `publish:` + SHA-256 of the identity.
- Stored record: `{ id, hash, title, entry, url, path, updated }`.
- Read the record; `artifact_get(id)` to verify it still exists. A 404 recreates.
- Compare a content hash over sorted relative paths and bytes. Same hash and title returns `unchanged` without an API write.
- Otherwise `artifact_update`, copy binary files, store the new hash.
- No record: `artifact_create`, copy binary files, store the record.
- Serialize publishes per identity with an in-process mutex.

### Directory reads

- Restrict to the workspace unless `allowOutsideWorkspace` is true.
- Reject `..`, absolute paths outside the root, NUL, and symlinked directories.
- Skip `.git`, `node_modules`, `.DS_Store`, and `.worktrees`.
- Refuse `.env`, `.env.*`, `*.pem`, `*.key`, `id_rsa`, `id_ed25519`, and credential-shaped text unless `force`.
- Limits: 10 MiB per file, 50 MiB total, 500 files. Configurable.
- UTF-8 files go into the API `files` map. Everything else is copied as bytes.

### Artifact API

- Use the OpenCode HTTP API: `POST/PATCH/GET /api/experimental/artifacts` with `location[directory]`.
- Resolve the server from `serverUrl`, `OPENCODE_SERVER_URL`, or the OpenCode service config. Resolve the password from `password` or the service config.
- Basic auth: `opencode:<password>`.
- Pass `sessionID` so the artifact is associated with the publishing session.
- The local provider folder is `resolveDataHome()/opencode/artifacts/<id>`.
- Copy binaries after create/update with temp-file-then-rename.
- A failed binary copy records `dirty`; the next publish repairs it.

### URL

- The API returns a relative `/api/.../view/` URL.
- `absoluteUrl = new URL(info.url, baseUrl).href`.
- `baseUrl` priority: tool input, then `publicBaseUrl`, then the server URL.
- The companion skill supplies the MagicDNS base.

### Companion skill

- Register `artifact-publish` through `ctx.skill.transform`.
- The skill checks `tailscale status --json`, strips the trailing dot, and builds `http://<dns>:<port>`.
- It calls `artifact_publish` and requires the final reply to contain `Published: <absoluteUrl>` on its own line.
- If Tailscale is down, it falls back to `http://127.0.0.1:<port>` and says the link is local only.

### TUI

- `/artifacts` command with alias `/artifact`.
- List via `client.experimental.artifacts.list({ location })`.
- Select dialog; open the URL with `open` on macOS, `xdg-open` on Linux, `start` on Windows.
- Base URL from `publicBaseUrl`, else `client.server.info().urls` non-loopback, else loopback.

### Desktop

- Side panel `artifact-publish:artifacts`, width `narrow`.
- List via `ctx.client.experimental.artifacts.list`.
- Open with the `Browser` contract when active; otherwise `ctx.system.openExternal`.
- Build with the `gui()` Vite preset to `dist/gui-experimental.cjs`.

### Configuration

`publicBaseUrl`, `serverUrl`, `password`, `allowOutsideWorkspace`, `maxFileBytes`, `maxTotalBytes`, `maxFiles`.

## Testing Decisions

- One seam: `publishArtifact(input, deps)`. Tests call it with a temp directory, a fake artifact API, a fake storage map, and a temp artifact root.
- Feature tests assert external behavior: the created/updated/unchanged result, the API calls, the copied binary file, and the returned absolute URL.
- Edge cases in unit tests: missing entry, traversal, secret files, symlinks, empty folder, unicode, size limits, deleted artifact, changed title, explicit key, force.
- TUI tests cover pure formatting and base URL selection.
- GUI verification is `bun run build` plus a manual panel smoke test.

## Out of Scope

- Comments, approvals, and review threads.
- Version history and diffs.
- Typed report, diagram, chart, wireframe, or map tools.
- Public share links or a separate artifact service.
- A Next.js app.
- Cloud providers (R2, S3, Console).
- Mobile app changes; the link relies on the existing Session Media extractor.

## Further Notes

- OpenCode artifacts are experimental. Pin `@opencode/plugin` and re-test against each OpenCode minor.
- The local provider path is an implementation detail. If it moves, the publisher needs a provider adapter or a sidecar.
- The link is authenticated. If the mobile browser does not share the app session, a session token or share sidecar is the next step.
