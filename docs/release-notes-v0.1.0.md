# v0.1.0

Publish agent-built HTML reports as stable OpenCode artifacts, with screenshots intact and a MagicDNS link for the mobile app.

## Highlights

- `artifact_publish` with upsert by project and real path. Same folder, same URL.
- Relative assets work: `screens/01.png` is served beside `index.html`.
- Binary files are copied into the local provider folder after create/update.
- The `artifact-publish` skill checks Tailscale, uses MagicDNS, and puts the link in the final reply so it appears in Session Media → Links.
- TUI `/artifacts` list and open.
- Desktop **Artifacts** side panel.

## Install

```jsonc
{
  "experimental": { "artifacts": true },
  "plugins": ["file://{env:HOME}/Projects/opencode-artifact-publish"]
}
```

## Notes

- OpenCode artifacts are experimental.
- The link is an authenticated server URL, not a public share.
- Tested on macOS; Linux uses the same paths and opener.
