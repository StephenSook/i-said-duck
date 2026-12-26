# Rules for every agent and person in this repo

- Read TEAM.PLAN.md first. Pravin's folders: `server/`, `contracts/`, `core/`, `spec/`, `web/src/net/`. The rest is Stephen's.
- No match data here: no raw rows, player names, series ids, exact times or real counts. Made-up content must say `madeUp: true`.
- Never show a rate without its count and dates.
- Never invent a player's arrow. If nobody answered, say so.
- Say "The words left this open", never "Player 3 was wrong". Never "heard", "landed", "proved" or "scouting tool" on a product page.
- No em dashes, en dashes or curly quotes in anything a person reads.
- No AI co-author lines and no "Generated with" lines in commits or pull requests.
- One logical change per commit. Run `pnpm check` before each push.
- Never take an agent's word that tests passed. Run them again.
- No secrets. Names of services only.
- Log every JetBrains task in `docs/JETBRAINS-LOG.md`, and give a one-line reason for code work done outside Air.
