"use client";
import { useState } from "react";

export function CopyButton({ text, label = "Copy", className = "" }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  return (
    <button
      type="button"
      className={`copy ${className}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("done");
        } catch {
          setState("failed");
        }
        setTimeout(() => setState("idle"), 1800);
      }}
    >
      <span aria-live="polite">{state === "done" ? "Copied" : state === "failed" ? "Select and copy" : label}</span>
    </button>
  );
}

/** A code block with a copy button and an optional title. */
export function Code({ children, title }: { children: string; title?: string }) {
  return (
    <div className="code">
      <div className="codebar">
        <span>{title ?? ""}</span>
        <CopyButton text={children} />
      </div>
      <pre tabIndex={0}>{children}</pre>
    </div>
  );
}

/** Code samples behind tabs. */
export function CodeTabs({ tabs }: { tabs: { name: string; code: string }[] }) {
  const [i, setI] = useState(0);
  const cur = tabs[i];
  return (
    <div className="code">
      <div className="codebar">
        <div className="tabs" role="tablist">
          {tabs.map((t, n) => (
            <button key={t.name} type="button" role="tab" aria-selected={n === i} className={n === i ? "on" : ""} onClick={() => setI(n)}>
              {t.name}
            </button>
          ))}
        </div>
        <CopyButton text={cur.code} />
      </div>
      <pre tabIndex={0} role="tabpanel">{cur.code}</pre>
    </div>
  );
}
