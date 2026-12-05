import { ShieldAlert } from 'lucide-react';
import type { Page } from '../App';
import { CUT_ONLY_RULE_ID, PUBLISHED_RULE_ID, fmt, type RuleView } from '../lib/types';

/**
 * The main entry applies three exclusions that were not found in BISP's
 * published pages. That is said wherever the rule is shown — never buried —
 * and the size of the gap is read from the registry, not typed in.
 */
export function SourcingNotice({ rule, rules, go }: { rule: RuleView | undefined; rules: RuleView[]; go?: (p: Page, ...rest: string[]) => void }) {
  if (!rule?.caveat) return null;
  const cutOnly = rules.find((r) => r.ruleId === CUT_ONLY_RULE_ID);
  const decided = cutOnly ? cutOnly.eligibleProfiles - rule.eligibleProfiles : null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-amber/40 bg-amber/10 px-4 py-3 text-[12px] leading-relaxed text-amber" role="note">
      <ShieldAlert size={15} className="mt-0.5 shrink-0" />
      <div className="min-w-0">
        <b>Where this stands against the publication.</b> {rule.caveat}
        {cutOnly && decided !== null && (
          <>
            {' '}
            The difference is large: on the cut-offs alone{' '}
            <b className="text-ok">{fmt(cutOnly.eligibleProfiles)}</b> of the {fmt(rule.validProfiles)} profiles are eligible; under this entry,{' '}
            <b>{fmt(rule.eligibleProfiles)}</b>. The exclusions decide <b>{fmt(decided)}</b>.
          </>
        )}
        {go && cutOnly && (
          <button
            className="ml-2 text-[11px] font-semibold text-amber underline decoration-amber/50 hover:decoration-amber"
            onClick={() => go('drift', PUBLISHED_RULE_ID, CUT_ONLY_RULE_ID)}
          >
            see exactly which profiles →
          </button>
        )}
      </div>
    </div>
  );
}
