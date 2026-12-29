# Match files: upload, check, switch off, delete

For Stephen, on his Mac. Match files live in our own Cloudflare database (D1), beside the saved sessions. It is on the free plan we already use. The site build and this repo never hold them. **The switch is off until you turn it on.**

## Before the first time

- The build with this page must be live. Its deploy makes the empty tables, in two steps: `0003_match_files.sql` and `0004_match_versions.sql`. Without the second one, match files stay off.
- Sign in with `pnpm --filter server exec wrangler login`, or make the narrowest key that works: a Cloudflare API token with one permission, **Account, D1, Edit**, for our account only, ending February 4, 2027. Put it in `CLOUDFLARE_API_TOKEN` and the account id in `CLOUDFLARE_ACCOUNT_ID`, in your terminal only. It cannot deploy or change code. It can read and change every database in the account, so also the saved sessions. We found no way in Cloudflare's docs to limit it to one database.

## 1. Upload

1. Make the nine solo files with [SEASON-PAGE.md](SEASON-PAGE.md). The folder name is the version, such as `v1`. A name can be used only once, also after a delete.
2. Put the rounds for live rooms in one file: `{"madeUp":false,"habits":[...],"scenes":[...]}`. Use whole `Habit` and `SceneRecord` objects, with `use` set to `room` and `approvedBy` set to `us` or `coach`. No habit or round may also be in the solo files. `server/rounds/made-up.json` is an example.
3. Try it, then send it. `names.txt` is your private list of player names.

```sh
pnpm data:push --from ~/duck/v1 --rooms ~/duck/rooms.json --names ~/duck/names.txt --dry-run
pnpm data:push --from ~/duck/v1 --rooms ~/duck/rooms.json --names ~/duck/names.txt --send
```

It refuses unknown fields, listed names, series ids, times of day, recorded arrows and spare files. Every point must be on its own map, and every map must be in the season. It reads the sizes back before the site uses the new version. If anything fails, the site keeps the version it had. An upload never turns the switch on. Without `--rooms`, live rooms use made-up rounds.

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
- **If the switch does not answer**, new rooms are made up and match files are refused. An open match room pauses: it sends nothing, and every screen says that it is trying again. It goes on when the switch answers. After 2 minutes without an answer it closes. Uploads and this command can cause such a pause, so do not run them in the middle of a live round.
- **Which phones:** the apps need version 0.1.1 or newer. Version 0.1.0 looks for the season inside our page, where it no longer is, so it cannot load the map of a match round. Made-up rounds work in both.
- **What it cannot reach:** a page that is already open keeps what it shows until it is reloaded. A phone with no connection keeps the player's own arrow for up to a day.
- **If the command fails:** in the Cloudflare dashboard open D1, `i-said-duck`, Console, and run `DELETE FROM settings;`. A missing setting means off.
- It goes off by itself on **February 3, 2027 at 6:00 PM ET**. After that no setting turns it on.

**Rolling back.** The oldest safe build is the first one that contains commit `6d9480ec837d`. Builds from `7c29402c` (the merge of pull request 81) until that one know the switch, but there a deleted room can open again, and one database problem ends a live room. Builds older than that do not know the switch at all: they would open saved match sessions and match rooms to anybody with the link. `/api/health` gives the build of the live site. Check a build before you go back to it:

```sh
git merge-base --is-ancestor 6d9480ec837d BUILD && echo safe || echo NOT SAFE
```

If you must go back further, run `delete-everything` first, wait one day for the rooms to empty, and keep the switch off.

## 4. Delete everything

```sh
pnpm data:switch delete-everything
```

This turns the switch off and deletes every match file and every session saved from a match room. Made-up sessions stay. It also wins over an upload or a save that is running at that moment: neither can bring anything back. Old match rooms never open again, also when the switch is turned on later, and empty themselves within a day. Cloudflare can restore our database for 7 days on the free plan, and what a room kept for 30 days. A room keeps its own copy of the rounds for up to a day. Only somebody with our Cloudflare sign-in can use either, and we cannot delete them sooner. So files are fully gone 31 days after this command.

To practise all of this with made-up files, run `cd server && pnpm exec wrangler d1 migrations apply DB --local`, then use `--local` in place of `--send`, and add it to `data:switch`. It uses a database on your computer.
