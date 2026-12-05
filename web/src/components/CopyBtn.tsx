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
        // navigator.clipboard is undefined outside a secure context, so the
        // property access itself throws before any promise exists — served
        // over plain http every copy button in the app would fail, and
        // copying is the difference between claiming reproducibility and
        // offering it. Fall back to a hidden textarea.
        const ok = () => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        };
        const legacy = () => {
          try {
            const el = document.createElement('textarea');
            el.value = value;
            el.setAttribute('readonly', '');
            el.style.position = 'fixed';
            el.style.opacity = '0';
            document.body.appendChild(el);
            el.select();
            const copied = document.execCommand('copy');
            document.body.removeChild(el);
            if (copied) ok();
          } catch {
            /* nothing more to try */
          }
        };
        try {
          if (navigator.clipboard?.writeText) navigator.clipboard.writeText(value).then(ok, legacy);
          else legacy();
        } catch {
          legacy();
        }
      }}
      title={value}
      aria-label={label ? `copy ${label}` : 'copy'}
    >
      {done ? <Check size={11} className="text-ok" /> : <Copy size={11} />}
      {done ? 'copied' : (label ?? 'copy')}
    </button>
  );
}
