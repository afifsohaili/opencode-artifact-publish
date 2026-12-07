# Changelog

## 0.1.0

- Add `artifact_publish`: publish a server-local HTML folder as a stable OpenCode artifact.
- Upsert by project ID and real path. Same folder, same URL; unchanged content is a no-op.
- Keep relative assets working by copying binary files into the local provider folder after create/update.
- Refuse secret files and credential-shaped text by default.
- Add the `artifact-publish` companion skill: Tailscale check, MagicDNS base URL, and the `Published:` line that Session Media indexes.
- Add `/artifacts` in the TUI: list this project’s artifacts and open the selected one.
- Add the Desktop Artifacts panel: list the session’s artifacts and open one in the browser pane.
- Add an example verification report with a relative screenshot.
