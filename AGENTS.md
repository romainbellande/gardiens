## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues (`romainbellande/gardiens`). See `docs/agents/issue-tracker.md`.

### Triage labels

Default triage label vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Multi-context layout: root `GLOSSARY-MAP.md` pointing to per-context `GLOSSARY.md` files, with system-wide ADRs in `docs/adr/`. See `docs/agents/domain.md`.

### Run the app

Browser checks (visual, responsive, keyboard): follow `docs/agents/run-web.md`.

### Git workflow

Never commit directly on `main`. Always create a dedicated branch (feature, fix, or docs) for the change, commit and push there, and open a pull request.
