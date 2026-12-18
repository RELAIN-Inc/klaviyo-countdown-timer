import Link from "next/link";
import { storeKind } from "@/lib/store";
import { LogoutButton } from "./logout-button";

export function Nav() {
  return (
    <nav aria-label="Main">
      <Link href="/">Quick timer</Link>
      {storeKind() !== "none" && <Link href="/designs">Designs and timers</Link>}
      <Link href="/setup">Setup</Link>
      <LogoutButton />
    </nav>
  );
}
