# Plan: artifact_publish

| Phase | Ticket | Status | Commit |
|---|---|---|---|
| 01 | Publish core and tool | Shipped | `8effb22` |
| 02 | Companion skill and MagicDNS | Shipped | `43bdb6a` |
| 03 | TUI list and open | Shipped | `55407a2` |
| 04 | Desktop panel | Shipped | `46d43e3` |
| 05 | README, example, release | Shipped | `1c96a51` · [v0.1.0](https://github.com/afifsohaili/opencode-artifact-publish/releases/tag/v0.1.0) |

## Divergences from the plan

- Phase 01 reads the live service record from `$XDG_STATE_HOME/opencode/service.json` first, then the user config. The initial spec only named the config path.
- Phase 01 unwraps the real API envelope: `{ location, data: Info }` for create/update and `{ location, data: { info, files } }` for get.
- The local provider folder is written directly after create/update. This is the v1 binary path; it couples to the local provider's data directory.
- A shared base URL helper lives in `src/url.ts` so the TUI and Desktop panel choose the same MagicDNS/loopback URL.
- The Desktop panel filters by session ID and keys its resource by session ID plus directory, so switching sessions in one project refetches.
- Phase 03 needed a global keymap mode fix so the palette command works outside the base input mode.

## Live verification

- The plugin loads from `file://{env:HOME}/Projects/opencode-artifact-publish`; `/api/plugin` reports `server`, `tui`, and `gui` active.
- The Code Mode tool `artifact.publish` is present, and the `artifact-publish` skill loads.
- `learning/opencode-artifacts/live-example` published `created` → `unchanged` → `updated` on the same `art_…` ID.
- The published `screens/01-checkout.png` served as `PNG image data, 1200 x 760`.
- The course workspace published as an artifact with 10 text files and no binaries.
- The TUI `/artifacts` dialog opened in a real `opencode` session and listed the published artifacts.
- Both MagicDNS view URLs returned `200` with the server credential; the MagicDNS PNG route also returned `200`.

## Next phase must-know

- The mobile link still depends on the app sharing the server session. If it does not, a signed session token or a share sidecar is the next feature.
- The GUI panel was verified by bundle registration smoke and unit helpers, not by opening OpenCode Desktop.
