# Planted faults that fit the code again

Tool: Claude Code, outside Air. The session was started from a terminal. Air is not in use on this computer.

Asked, from Pravin: do point 4 of Stephen's comment on pull request 108 as a small pull request, with a failing test first and then a planted fault.

**What was wrong.** A planted fault looks for one line of our code and changes it. Pull request 108 moved some of those lines. Eight faults then stopped with an error, and one more, M12, still fitted but no longer turned match files on. Nobody saw it, because the faults do not run in `pnpm check`.

**What changed**
- `scripts/plants_fit.test.ts` is part of `pnpm check`. It names every fault whose line is not in the code exactly once. It plants nothing and catches nothing. It failed first, and named W1, W5, M2, M3, M4, M11, P7 and P8.
- Those eight and M12 fit again, in `server/plants/list.ts`. M2 and M18 got lines that are the same before and after pull request 117, so the two can be merged in any order.
- From now on, whoever moves such a line sees the test fail, and changes the fault in the same pull request.

**Checked**
- The test was made to fail twice more: with a line of the room changed, and with a fault that changes nothing. Both were named, then taken out again.
- W1, W5, M2, M3, M4, M11, M12, M18, P7 and P8 were planted on this branch, and all ten were caught. All 196 server tests passed with nothing planted.

**Not checked:** the other faults were not run again, because they did not change. A16, a visitor with an older map, was missed in the review of 108. Its new test is in pull request 117, not here. No person has reviewed the code.

Commits: 15acc8b8, a450a400
