# Three checks that failed on Windows

Tool: Claude Code, outside Air. Started from a terminal, because Air is not installed on this computer yet.

Asked: find why the art, scenes and facts checks fail on Windows and pass on Linux, and make the smallest fix, without changing what they check. Run fewer jobs at once if tests still pass the 5 second limit.

Found: the art check compared Windows paths, written with backslashes, against its own list. The scenes check got Windows line ends from Python. The facts check itself passed, and its test failed, because it joined paths with backslashes.

Failed on the way: four workers alone passed, but the first full `pnpm check` after that had 15 tests over their time limit, because everything ran at once. The unit tests now run after the other checks, on every computer.

The time limit changed: each unit test gets 15 seconds on Windows, where it had 5. Mac, Linux and GitHub keep 5. The first version of this record said that no time limit was changed, and that is no longer true. The reason: with four workers the slowest curve tests take 4 to 6 seconds on this laptop, so they went over the limit whenever anything else ran, and three pushes or test runs failed that way. One of those was first reported as run alone, but another project's tests were running. No test was cut or changed. Pravin chose the new limit.

Checked: a planted file nobody prints, a changed scene and a false number in the README were each caught on Windows, then removed. `pnpm check` passed on this computer in 155 seconds.

A person changed or refused: Pravin chose 15 seconds on Windows over two workers. No person has reviewed the code yet.

Commits: f6bb9c4, 9ead51b, 06113f6, df0c58e
