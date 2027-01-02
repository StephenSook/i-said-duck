# Match files: upload, check, switch off, delete

For Stephen, on his Mac. Match files live in our own Cloudflare database (D1), beside the saved sessions. It is on the free plan we already use. The site build and this repo never hold them. **The switch is off until you turn it on. `judges` shows match files only to people with the private judge link. `everyone` shows them to all visitors.**

## Before the first time

- The build with this page must be live. Its deploy makes the empty tables with `0003_match_files.sql` and `0004_match_versions.sql`. Without the second one, match files stay off. `0006_session_key.sql` lets a new judge link shut old saved sessions.
- Sign in with `pnpm --filter server exec wrangler login`, or make the narrowest key that works: a Cloudflare API token with one permission, **Account, D1, Edit**, for our account only, ending February 4, 2027. Put it in `CLOUDFLARE_API_TOKEN` and the account id in `CLOUDFLARE_ACCOUNT_ID`, in your terminal only. It cannot deploy or change code. It can read and change every database in the account, so also the saved sessions. We found no way in Cloudflare's docs to limit it to one database.

## 1. Upload

1. Make the nine solo files with [SEASON-PAGE.md](SEASON-PAGE.md). With replays on there is a tenth, `season/clips.json`. The folder name is the version, such as `v1`. A name can be used only once, also after a delete.
2. Put the rounds for live rooms in one file: `{"madeUp":false,"habits":[...],"scenes":[...]}`. Use whole `Habit` and `SceneRecord` objects, with `use` set to `room` and `approvedBy` set to `us` or `coach`. No habit or round may also be in the solo files. `server/rounds/made-up.json` is an example.
3. Try it, then send it. `names.txt` is your private list of player names.

```sh
pnpm data:push --from ~/duck/v1 --rooms ~/duck/rooms.json --names ~/duck/names.txt --dry-run
pnpm data:push --from ~/duck/v1 --rooms ~/duck/rooms.json --names ~/duck/names.txt --send
```

It refuses unknown fields, listed names, series ids, times of day, recorded arrows and spare files. Every point must be on its own map, and every map must be in the season. It reads the sizes back before the site uses the new version. If anything fails, the site keeps the version it had. An upload never turns the switch on. Without `--rooms`, live rooms use made-up rounds.

## 2. Turn on for judges, and check

```sh
pnpm data:switch judge-link https://ADDRESS-OF-THE-SITE
pnpm data:switch judges
pnpm data:switch check judges https://ADDRESS-OF-THE-SITE
pnpm data:switch status
```

The first command puts the judge link on your clipboard. It never prints it. Paste it in the private testing notes for judges, and nowhere else: not in this repo, an issue, a message or a film. Its code stays in the Keychain of this Mac, and the database holds only a fingerprint of it. Run the command again to copy the same link. With `--new` it makes another one. Every older link stops working at the next request, and so does every match room and saved match session that was made with it. If a step fails, the command says which one and how to run it again. Without `--new` it never changes a link: when the site and this Mac do not hold the same one, it stops.

When the switch goes to `everyone`, set the repository variable `MATCHES` to `everyone` too. Then the robot fails if the site falls back to made-up rounds. Remove it before you switch back.

The check fails when the site is in any other state than the one you name (`judges`, `everyone` or `made-up`). For `judges` it first proves that nobody without the link gets in: every file answers 404 and a new room is made up. Then it opens the files with the link, and reads the maps of a new room the way a phone does. It prints status codes, sizes and whether the shape is right, never what is in a file. It opens two empty rooms, which are gone after a day.

**Where the code goes.** The link is `/judges#` and the code. A browser never sends what is behind the `#`. The first line of the page takes it out of the address, before anything else loads. Then the page sends it in the body of one request, so it is never in an address that a server writes down. After that the code sits in the cookie, which goes to our own site with each request. Do not log cookies. The browser's own history can still hold the link. In a browser without scripts the code stays in the address, and the site does not work there. If that is a problem, make a new one.

**Who sees what.** The link sets one cookie that scripts cannot read. It ends with judging. "Go back to made-up rounds" on the page for judges takes it away.

| Who | Sees |
| --- | --- |
| Anybody without the link | Made-up rounds, and the same answers as when the switch is off |
| Somebody with the link | Match files on every page. Match rounds in the rooms they open, if the upload had `--rooms`. "Finished round" and "Try to peek" stay made up |
| A phone or screen they let into such a room | That room's rounds and the maps. No habits, no other rounds |
| Somebody they give a saved session to | That session and the maps |

A room and a saved session keep the maps of the upload they were played on, also after a newer upload. Under `judges` they stay open only while the judge link they were made with is the one in use. `everyone` opens them all. When you go back to `judges`, one that was made without the judge link in use closes.

A page that was already open holds its match files. It asks the site again when somebody comes back to it, and every five minutes. When the site says twice that there are none, the page loads again with made-up rounds. A page that the Back button brings back from memory loads again at once. Without a connection it cannot ask, so it keeps them until judging ends.

**If the link leaks**, run `pnpm data:switch judge-link SITE --new` on the Mac that holds it. Without that Mac, do this from any computer:

1. In the Cloudflare dashboard open D1, `i-said-duck`, Console, and run `DELETE FROM settings WHERE name IN ('DATA_MODE', 'JUDGE_LINK');`. A missing switch means off. Open `/solo/now` on the site: it must say `{"address":null}`.
2. To let judges in again, make a new code in your own terminal. It prints the code and then its fingerprint: `node -e "const c=require('crypto'),k=c.randomBytes(16).toString('base64url');console.log(k,c.createHash('sha256').update(k).digest('hex'))"`
3. In the same Console run `INSERT OR REPLACE INTO settings (name, value) VALUES ('JUDGE_LINK', 'THE-FINGERPRINT');`. Only the fingerprint goes there. The new link is the address of the site, `/judges#` and the code. Then turn the switch on again: `INSERT OR REPLACE INTO settings (name, value) VALUES ('DATA_MODE', 'judges');`.
4. Always use `--new` for the next `judge-link` command on the Mac. Without it the command stops, also after step 1 alone, because the Mac still holds the old code.

`pnpm data:switch everyone` takes the lock away. Cloud9 staff wrote on December 31, 2026 that our match part does not need a password, and Stephen said yes on January 1, 2027.

With `everyone` and an upload with `--rooms`, anyone can open a live room with real rounds. Before a seat joins, the web coach can choose "Use made-up rounds" and switch back with "Use real rounds". Each switch opens a new room with new seat codes.

The robot opens `/coach?made-up`, plays a live round and checks the saved session. It stops before anyone joins if the list is empty or contains an unknown habit. Older pages ignore `?made-up` and work while the upload has no room rounds. `pnpm rooms:crowd` still refuses to start with `everyone`.

## 3. Switch off

```sh
pnpm data:switch made-up
```

- **At the next request:** the judge link opens nothing, solo files answer 404, pages load the made-up season, new rooms are made up, saved match sessions are closed, and an open match room shows nothing more. Phones get their rounds only from the room, so they stop too.
- **Within about 30 seconds:** open match rooms where nobody does anything close by themselves.
- **If the switch does not answer**, new rooms are made up and match files are refused. An open match room pauses: it sends nothing, and every screen says that it is trying again. It goes on when the switch answers. After 2 minutes without an answer it closes. Uploads and this command can cause such a pause, so do not run them in the middle of a live round.
- **Which phones:** the apps need version 0.1.2 or newer to join a match room. Both apps are newer since December 31, 2026. Older ones do not say which room they are in, so they cannot load its map. Made-up rounds work in all of them.
- **What it cannot reach:** before the end, the switch cannot reach an open page or a phone that has no connection. At the end each device clears its match rounds by its own clock, or as soon as it wakes up.
- **If the command fails:** in the Cloudflare dashboard open D1, `i-said-duck`, Console, and run `DELETE FROM settings;`. A missing setting means off.
- It goes off by itself on **February 3, 2027 at 6:00 PM ET**. After that no setting turns it on.

**Rolling back. After the deploy that adds the daily room limit, the site cannot go back to a build from before it.** Cloudflare does not roll back past a new kind of Durable Object, and that build adds one, `Counter`. The new oldest safe build is the first one that contains commit `f1dc4de927ed`. If that first deploy fails its live check, `pnpm deploy` cannot go back by itself, so fix the fault and deploy again.

`/api/health` gives the build of the live site. Check a build before you go back to it:

```sh
git merge-base --is-ancestor f1dc4de927ed BUILD && echo safe || echo NOT SAFE
```

**Before that deploy** the older rules hold. Builds from before the judge link do not know the word `judges`, so for them the switch is off and the link opens nothing. That is safe, but judges then see made-up rounds. Builds that know `judges` but not `0006_session_key.sql` open old match rooms and sessions again after a new link. Before you go back to one, run `made-up`. With `everyone`, the oldest safe build is the first one that contains commit `6d9480ec837d`. Builds from `7c29402c` (the merge of pull request 81) until that one know the switch, but there a deleted room can open again, and one database problem ends a live room. Builds older than that do not know the switch at all: they would open saved match sessions and match rooms to anybody with the link.

```sh
git merge-base --is-ancestor 6d9480ec837d BUILD && echo safe || echo NOT SAFE
```

If you must go back further than that, run `delete-everything` first, wait one day for the rooms to empty, and keep the switch off.

## 4. Delete everything

```sh
pnpm data:switch delete-everything
```

This turns the switch off and deletes every match file and every session saved from a match room. Made-up sessions stay. It also wins over an upload or a save that is running at that moment: neither can bring anything back. Old match rooms never open again, also when the switch is turned on later, and empty themselves within a day. Cloudflare can restore our database for 7 days on the free plan, and what a room kept for 30 days. A room keeps its own copy of the rounds for up to a day. Only somebody with our Cloudflare sign-in can use either, and we cannot delete them sooner. So files are fully gone 31 days after this command.

To practise all of this with made-up files, run `cd server && pnpm exec wrangler d1 migrations apply DB --local`, then use `--local` in place of `--send`, and add it to `data:switch`. It uses a database on your computer.
