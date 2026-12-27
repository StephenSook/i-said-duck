# A robot for the live site

Tool: Claude Code, outside Air. Reason: Air is not installed on this computer yet.

**Asked:** open the live site after every deploy and once an hour, check `/api/health`, finish the solo path, and email both of us when that fails. A second alarm fires if the robot stops. No cost and no new account.

**Changed**
- `pnpm walk:live --solo` is the walk we had, with only the health check and the solo path. It makes no room and saves no session.
- `.github/workflows/live-robot.yml` runs it. The address is the repository secret LIVE_URL, and the log shows stars in its place.
- `.github/workflows/live-robot-watch.yml` is the second alarm. It fires when no robot run has finished with a working alarm in three hours.
- An alarm is an issue that names both of us, so GitHub sends the email. It repeats after six hours and closes itself.
- A real deploy starts the robot.

**Found:** main was ahead of the live site, and the walk from main failed on a site that was fine. The robot now takes the walk from the commit that is live. A build older than the walk gets one extra press.

**Checked**
- On this computer: the solo path on the live site, on a local build whose own walk was used, and on a build Git does not know.
- On GitHub, with a wrong address in the secret: the robot failed twice in a row and the first alarm opened. With a wrong robot name: the second alarm opened. Then both were put right.
- The leak scan stopped the first push, because a test named an exact made-up time. The test counts hours now.
- The test for the second workflow let the planted name through. It takes the whole name now.

**Not checked:** the hourly start and the start after a deploy. GitHub allows both only once this is on main. The second alarm runs on GitHub too, so it is silent if GitHub's own timer stops. No person has reviewed it.

Commits: ac87e4635254 d04257678c19 976a521688dd cbe399c10d0e 06c7f91c235b 255a89d78643 
