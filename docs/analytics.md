# Santa Survivor analytics

The production desktop game on `https://santa.horse` posts small batches to `/api/events`. Open `/admin/analytics` on the same domain for the private dashboard. The Worker renders totals and percentages on demand. Neither the dashboard nor D1 credentials are in the game archive.

## Try it locally

- `pnpm preview:analytics` serves [a dashboard with sample data](http://127.0.0.1:4243/admin/analytics) using a disposable local D1. Try changing the date range and game type. Stopping the preview discards the sample.
- `pnpm test:analytics` tests milestone detection, D1 queries, malformed inputs, Cloudflare Access verification and the compiled game in Chromium with a local relay.
- `pnpm test:coop` covers game IDs and starting team size across coordinator changes, late joins and practice resets.
- `pnpm run deploy:worker --dry-run` builds both parts without publishing.

## Production configuration

The `santa-survivor` Worker serves the game and dashboard. Its `ANALYTICS` binding in [wrangler.jsonc](../wrangler.jsonc) points to the existing `santa-survivor-analytics` database. For a routine deployment, [check for pending migrations](#deploy-an-update) and leave the Access application and database in place.

### Access settings

1. In **Zero Trust → Access controls → Applications**, select **Create new application → Self-hosted and private → Add public hostname**. Configure [Cloudflare Access for just the dashboard path](https://developers.cloudflare.com/workers/configuration/cloudflare-access/#protect-a-specific-hostname-custom-domain-or-path).

   | Field | Value |
   | --- | --- |
   | Subdomain | Leave blank |
   | Domain | `santa.horse` |
   | Path | `admin/analytics` |
   | Allow policy | Include only the email addresses of dashboard viewers |

   Check that the [application](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) has one destination, `santa.horse/admin/analytics`. A [blank path or wildcard](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/) would cover the entire site. Keep Worker-wide protection off. With no broader Access policy, the game and `/api/events` stay public without overrides.

2. Set two Worker variables on `santa-survivor` through the Cloudflare dashboard. Set `ANALYTICS_TEAM` to just the team name in `https://TEAM.cloudflareaccess.com`. Set `ANALYTICS_AUD` to the application’s audience tag. Wrangler preserves these settings with `keep_vars`. Use server-side variables only. The [Worker](../worker/index.ts) checks the [Access application token](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/) on every report request. A missing configuration, invalid token or alternate hostname produces a 404.

### Deploy an update

Use Wrangler with Workers Scripts and D1 write access. Check for pending migrations and review any changes before applying them. If the database is already current, skip the apply command.

```sh
pnpm exec wrangler d1 migrations list ANALYTICS --remote
pnpm exec wrangler d1 migrations apply ANALYTICS --remote
pnpm run deploy:worker --dry-run
pnpm run deploy:worker
```

In a signed-out browser confirm that the dashboard requires Access and that the game loads normally. Start a game and check for a 204 response to `POST /api/events`. Sign in with an allowed account to check the report. The dashboard returns no raw identifiers and sets `private, no-store`.

For an optional SQL backup, use `pnpm exec wrangler d1 export ANALYTICS --remote --output /path/to/private-backup.sql`. Keep exports private and outside published folders and Git. The [D1 pricing page](https://developers.cloudflare.com/d1/platform/pricing/) describes read, write and storage quotas. There is no scheduled aggregation or automatic expiry. Failed or throttled requests can leave gaps. Gameplay never waits for analytics.

## What the counts mean

- **Unique players** counts browser profiles that entered play. A random ID lives in local storage. Clearing storage, opting back in or changing browsers can create another player. A shared browser can combine several people. A visitor who only watches the mobile trailer, opens a lobby or joins a results screen does not count as a player.
- **Unique games** counts distinct runs. Every started campaign or practice fight gets a new ID from the room coordinator. Joining, reconnecting, changing hosts, moving to the next day and voting for a replay preserve the current game count. A new start after a replay creates another game.
- **Team sizes** shows the starting roster and the highest simultaneous connected roster observed in each game. Disconnected reservations and visitors to the results screen are excluded. A reporting player can observe the size of the whole crew without sending anyone else’s identity.
- **Returning players** entered another game on a later UTC date than their first game. **3+ games in 7 days** counts a player once when a selected start has at least two other distinct games of the selected type within the preceding 168 hours. Earlier games can fall before the filter’s start date.
- **First game and return** compares first-ever games in the selected dates and mode. A return is another game of any type on a later UTC date and less than 168 hours after the first. Both groups have had seven full days to return. Same-day replays alone never place a player in the returning group.
- **Campaign progress** uses the highest night reached by the crew, starting with the end-of-day tally. A late join observes the crew’s current progress. Only 12-day games contribute to the percentages for nights 6–12. An unfinished game with no milestone for over two hours is an estimated departure. A later update can change that status.
- **Play again** counts completed campaigns with at least one player pressing the results button. Canceling a vote leaves the original intent recorded. The first-game comparison uses the individual player’s own vote.
- **Site health** counts page loads and coarse error categories across all modes. One load can contain more than one game. A repeated issue counts once per category per load. The build label comes from the hashed entry script.

## Privacy and limits

Open **Controls** during play to switch **Share game statistics** off. This removes the browser ID from local storage, discards queued events and stops future reports. Existing summaries remain. Global Privacy Control, unavailable local storage, automated browsers, iframes and other origins disable collection.

[Milestones](../src/client/analytics.ts) update one D1 summary per browser and game. [The collector](../worker/collect.ts) stores the country code from Cloudflare, or `XX` if unavailable. The edge limiter uses the connecting IP as a temporary rate-limit key. D1 gets no IPs, invite URLs, room or seat IDs, display names, voice, raw exceptions or action logs. Browser IDs never enter the shared game document. The public endpoint validates and rate-limits requests, but clients can misreport their own activity. Use these statistics for game design.
