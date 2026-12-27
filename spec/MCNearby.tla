----------------------------- MODULE MCNearby -----------------------------
(* Settings for the checker. The rules are in Nearby.tla. *)
EXTENDS Nearby, TLC
CONSTANTS s1, s2, s3, s4, s5
Five     == {s1, s2, s3, s4, s5}
Nobody   == {}
One      == {s5}
AnyOrder == Permutations(Real)   \* honest seats are alike, so one order of their names is enough
=============================================================================
