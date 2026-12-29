# 20 rooms at once

Junie wrote this from one job. Claude Code read it and changed it.

## Request

Play 20 made-up rooms at the same time on a computer of our own. Check that no arrow from one room ever reaches another, and that nobody sees an arrow early.

## What Junie made

`web/e2e/many-rooms.spec.ts` opens 20 rooms with a coach, five players and a big screen each. That is 140 connections. It reads every message on all of them. All rounds are made up (`madeUp: true`).

## After the agent

- It read messages after our own parser had cleaned them, so an extra field could pass unseen. It now searches the raw text.
- The coach sometimes opened the arrows before the last player had said why. The test now waits for all five.
- We planted one early arrow. The test found it.
- It refuses any address that is not on this computer.
- Five runs of five passed. The slowest reveal took 38 to 63 ms on one Mac.

Commits: adbdac2a0460, 3f4a55791c44

## Not checked

The live site was not tested with 20 rooms.
