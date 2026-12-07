# Plan: artifact_publish

| Phase | Ticket | Status | Commit |
|---|---|---|---|
| 01 | Publish core and tool | Shipped | `8effb22` |
| 02 | Companion skill and MagicDNS | Running | — |
| 03 | TUI list and open | Running | — |
| 04 | Desktop panel | Running | — |
| 05 | README, example, release | Pending | — |

## Divergences from the plan

- Phase 01 reads the live service record from `$XDG_STATE_HOME/opencode/service.json` first, then the user config. The initial spec only named the config path.
- Phase 01 unwraps the real API envelope: `{ location, data: Info }` for create/update and `{ location, data: { info, files } }` for get.
- The local provider folder is written directly after create/update. This is the v1 binary path; it couples to the local provider's data directory.
- A shared base URL helper lives in `src/url.ts` so the TUI and Desktop panel choose the same MagicDNS/loopback URL.

## Next phase must-know

- Phase 02 registers the skill; it must not change `artifact_publish` behavior.
- Phases 02 and 03 must not commit the placeholder GUI bundle. Phase 04 owns `dist/gui-experimental.cjs`.
- Phase 05 adds the release tag and the Session Media screenshot.
