import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/**
 * Every hash, address and command the app shows can be copied in full.
 * No `title`-only tooltips: being able to copy is the difference between
 * claiming reproducibility and offering it.
 */
export function CopyBtn({ value, label, className = '' }: { value: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={`inline-flex shrink-0 items-center gap-1 rounded border border-edge bg-raised px-1.5 py-0.5 text-[10px] text-muted transition-colors hover:border-accent/50 hover:text-accent ${className}`}
      onClick={() => {
        navigator.clipboard.writeText(value).then(
          () => {
            setDone(true);
            setTimeout(() => setDone(false), 1200);
          },
          () => undefined,
        );
      }}
      title={value}
      aria-label={label ? `copy ${label}` : 'copy'}
    >
      {done ? <Check size={11} className="text-ok" /> : <Copy size={11} />}
      {done ? 'copied' : (label ?? 'copy')}
    </button>
  );
}
