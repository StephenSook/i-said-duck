------------------------------ MODULE MCRoom ------------------------------
(* Settings for the checker. The rules are in Room.tla. *)
EXTENDS Room, TLC
CONSTANTS s1, s2, s3, s4, s5
Five     == {s1, s2, s3, s4, s5}
Three    == {s1, s2, s3}
AnyOrder == Permutations(Five)   \* seats are alike, so one order of seat names is enough
=============================================================================
