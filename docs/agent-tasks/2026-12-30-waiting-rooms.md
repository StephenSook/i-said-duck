# A delete key for every waiting room

Agent: Codex, outside Air. Date: 2026-12-30.

## The task
A fresh read of our own branch found three ways to lose a delete key or say something false.

1. A phone kept one waiting ticket. A second room took its place, and the first could stay public with no key.
2. On the iPhone, a session deleted right after its save came back after a restart.
3. A retry that could not store the key said "we did not save it". An earlier try may have saved it.

## What changed
- Up to four rooms wait, each with its own ticket. One button tries them in turn. A fifth is not sent.
- A ticket leaves only when its receipt is stored, the server says no, a day ends, or the coach forgets rooms.
- A phone that still holds the old single record reads it.
- Android has "Forget rooms" too, with a question first.

## After the agent
- It could not run the Android tests or build an app. We did both.
- A coach who came back to a room that already waited could not save it again, and the reason on the page was not true. Now the new page takes the old one's place. Both phones have a test for it.

Commits: 7b0264e1c6ab
