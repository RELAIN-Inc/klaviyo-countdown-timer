"use client";

import { ListChecks, LogOut, Palette, Settings, Timer, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { send } from "./api";

const ICON = { size: 18, strokeWidth: 1.67, "aria-hidden": true } as const;

function activeEntry(path: string): string {
  if (path === "/" || path.endsWith("/timers/new")) return "/";
  if (path.startsWith("/designs") || path.startsWith("/timers")) return "/designs";
  return path;
}

export function NavLinks({ hasStore }: { hasStore: boolean }) {
  const active = activeEntry(usePathname());
  const link = (href: string, label: string, Icon: LucideIcon) => (
    <Link className="pill" href={href} aria-current={active === href ? "page" : undefined}>
      <Icon {...ICON} />{label}
    </Link>
  );
  const logout = async () => {
    await send("POST", "/api/logout").catch(() => undefined);
    window.location.assign("/login");
  };
  return (
    <nav aria-label="Main">
      {link("/", hasStore ? "New timer" : "Quick timer", Timer)}
      {hasStore && link("/designs", "Designs and timers", Palette)}
      {link("/setup", "Setup", ListChecks)}
      {hasStore && link("/settings", "Settings", Settings)}
      <button type="button" className="pill logout" onClick={logout}><LogOut {...ICON} />Log out</button>
    </nav>
  );
}
