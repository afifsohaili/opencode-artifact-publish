# Security

## Reporting

Report a vulnerability with GitHub’s private vulnerability reporting on this repository. Do not open a public issue for an unpatched vulnerability.

## Boundaries

- Artifact HTML is untrusted. OpenCode serves it with `Content-Security-Policy: sandbox allow-scripts`, which gives the page an opaque origin. Do not add `allow-same-origin`.
- The published link is an authenticated OpenCode server URL. Anyone who can reach the server and pass its auth can read the artifact.
- The tool reads the server password from the local OpenCode service config. It never logs or returns it.
- Publishing is limited to the workspace by default. `allowOutsideWorkspace` is an explicit opt-out.
- `.env`, `.env.*`, `*.pem`, `*.key`, `id_rsa`, `id_ed25519`, `*.p12`, `*.pfx`, and credential-shaped text are refused unless `force: true`.
- The local provider writes binary assets under the OpenCode data directory. Treat that directory as part of the artifact store, not as a scratch area.

## What is not protected

- A user who can edit the source folder can publish anything that passes the checks. `force: true` bypasses the credential scan.
- The mobile link may require the OpenCode server password if the app’s browser does not share the app session.
- `experimental.artifacts` is an unstable OpenCode feature. Re-test after each OpenCode minor.
