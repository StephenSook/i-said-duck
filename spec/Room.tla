------------------------------- MODULE Room -------------------------------
(* The server room, small enough to check over every order of events.        *)
(* Five seats, two wordings. Messages can be late, repeated, or never come. *)
(* Nothing here depends on a player answering.                              *)
EXTENDS Naturals, FiniteSets

CONSTANTS Seats,    \* the five players
          Bug       \* "none", or the name of a fault we planted

Rounds  == 1..2                              \* a new wording is a new round
Tries   == 1..2                              \* a player may send a second, different arrow
Screens == Seats \cup {"coach", "screen"}
Nothing == [try |-> 0, drawnFor |-> 0]       \* this seat has not answered

VARIABLES
  phase,    \* "writing", "drawing", "revealed" or "finished"
  round,    \* which wording is on screen
  waited,   \* 30 seconds have passed since the seal
  saved,    \* saved[r][s] is the one answer the room keeps
  count,    \* count[r][s] is how many times the room took an answer
  seen,     \* seen[p] is every <<round, seat>> whose arrow reached screen p
  last      \* the last step, only so a failure can be replayed. Not part of the state

room == <<phase, round, waited, saved, count, seen>>
vars == <<phase, round, waited, saved, count, seen, last>>

Step(name, seat, try, drawnFor) == [step |-> name, seat |-> seat, try |-> try, drawnFor |-> drawnFor]
Plain(name) == Step(name, 0, 0, 0)

Init ==
  /\ phase = "writing" /\ round = 1 /\ waited = FALSE
  /\ saved = [r \in Rounds |-> [s \in Seats |-> Nothing]]
  /\ count = [r \in Rounds |-> [s \in Seats |-> 0]]
  /\ seen = [p \in Screens |-> {}]
  /\ last = Plain("Start")

Answered(r, table) == {s \in Seats : table[r][s] # Nothing}

(* What the room sends to screen p. This is viewFor. *)
Shows(p, r, table, ph) ==
  IF ph = "revealed" \/ Bug = "early-send"
  THEN {<<r, s>> : s \in Answered(r, table)}
  ELSE {<<r, s>> : s \in Answered(r, table) \cap {p}}

Send(table, ph) == seen' = [p \in Screens |-> seen[p] \cup Shows(p, round, table, ph)]

(* Coach steps. *)
Seal ==
  /\ phase = "writing"
  /\ phase' = "drawing" /\ waited' = FALSE /\ last' = Plain("Seal")
  /\ UNCHANGED <<round, saved, count, seen>>

Reveal ==
  /\ phase = "drawing"
  /\ Answered(round, saved) = Seats \/ (waited /\ Bug # "no-timeout")
  /\ phase' = "revealed" /\ last' = Plain("Reveal")
  /\ Send(saved, "revealed")
  /\ UNCHANGED <<round, waited, saved, count>>

NextRound ==
  /\ phase = "revealed" /\ round = 1
  /\ round' = 2 /\ phase' = "writing" /\ waited' = FALSE /\ last' = Plain("NextRound")
  /\ UNCHANGED <<saved, count, seen>>

Finish ==
  /\ phase = "revealed"
  /\ phase' = "finished" /\ last' = Plain("Finish")
  /\ UNCHANGED <<round, waited, saved, count, seen>>

(* The clock. *)
Wait ==
  /\ phase = "drawing" /\ ~waited
  /\ waited' = TRUE /\ last' = Plain("Wait")
  /\ UNCHANGED <<phase, round, saved, count, seen>>

(* Arrow number t, drawn by seat s for wording r, reaches the room. Phones drop, repeat  *)
(* and delay, so any arrow for any words shown so far may arrive now, and may come twice. *)
(* If the room refuses it, nothing changes, so a refusal is not a step.                   *)
Arrive(s, t, r) ==
  /\ phase = "drawing"
  /\ r <= round
  /\ r = round \/ Bug = "late-answer"
  /\ saved[round][s] = Nothing \/ Bug = "second-answer"
  /\ LET table == [saved EXCEPT ![round][s] = [try |-> t, drawnFor |-> r]]
     IN /\ saved' = table
        /\ Send(table, "drawing")
  /\ count' = [count EXCEPT ![round][s] = IF @ < 2 THEN @ + 1 ELSE @]
  /\ last' = Step("Arrive", s, t, r)
  /\ UNCHANGED <<phase, round, waited>>

Coach   == Seal \/ Reveal \/ NextRound \/ Finish
Players == \E s \in Seats, t \in Tries, r \in Rounds : Arrive(s, t, r)
Next    == Coach \/ Wait \/ Players

(* The coach and the clock keep going. Players promise nothing. *)
Spec == Init /\ [][Next]_vars /\ WF_vars(Seal) /\ WF_vars(Reveal) /\ WF_vars(NextRound) /\ WF_vars(Finish) /\ WF_vars(Wait)

-----------------------------------------------------------------------------
(* THE FOUR RULES. A person reads these aloud and agrees with each. *)

(* 1. If a screen has another player's arrow for some words, those words were revealed. *)
WasRevealed(r) == r < round \/ phase \in {"revealed", "finished"}
NoEarlyLeak == \A p \in Screens : \A x \in seen[p] : x[2] = p \/ WasRevealed(x[1])

(* 2. An answer kept for some words was drawn for those same words. *)
AnswerKeepsItsWording == \A r \in Rounds, s \in Seats : saved[r][s] # Nothing => saved[r][s].drawnFor = r

(* 3. The room takes at most one answer from a seat for the same words. *)
OneAnswerPerSeat == \A r \in Rounds, s \in Seats : count[r][s] <= 1

(* 4. Whatever the players do, the coach can get to the end. *)
RoomCanFinish == <>(phase = "finished")

(* Rule 4 again, in a form that can be checked with all five seats: until the end, *)
(* the coach or the clock always has a next step that needs no player.             *)
NeverStuck == phase = "finished" \/ ENABLED (Coach \/ Wait)
=============================================================================
