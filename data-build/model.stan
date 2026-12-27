// How often does a team set this device at this spot? One rate for each case, learned from early matches only.
// Rounds of one match are alike, so they share a rate, and phi says how alike the matches of one case are.
data {
  int<lower=1> C;                          // cases: one team, map, side and ability
  int<lower=1> M;                          // early matches, all cases in one long list
  int<lower=1> A;                          // abilities
  int<lower=1> T;                          // teams
  array[M] int<lower=1, upper=C> which;    // the case of each match
  array[M] int<lower=0> hits;
  array[M] int<lower=1> rounds;
  array[C] int<lower=1, upper=A> ability;
  array[C] int<lower=1, upper=T> team;
  vector[C] x;                             // what the other teams do at the same spot, on the logit scale
}
parameters {
  real alpha;
  real beta;
  real<lower=0> s_ability;
  real<lower=0> s_team;
  real<lower=0> s_case;
  vector[A] z_ability;
  vector[T] z_team;
  vector[C] z_case;
  real log_phi;
}
transformed parameters {
  vector<lower=0, upper=1>[C] mu = inv_logit(alpha + beta * x + s_ability * z_ability[ability]
                                             + s_team * z_team[team] + s_case * z_case);
  real<lower=0> phi = exp(log_phi);
}
model {
  alpha ~ normal(-1, 1.5);
  beta ~ normal(0, 1);
  s_ability ~ normal(0, 1);
  s_team ~ normal(0, 1);
  s_case ~ normal(0, 1);
  z_ability ~ std_normal();
  z_team ~ std_normal();
  z_case ~ std_normal();
  log_phi ~ normal(log(10), 1);
  hits ~ beta_binomial(rounds, mu[which] * phi, (1 - mu[which]) * phi);
}
