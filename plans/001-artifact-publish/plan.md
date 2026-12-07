# Plan: artifact_publish

| Phase | Ticket | Status | Commit |
|---|---|---|---|
| 01 | Publish core and tool | Shipped | `8effb22` |
| 02 | Companion skill and MagicDNS | Shipped | `43bdb6a` |
| 03 | TUI list and open | Shipped | `55407a2` |
| 04 | Desktop panel | Shipped | `46d43e3` |
| 05 | README, example, release | In progress | — |

## Divergences from the plan

- Phase 01 reads the live service record from `$XDG_STATE_HOME/opencode/service.json` first, then the user config. The initial spec only named the config path.
- Phase 01 unwraps the real API envelope: `{ location, data: Info }` for create/update and `{ location, data: { info, files } }` for get.
- The local provider folder is written directly after create/update. This is the v1 binary path; it couples to the local provider's data directory.
- A shared base URL helper lives in `src/url.ts` so the TUI and Desktop panel choose the same MagicDNS/loopback URL.
- The Desktop panel filters by session ID and keys its resource by session ID plus directory, so switching sessions in one project refetches.
- Phase 03 needed a global keymap mode fix so the palette command works outside the base input mode.

## Next phase must-know

- Phase 05 adds the release tag, the install verification, and the final README.
- The mobile link still depends on the app sharing the server session. If it does not, a signed session token or a share sidecar is the next feature.
