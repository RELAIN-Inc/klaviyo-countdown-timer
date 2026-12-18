import Link from "next/link";
import { storeKind } from "@/lib/store";
import { LogoutButton } from "./logout-button";

export function Nav() {
  const hasStore = storeKind() !== "none";
  return (
    <nav aria-label="Main">
      <Link href="/">{hasStore ? "New timer" : "Quick timer"}</Link>
      {hasStore && <Link href="/designs">Designs and timers</Link>}
      <Link href="/setup">Setup</Link>
      {hasStore && <Link href="/settings">Settings</Link>}
      <LogoutButton />
    </nav>
  );
}
