------------------------------ MODULE Nearby ------------------------------
(* One round in a room with no server. The coach's device LIES: it may make two different  *)
(* lists, show each phone whichever it likes, keep back signatures, and say anyone dropped. *)
(* It cannot make a phone's signature, and it cannot get an arrow out of a fingerprint.     *)
(* Phones may be slow, drop, or never do anything, because no step here has to happen.      *)
(* Time is one step here: the 30 seconds are over, or not. It is the same moment for all.   *)
(* Not in this model: the six digits, the keys and the words. core/nearby tests those.      *)
EXTENDS Naturals, FiniteSets

CONSTANTS Seats,    \* the five places. An empty seat is one that never does anything
          Fakes,    \* seats that are really the coach's own device, or a player working with it
          Bug       \* "none", or the name of a fault we planted

Lists  == 1..2                \* two lists are enough to tell two phones two different things
Enough == 3                   \* a phone opens by itself when this many seats signed its list
Real   == Seats \ Fakes

VARIABLES
  locked,   \* the phones that sent a fingerprint
  made,     \* how many lists the coach's device has made
  full,     \* full[l]: no place on list l is empty, so nobody seems to be drawing still
  late,     \* the 30 seconds are over
  right,    \* right[l] is every seat whose own fingerprint is on list l. Any other place is empty or made up
  signed,   \* signed[p] is every list phone p signed
  opened,   \* opened[p] is the list phone p sent its arrow out for, or nothing
  tapped,   \* tapped[p] is every list where the player tapped, after the phone named who was missing
  last      \* the last step, only so a failure can be replayed. Not part of the state

round == <<locked, made, full, late, right, signed, opened, tapped>>
vars  == <<locked, made, full, late, right, signed, opened, tapped, last>>

Step(name, seat, list, seats) == [step |-> name, seat |-> seat, list |-> list, full |-> FALSE, right |-> seats]

Init ==
  /\ locked = {} /\ made = 0 /\ late = FALSE
  /\ full = [l \in Lists |-> FALSE]
  /\ right = [l \in Lists |-> {}]
  /\ signed = [p \in Seats |-> {}] /\ opened = [p \in Seats |-> {}] /\ tapped = [p \in Seats |-> {}]
  /\ last = Step("Start", 0, 0, {})

SignedBy(l) == {p \in Seats : l \in signed[p]}

(* A phone locks once, and never after it signed a list. *)
Lock(p) ==
  /\ p \notin locked /\ signed[p] = {}
  /\ locked' = locked \cup {p} /\ last' = Step("Lock", p, 0, {})
  /\ UNCHANGED <<made, full, late, right, signed, opened, tapped>>

(* The 30 seconds pass. *)
Wait ==
  /\ ~late /\ late' = TRUE /\ last' = Step("Wait", 0, 0, {})
  /\ UNCHANGED <<locked, made, full, right, signed, opened, tapped>>

(* The coach's device makes a list whenever it likes. It may leave out or change any place, *)
(* and it may fill every place that is not right with a made-up fingerprint.                *)
MakeList(seats, filled) ==
  /\ made < 2 /\ seats \subseteq locked /\ (seats = Seats => filled)
  /\ made' = made + 1 /\ right' = [right EXCEPT ![made + 1] = seats] /\ full' = [full EXCEPT ![made + 1] = filled]
  /\ last' = [Step("MakeList", 0, made + 1, seats) EXCEPT !.full = filled]
  /\ UNCHANGED <<locked, late, signed, opened, tapped>>

(* A phone signs one list, and only if its own place is right. A fake phone signs anything. *)
(* A list with an empty place is signed only after the 30 seconds. One without is signed at *)
(* once, but only if every seat really locked: each lock comes with its own signature. The  *)
(* fault "made-up-locks" takes that check out, which is how the plan was before.            *)
EveryLockIsReal(l) == Real \subseteq right[l]
Sign(p, l) ==
  /\ l <= made /\ l \notin signed[p]
  /\ \/ p \in Fakes
     \/ /\ signed[p] = {} \/ Bug = "signs-two"
        /\ p \in locked <=> p \in right[l]
        /\ late \/ (full[l] /\ (EveryLockIsReal(l) \/ (p \in locked /\ Bug = "made-up-locks")))
  /\ signed' = [signed EXCEPT ![p] = @ \cup {l}] /\ last' = Step("Sign", p, l, {})
  /\ UNCHANGED <<locked, made, full, late, right, opened, tapped>>

(* A phone sends its arrow by itself, once. The coach's device shows it the signatures it has, real ones only. *)
Open(p, l) ==
  /\ l <= made /\ p \in locked /\ opened[p] = {}
  /\ l \in signed[p] \/ (Bug = "opens-unsigned" /\ p \in right[l])
  /\ Cardinality(SignedBy(l)) >= Enough \/ Bug \in {"opens-unsigned", "believes-dropouts"}
  /\ opened' = [opened EXCEPT ![p] = @ \cup {l}] /\ last' = Step("Open", p, l, {})
  /\ UNCHANGED <<locked, made, full, late, right, signed, tapped>>

(* Too few signed. The phone names who is missing, and the player taps to open. *)
Tap(p, l) ==
  /\ l \in signed[p] /\ p \in locked /\ opened[p] = {} /\ Cardinality(SignedBy(l)) < Enough
  /\ opened' = [opened EXCEPT ![p] = @ \cup {l}] /\ tapped' = [tapped EXCEPT ![p] = @ \cup {l}]
  /\ last' = Step("Tap", p, l, {})
  /\ UNCHANGED <<locked, made, full, late, right, signed>>

Next ==
  \/ Wait
  \/ \E seats \in SUBSET Seats, filled \in BOOLEAN : MakeList(seats, filled)
  \/ \E p \in Seats, l \in Lists : Sign(p, l)
  \/ \E p \in Real : Lock(p)
  \/ \E p \in Real, l \in Lists : Open(p, l) \/ Tap(p, l)

Spec == Init /\ [][Next]_vars

-----------------------------------------------------------------------------
(* THE RULES. A person reads these aloud and agrees with each. *)

(* 1. An arrow leaves a phone only for a list that phone signed, and that at least three *)
(*    seats signed. With fewer, only after the player was told who is missing and tapped. *)
NoOpenBeforeSignedList == \A p \in Real : \A l \in opened[p] :
  l \in signed[p] /\ (Cardinality(SignedBy(l)) >= Enough \/ l \in tapped[p])

(* 2. All phones that open by themselves open for the very same list. *)
OneListForEveryone == \A p, q \in Real : \A l \in opened[p] \ tapped[p], m \in opened[q] \ tapped[q] : l = m

(* 3. Before the 30 seconds are over, no arrow leaves a phone while a player is still drawing. *)
NobodyStillDrawing == (\E p \in Real : opened[p] # {}) /\ ~late => Real \subseteq locked

-----------------------------------------------------------------------------
(* WHAT WE CANNOT PROMISE. The checker must find a way to break this one, and it is in the plan's list. *)

(* If players tap, two phones may still open for two lists. *)
SameListEvenAfterTaps == \A p, q \in Real : \A l \in opened[p], m \in opened[q] : l = m
=============================================================================
