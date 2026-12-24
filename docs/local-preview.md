# Local preview with Docker

For checking the screens when `workerd` cannot run on the host. Uses a throwaway database with the
mock user from `seeds/seed.sql`. Run from the repository root in PowerShell:

```powershell
docker compose -f compose.test.yaml run --rm -p 127.0.0.1:8787:8787 test sh -c 'npm ci && npx wrangler d1 migrations apply petgotchi-db --local --persist-to /tmp/state && npx wrangler d1 execute petgotchi-db --local --persist-to /tmp/state --file=seeds/seed.sql && npx wrangler dev --ip 0.0.0.0 --persist-to /tmp/state --var ENABLE_DEBUG_LOGIN:true --var SESSION_SIGNING_KEY:local-preview-key-not-a-secret-000000'
```

Open <http://localhost:8787/debug/login> and stop with `Ctrl+C`. In Git Bash, prefix the command with
`MSYS_NO_PATHCONV=1`. Never set `ENABLE_DEBUG_LOGIN` on a deployed Worker.

## Screen checklist
Keep the browser console open; no page should report a Content-Security-Policy violation.

- [ ] Dashboard: the condition and XP bars are filled
- [ ] Reset and delete buttons open a dialog; cancel and a click outside close it
- [ ] Delete dialog: the confirm button stays disabled until the username is typed
- [ ] Share: changing format, theme or language updates the snippet and preview
- [ ] Copy button shows the copied message
- [ ] Activity times appear in your local time zone
- [ ] Collapsing the tips stays collapsed after a reload
- [ ] A toast (open `/dashboard?notice=pet_created`) closes by its button and by itself
- [ ] "Turn on private tracking" reaches GitHub (needs real OAuth secrets; after deploying)
- [ ] Home, guide, onboarding and `/debug` look as before, apart from the system font
