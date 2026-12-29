# Six things Qodana found in the Python code

Junie did this from the command line with its free model, Junie Lite. It used 76 calls and cost nothing. JetBrains Qodana found the problems first.

## What we asked, word for word

> JetBrains Qodana read the Python code in data-build and reported these problems:
>
> - answers.py:126 Local variable 'defence' might be referenced before assignment
> - answers.py:150 Local variable 'eligible' might be referenced before assignment
> - build_all.py:218 Local variable 'answered' might be referenced before assignment
> - shuffle.py:94 Local variable 'd' might be referenced before assignment
> - made_up.py:139 Parameter 'side' value is not used
> - second/count.py:79 Remove redundant parentheses
>
> For each one: read the code around it and say whether a real run could ever hit it. If yes, write a test that fails first. If no, make the code say so plainly, so that a reader and Qodana both see that the value is always there. Prefer giving the variable a value before the branch, or joining two branches that ask the same question. Never add a comment that only silences the tool. Do not change any number, id, date or file that the code makes.
>
> Prove that nothing changed: run `uv run --offline python made_up_page.py` in data-build and show that `git status --short content web/src/habits/recounts.json` prints nothing after it. Then run in data-build: `uv run --offline ruff check .`, `uv run --offline ruff format --check .`, `uv run --offline pytest -q`, and `uv run --offline python -m second.compare 20`.
>
> In this task leave docs/JETBRAINS-LOG.md alone. The person who reviews your work writes that line.
>
> Rules:
> - Work only in this folder. Read AGENTS.md first. Never touch server, contracts, core, spec, web/src/net or reader.
> - Test first. See the test fail for the right reason, then fix the cause, not the test. Never raise a limit or loosen a check.
> - Keep it small. Reuse the classes and helpers that are there. No new dependency. Plain English a ten-year-old can read. No em dashes, en dashes or curly quotes.
> - Do not commit. Do not start more than one browser worker.
> - Never say that something passed if you did not see it pass. End with: what was wrong, what you changed, which commands you ran and what they printed, and what you did not check.

## What Junie found

No real run could reach any of the four values before they were set. Two branches ask the same question, or a loop always runs. Junie gave each value a start, took out one unused parameter and one pair of brackets. It rebuilt the made-up pages and no file changed. The second counter still agreed on all 2,920 cases of 20 seasons.

## After the agent

Claude Code read every line. In `shuffle.py` Junie changed "not empty" to "not None". That is the same here, because the helper gives back nothing or a full answer. No code was changed after that. A new test asks about a map where nobody used a device. Without the check for nothing, the search stops with an error.

Commits: 4f2ba01b5ffa
