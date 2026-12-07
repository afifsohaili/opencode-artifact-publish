---
name: artifact-publish
description: Publish an HTML report folder to OpenCode artifacts and return a MagicDNS link for Session Media.
---

# Artifact publish

Use this when the user asks to publish, share, or hand off an HTML report, verification evidence, or visual explainer. The source is a normal folder: `index.html` plus relative assets.

## Folder contract

```text
evidence/checkout/
  index.html
  screens/01-cart.png
  raw/submit-response.json
```

- The entry is `index.html` unless the user names another HTML file.
- Image and download paths stay relative: `screens/01-cart.png`.
- The folder stays untouched. The plugin copies it into the artifact.

## Publish

1. Find the MagicDNS host:

```sh
tailscale status --json | jq -r '.Self.DNSName // empty' | sed 's/\.$//'
```

2. Read the OpenCode port. The live record is under the state directory; the user config is the fallback:

```sh
python3 - <<'PY'
import json, os
for path in (
    os.path.expanduser("~/.local/state/opencode/service.json"),
    os.path.expanduser("~/.config/opencode/service.json"),
):
    try:
        print(json.load(open(path))["port"])
        break
    except (FileNotFoundError, KeyError, ValueError):
        pass
PY
```

3. Call:

```ts
artifact_publish({
  path: "evidence/checkout",
  title: "Checkout verification",
  baseUrl: "http://<magicdns>:<port>",
})
```

4. End the final reply with the returned link on its own line:

```text
Published: http://mac.tailnet.ts.net:15001/api/experimental/artifacts/art_…/view/
```

Plain text. Not a Markdown link, not a code block. This is what the mobile app's Session Media → Links tab indexes under “Shared by the agent.”

## Rules

- Republishing the same folder updates the same URL. Include the URL every time.
- If the tool returns `action: "unchanged"`, still include the URL.
- Do not call `artifact_create`, `artifact_update`, or `artifact_delete` directly. `artifact_publish` owns the upsert.
- If Tailscale is not running, use `http://127.0.0.1:<port>` and say the link is local only.
- If the tool refuses a secret file, remove it or ask the user. Use `force: true` only for intentional examples.
- If the link asks for a password, it is the OpenCode server password from the same `service.json`.
- Do not publish a folder outside the workspace unless the user explicitly asks and the plugin allows it.
