/**
 * BISP Kafaalat eligibility — the PUBLISHED rule, written from the publication.
 *
 * ⚠ INDEPENDENCE CONTRACT (audit C2 / FR-07):
 * This file is the independent description of the rule. It must NEVER import
 * from src/rule/ or src/engine/ — it shares no code, no types and no
 * constants with the compiler, in either direction. The numbers below are
 * literals, deliberately not imported, so that a wrong constant in the
 * compiler cannot propagate here (and vice versa). The sweep compares the
 * compiled netlist against THIS file; a disagreement is a counterexample.
 *
 * Guarded by src/verify/description-isolation.ts, which fails the build if
 * this file (or anything in src/description/) imports from src/rule/, or the
 * compiler imports from here, or the literals below are no longer present.
 *
 * Source: BISP (Benazir Income Support Programme), Benazir Kafaalat
 * eligibility as published on bisp.gov.pk and the 8171 portal:
 *   - households qualify with an NSER PMT cut-off of 32
 *   - the cut-off is relaxed to 37 where the household contains a
 *     differently abled person
 *   - excluded: government employees, spouses of government employees,
 *     large landholders
 * Interpretation note: the publication phrases the cut-offs as inclusive
 * upper bounds ("score 32", "relaxed to 37"); this registry reads them as
 * pmt ≤ 32 and pmt ≤ 37. The PMT scoring formula itself is NOT published —
 * this freezes the eligibility test, not the score computation.
 */

/** Literal — deliberately not imported (see independence contract above). */
const CUTOFF_STANDARD = 32;
/** Literal — deliberately not imported. */
const CUTOFF_PWD = 37;

/** The published cut-offs, as literals read from the publication. */
export const PUBLISHED_CUTOFFS = { standard: CUTOFF_STANDARD, pwd: CUTOFF_PWD } as const;

export interface PublishedVector {
  pmt: number;
  disabledMember: boolean;
  govtEmployee: boolean;
  govtEmployeeSpouse: boolean;
  largeLandholder: boolean;
}

export const PUBLISHED_CITATION =
  'BISP Benazir Kafaalat eligibility (bisp.gov.pk / 8171): PMT cut-off 32; relaxed to 37 where the household contains a differently abled person; excluded: government employee, spouse of government employee, large landholder. PMT scoring formula not published.';

/**
 * The published rule in plain TypeScript. Same inputs, same shape as the
 * compiler's vectors — but zero shared code with it. Routes through the
 * literals above and nothing else.
 */
export function rulePublished(v: PublishedVector): boolean {
  return ruleWithCutoffs(v, CUTOFF_STANDARD, CUTOFF_PWD);
}

/**
 * The same rule shape at other cut-offs — for HYPOTHETICAL versions only.
 * A what-if has no publication to check against, so its reference is the
 * rule with the what-if constants substituted. It is still plain TypeScript
 * with no shared code with the compiler, so a compiler fault at those
 * constants still surfaces as a disagreement.
 */
export function ruleWithCutoffs(
  v: PublishedVector,
  standardCutoff: number,
  pwdCutoff: number,
): boolean {
  const incomeOk = v.pmt <= standardCutoff;
  const pwdOk = v.disabledMember && v.pmt <= pwdCutoff;
  const excluded =
    v.govtEmployee || v.govtEmployeeSpouse || v.largeLandholder;
  return (incomeOk || pwdOk) && !excluded;
}
