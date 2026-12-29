# Match files: upload, check, switch off, delete

For Stephen, on his Mac. Match files live in our own Cloudflare database (D1), beside the saved sessions. It is on the free plan we already use. The site build and this repo never hold them. **The switch is off until you turn it on.**

## Before the first time

- The build with this page must be live. Its deploy makes the empty tables.
- Sign in with `pnpm --filter server exec wrangler login`, or make the narrowest key that works: a Cloudflare API token with one permission, **Account, D1, Edit**, for our account only, ending February 4, 2027. Put it in `CLOUDFLARE_API_TOKEN` and the account id in `CLOUDFLARE_ACCOUNT_ID`, in your terminal only. It cannot deploy or change code. It can read and change every database in the account, so also the saved sessions. We found no way in Cloudflare's docs to limit it to one database.

## 1. Upload

1. Make the nine solo files with [SEASON-PAGE.md](SEASON-PAGE.md). The folder name is the version, such as `v1`. Never use a name twice.
2. Put the rounds for live rooms in one file: `{"madeUp":false,"habits":[...],"scenes":[...]}`. Use whole `Habit` and `SceneRecord` objects, with `use` set to `room` and `approvedBy` set to `us` or `coach`. No habit or round may also be in the solo files. `server/rounds/made-up.json` is an example.
3. Try it, then send it. `names.txt` is your private list of player names.

```sh
pnpm data:push --from ~/duck/v1 --rooms ~/duck/rooms.json --names ~/duck/names.txt --dry-run
pnpm data:push --from ~/duck/v1 --rooms ~/duck/rooms.json --names ~/duck/names.txt --send
```

It refuses unknown fields, listed names, series ids, times of day, recorded arrows and spare files. It reads the sizes back before the site uses the new version. If anything fails, the site keeps the version it had. An upload never turns the switch on. Without `--rooms`, live rooms use made-up rounds.

## 2. Turn on and check

```sh
pnpm data:switch match
pnpm data:switch check https://ADDRESS-OF-THE-SITE
pnpm data:switch status
```

The check prints status codes, sizes and whether the shape is right, never what is in a file. Then open a room yourself and look at the team on the coach's page.

## 3. Switch off

```sh
pnpm data:switch made-up
```

- **At the next request:** solo files answer 404, pages load the made-up season, new rooms are made up, saved match sessions are closed, and an open match room shows nothing more. Phones get their rounds only from the room, so they stop too.
- **Within about 30 seconds:** open match rooms where nobody does anything close by themselves.
- **What it cannot reach:** a page that is already open keeps what it shows until it is reloaded. A phone with no connection keeps the player's own arrow for up to a day.
- **If the command fails:** in the Cloudflare dashboard open D1, `i-said-duck`, Console, and run `DELETE FROM settings;`. A missing setting means off.
- It goes off by itself on **February 3, 2027 at 6:00 PM ET**. After that no setting turns it on.
- **Never roll the site back to a build from before this page while match sessions are stored.** That build does not know the switch. Delete everything first.

## 4. Delete everything

```sh
pnpm data:switch delete-everything
```

This turns the switch off and deletes every match file and every session saved from a match room. Made-up sessions stay. Match rooms cannot be opened any more, and empty themselves within a day. Cloudflare can restore our database for 7 days on the free plan, and what a room kept for 30 days. A room keeps its own copy of the rounds for up to a day. Only somebody with our Cloudflare sign-in can use either, and we cannot delete them sooner. So files are fully gone 31 days after this command.

To practise all of this with made-up files, run `cd server && pnpm exec wrangler d1 migrations apply DB --local`, then use `--local` in place of `--send`, and add it to `data:switch`. It uses a database on your computer.
