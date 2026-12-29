-- The same counts a second time, in plain SQL straight from the tables, in game units.
-- It shares no code with habits.py. check_counts.py runs both and stops if one number differs.
-- Needs: tables series, maps, rounds, player_round, ability_casts, device(ability, agent)
-- It takes the variables side ('defender' or 'attacker'), radius (game units) and earlier_cut (0 or 1).
-- Without them it counts defence within 3 metres. To run it by hand: uv run python season_db.py, then open this file in
-- WebStorm or DataGrip and run it on the made-up season.

-- Recheck the same input exclusions counted by load.py. Later queries only group those rows for each case.
CREATE OR REPLACE TEMP TABLE good_round AS
SELECT r.series_id, r.session, r.game_id, r.round_number, m.map, s.started_at AS match_start,
       if(getvariable('side') = 'attacker', r.attacker_id, r.defender_id) AS team_id,
       epoch_us(r.ended_at) - epoch_us(r.live_at) AS live_us
FROM rounds r
JOIN series s ON s.series_id = r.series_id AND s.session = r.session
JOIN maps m ON m.series_id = r.series_id AND m.session = r.session AND m.game_id = r.game_id
WHERE s.valid AND r.side_schedule_ok AND r.attacker_id <> r.defender_id
  AND ((r.attacker_id = m.team1_id AND r.defender_id = m.team2_id)
    OR (r.attacker_id = m.team2_id AND r.defender_id = m.team1_id));

-- Every round a team played on this side with the device's agent in the line-up, used or not.
CREATE OR REPLACE TEMP TABLE fielded AS
SELECT DISTINCT g.*, d.ability
FROM good_round g
JOIN player_round p USING (series_id, session, game_id, round_number, team_id)
JOIN device d ON d.agent = p.agent;

CREATE OR REPLACE TEMP TABLE used AS
SELECT f.series_id, f.session, f.game_id, f.round_number, f.team_id, f.map, f.ability, f.match_start,
       f.live_us, c.x, c.y, c.round_seconds, c.occurred_at, c.event_id
FROM ability_casts c
JOIN fielded f USING (series_id, session, game_id, round_number, team_id, ability)
WHERE c.quality = 'ok' AND c.x IS NOT NULL AND c.y IS NOT NULL;

-- Newest third of a team's matches is "later", rounded down, at least one.
CREATE OR REPLACE TEMP TABLE part AS
WITH matches AS (
    SELECT DISTINCT team_id, map, ability, series_id, session, match_start FROM fielded
), numbered AS (
    SELECT *,
        row_number() OVER (PARTITION BY team_id, map, ability ORDER BY match_start DESC, series_id DESC, session DESC) AS from_end,
        count(*) OVER (PARTITION BY team_id, map, ability) AS n
    FROM matches
)
SELECT *, from_end <= greatest(1, n // 3) + coalesce(getvariable('earlier_cut'), 0) AS is_later
FROM numbered WHERE n >= 3;

CREATE OR REPLACE TEMP TABLE cut AS
SELECT team_id, map, ability, min(match_start) AS cut_at FROM part WHERE is_later GROUP BY ALL;

-- The busiest early spot: the use with the most different early rounds near it. Ties take the earliest.
CREATE OR REPLACE TEMP TABLE early_use AS
SELECT u.* FROM used u JOIN part p USING (team_id, map, ability, series_id, session) WHERE NOT p.is_later;

CREATE OR REPLACE TEMP TABLE spot AS
SELECT team_id, map, ability, a.x AS cx, a.y AS cy
FROM early_use a JOIN early_use b USING (team_id, map, ability)
WHERE (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= coalesce(getvariable('radius'), 300) ** 2 + 0.01
GROUP BY team_id, map, ability, a.event_id, a.occurred_at, a.x, a.y
QUALIFY row_number() OVER (
    PARTITION BY team_id, map, ability
    ORDER BY count(DISTINCT (b.series_id, b.session, b.game_id, b.round_number)) DESC, a.occurred_at, a.event_id
) = 1;

-- One line for each round that counts for a case: whose it is, which part, and the first hit in it.
CREATE OR REPLACE TEMP TABLE line AS
WITH counted AS (
    SELECT f.*, f.team_id AS case_team, if(p.is_later, 'later', 'early') AS part
    FROM fielded f JOIN part p USING (team_id, map, ability, series_id, session)
    UNION ALL
    SELECT f.*, c.team_id AS case_team, 'others' AS part
    FROM fielded f JOIN cut c ON c.map = f.map AND c.ability = f.ability AND c.team_id <> f.team_id
    WHERE f.match_start < c.cut_at
)
SELECT k.case_team, k.map, k.ability, k.part, k.team_id, k.series_id, k.session, k.live_us,
       min(u.round_seconds) FILTER (
           (u.x - s.cx) ** 2 + (u.y - s.cy) ** 2 <= coalesce(getvariable('radius'), 300) ** 2 + 0.01
       ) AS hit_second
FROM counted k
JOIN spot s ON s.team_id = k.case_team AND s.map = k.map AND s.ability = k.ability
LEFT JOIN used u ON u.series_id = k.series_id AND u.session = k.session AND u.game_id = k.game_id
    AND u.round_number = k.round_number AND u.team_id = k.team_id AND u.ability = k.ability
GROUP BY k.case_team, k.map, k.ability, k.part, k.team_id, k.series_id, k.session, k.game_id,
         k.round_number, k.live_us;

-- Enough rounds to test is decided before the late rule.
CREATE OR REPLACE TEMP TABLE testable AS
SELECT case_team, map, ability, median(hit_second) FILTER (part = 'early') AS usual_second
FROM line GROUP BY ALL
HAVING count(*) FILTER (part = 'early') >= 30 AND count(*) FILTER (part = 'later') >= 10
   AND count(DISTINCT (series_id, session)) FILTER (part = 'early') >= 2;

-- A habit set after second 40 only counts rounds still being played then.
CREATE OR REPLACE TEMP TABLE result AS
WITH kept AS (
    SELECT l.* FROM line l JOIN testable t USING (case_team, map, ability)
    WHERE t.usual_second <= 40 OR l.live_us / 1e6 >= t.usual_second
), totals AS (
    SELECT case_team AS team_id, map, ability,
        count(*) FILTER (part = 'early') AS early_rounds,
        count(hit_second) FILTER (part = 'early') AS early_hits,
        count(DISTINCT (series_id, session)) FILTER (part = 'early') AS early_matches,
        count(*) FILTER (part = 'later') AS later_rounds,
        count(hit_second) FILTER (part = 'later') AS later_hits,
        count(*) FILTER (part = 'others') AS other_rounds,
        count(hit_second) FILTER (part = 'others') AS other_hits
    FROM kept GROUP BY ALL
), judged AS (
    SELECT *,
        early_rounds >= 30 AND early_matches >= 2 AND later_rounds >= 10
            AND early_hits * 10 >= early_rounds * 4
            AND early_hits * other_rounds >= 2 * other_hits * early_rounds AS is_habit,
        later_hits * 10 >= later_rounds * 4
            AND later_hits * other_rounds >= 2 * other_hits * later_rounds AS still
    FROM totals
)
SELECT * EXCLUDE (still),
    CASE WHEN still THEN 'alive' WHEN later_hits * 10 <= later_rounds THEN 'dead' ELSE 'unclear' END AS state
FROM judged;

-- For a person: the habits first.
SELECT team_id, map, ability, is_habit, state, early_hits, early_rounds, later_hits, later_rounds, other_hits, other_rounds
FROM result ORDER BY is_habit DESC, early_hits / early_rounds DESC, team_id, map, ability;
