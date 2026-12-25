# Supabase deployment notes

## Image generation lifetime quota

The iOS app deliberately fails closed if it cannot call the quota RPCs. The SQL file
`migrations/202612250001_image_generation_quota.sql` creates the per-account quota,
atomic reservation/commit/release RPCs, and authenticated-only execute grants. It
does not need a service-role key in the app. A reservation is counted before the
provider is called; only a successfully returned image is committed to the lifetime
counter. Provider failures and cancellations release their reservation. Concurrent
reservations are serialized by locking that account's quota row.

Apply migrations from the repository root in PowerShell after checking that the
linked project is the intended JARVIS Supabase project:

```powershell
Set-Location 'D:\Jarvis-Voice-Assistant\iOS'
npx supabase login
npx supabase link --project-ref '<SUPABASE_PROJECT_REF>'
npx supabase migration list --linked
npx supabase db push
npx supabase migration list --linked
```

`db push` applies every local migration not yet recorded on the linked project,
including the image quota and learning migrations in this checkout. Review the
pending migration list before pushing. Do not put a service-role key in `.env.local`,
Vite variables, the iOS app, or GitHub Actions. The app only uses the public anon
key and the authenticated user's Supabase JWT.

After deployment, if the RPC still returns `PGRST202`, refresh the Supabase API
schema cache in the Supabase dashboard (Project Settings / API, reload the schema)
or run this in the SQL editor:

```sql
notify pgrst, 'reload schema';
```

Then sign in again and verify the quota panel. The client never falls back to a
local counter or starts generation when quota verification fails.

## GitHub profile connector

GitHub uses its official OAuth Device Flow with the `read:user` scope. Create a
GitHub OAuth App, enable **Device Flow**, and configure its public client ID as a
Vite build variable named `VITE_GITHUB_CLIENT_ID`. The client ID is public and is
not an access token or secret. The granted access token is stored in the iOS
Keychain under an account-scoped key. JARVIS marks the connection as connected only
after `GET https://api.github.com/user` succeeds. This connector currently reads
the authorized GitHub profile only; repository, issue, and write operations are
not implemented.

For local iOS builds, set the client ID in the local `.env.local` (do not commit
the file). For the existing macOS GitHub Actions workflow, add a repository
Actions variable named `VITE_GITHUB_CLIENT_ID`; no client secret is required for
Device Flow. Rebuild and install the app after setting it. This repository does
not contain a live GitHub credential and does not report a connection as
connected until a user completes the flow on a configured build.
