# Repository guidance

- Santa Survivor is a desktop game. You can skip gameplay testing in small portrait windows.
- Keep large evidence videos and unnecessary images out of Git to avoid GitHub file size and repository limits. Save local captures in `.work/` and review staged media before committing.
- When opening or sharing a local test server link with the user, assume they may be forwarding only the web port. Leave `VITE_SYNC_URL` unset at build time so the game uses the public Automerge relay at `wss://subduction.sync.inkandswitch.com`. A browser on another machine cannot reach the developer’s relay through `localhost`.
