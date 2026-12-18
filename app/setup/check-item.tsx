import type { ReactNode } from "react";
import type { SetupCheck } from "@/lib/setup";

export function CheckItem({ check, children }: { check: SetupCheck; children?: ReactNode }) {
  const pending = check.code === "TEST_GIF_CHECKING";
  const neutral = pending || check.optional;
  return (
    <li data-code={check.code} className={neutral ? "neutral" : check.ok ? "ok" : "todo"}>
      <span className="state">{pending ? "Checking" : check.optional ? "Optional" : check.ok ? "Done" : "To do"}</span>
      <div>
        <h2>{check.title}</h2>
        <p>{check.text}</p>
        {children}
        <code>{check.code}</code>
      </div>
    </li>
  );
}
