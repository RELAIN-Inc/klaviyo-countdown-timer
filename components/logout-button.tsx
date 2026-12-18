"use client";

import { send } from "./api";

export function LogoutButton() {
  const logout = async () => {
    await send("POST", "/api/logout").catch(() => undefined);
    window.location.assign("/login");
  };
  return <button type="button" className="quiet" onClick={logout}>Log out</button>;
}
