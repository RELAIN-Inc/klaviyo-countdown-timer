import { storeKind } from "@/lib/store";
import { NavLinks } from "./nav-links";

export function Nav() {
  return <NavLinks hasStore={storeKind() !== "none"} />;
}
