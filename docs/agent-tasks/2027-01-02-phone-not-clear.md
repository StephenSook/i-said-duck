# The phones say why a habit is not clear

Tool: Claude Code, outside Air. The session was started from a terminal. Air is not in use in this session.

**Found:** on both phones every habit that was not clear said "Too few rounds to say". Our own made-up example has 4 of 20 later rounds, and 10 are enough. The website already gave the right reason.

**What changed:** the phones use the website's rule and its three sentences. Under 10 later rounds there are too few to say. From 40 of 100 they still do it often. Under that they do it less than before.

**Checked**
- A new test on each phone failed first and passes now. It also reads the website's sentences and numbers, so the two cannot drift apart.
- The old tests expected the wrong sentence for the made-up example. They now expect the right one.
- All the Swift tests and all the Android tests and lint.

**Not checked:** the new sentence on a real phone. It is in no released app yet.

Commits: 24fd5ee3a2b3
