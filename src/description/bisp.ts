/**
 * BISP Kafaalat eligibility — the rule as PUBLISHED, written from the
 * publication.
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
 * ── Source ────────────────────────────────────────────────────────────────
 * Read directly from BISP on 2026-11-26.
 *
 * bisp.gov.pk — Benazir Kafaalat programme page
 *   bisp.gov.pk/Detail/YTgzNjkxM2YtN2ViMC00MjA5LWI0MDMtNzM4ZWJmMGVlNzc5
 *   "The welfare status of a household is determined on a scale between
 *    0-100 of the PMT."
 *   "The PMT cut-off score for eligibility is decided by BISP Board on the
 *    basis of available fiscal space."
 *   "The current PMT cut-off score of 32 was approved by the BISP Board in
 *    its 52nd meeting held on 23rd September, 2021."
 *   "However, for families with a differently abled person, the PMT cut-off
 *    score is set at 37 for eligibility."
 *   "…PMT cut-off restrictions are relaxed i.e. all transgenders whose survey
 *    is conducted successfully, are eligible to apply…"
 *
 * bisp.gov.pk — Kifaalat guide, 2022
 *   bisp.gov.pk/SiteImage/Misc/files/KifalatEngUrdu_2022.pdf
 *   "A household falls within approved cut off will be declared as
 *    'Eligible'."
 *   "Only an ever married female with valid CNIC and cleared from profiling
 *    in an eligible household will be declared as beneficiary."
 *
 * bisp.gov.pk — National Socio-Economic Registry page
 *   bisp.gov.pk/Detail/Y2M0MjU2MDctYzE3My00YTNkLWFlODctMWNmNDM0ODhjZGFj
 *   "BISP also uses carefully designed exclusion filters (such as vehicle
 *    ownership, frequent air travel, etc.) to profile potential…"
 *
 * ── What that establishes, and what it does not ───────────────────────────
 *  • The two cut-offs are the publication's, verbatim.
 *  • The publication phrases them as "cut-off score of 32" / "set at 37";
 *    this registry reads them as inclusive bounds, pmt ≤ 32 and pmt ≤ 37.
 *  • The three exclusions the registry's main entry ALSO applies — government
 *    employee, spouse of a government employee, large landholder — were NOT
 *    found on any of those pages or in that guide. They come from the build
 *    guide. BISP refers to a "profiling" step without publishing its
 *    contents, so they may be right, but they are not sourced.
 *  • The publication relaxes the cut-off for transgender applicants. The
 *    registry's main entry has no pin for that and does not model it.
 *  • "Ever married female with valid CNIC" is the condition to be declared a
 *    BENEFICIARY of an eligible household. The registry freezes the
 *    household eligibility test, not that.
 *  • The PMT scoring formula itself is NOT published. This freezes the
 *    eligibility test, not the score computation.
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

/** Where each part of the registry's main entry stands against the publication. */
export const SOURCING = {
  cutOffs: 'verbatim from BISP',
  exclusions: 'NOT FOUND in the publication — from the build guide',
  transgenderRelaxation: 'in the publication, NOT modelled here',
} as const;

export const PUBLISHED_CITATION =
  'BISP Benazir Kafaalat, bisp.gov.pk (read 2026-11-26): "The current PMT cut-off score of 32 was approved by the BISP Board in its 52nd meeting held on 23rd September, 2021." … "for families with a differently abled person, the PMT cut-off score is set at 37 for eligibility."';

/** Said plainly wherever the rule is shown. */
export const SOURCING_CAVEAT =
  'The two cut-offs are BISP’s, verbatim. The three exclusions this entry also applies — government employee, spouse of a government employee, large landholder — were not found in BISP’s published pages; they come from the build guide. BISP’s relaxation of the cut-off for transgender applicants is not modelled.';

/** The cut-offs on their own: what the publication states, and nothing else. */
export function ruleCutOffsOnly(v: PublishedVector): boolean {
  return v.pmt <= CUTOFF_STANDARD || (v.disabledMember && v.pmt <= CUTOFF_PWD);
}

/**
 * The registry's main entry: the published cut-offs plus the three
 * exclusions. Same inputs, same shape as the compiler's vectors — but zero
 * shared code with it, and the cut-offs come from the literals above.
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
  /**
   * Which of the three exclusions the version applies. Defaults to all three,
   * which is what every what-if in the registry does today. The shape is
   * declared inline rather than imported: this file shares no types with
   * src/rule either (see the independence contract above).
   */
  applied: { govtEmployee: boolean; govtEmployeeSpouse: boolean; largeLandholder: boolean } = {
    govtEmployee: true,
    govtEmployeeSpouse: true,
    largeLandholder: true,
  },
): boolean {
  const incomeOk = v.pmt <= standardCutoff;
  const pwdOk = v.disabledMember && v.pmt <= pwdCutoff;
  const excluded =
    (applied.govtEmployee && v.govtEmployee) ||
    (applied.govtEmployeeSpouse && v.govtEmployeeSpouse) ||
    (applied.largeLandholder && v.largeLandholder);
  return (incomeOk || pwdOk) && !excluded;
}
