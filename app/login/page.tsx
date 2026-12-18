import { redirect } from "next/navigation";
import { hasPassword } from "@/lib/auth";
import { isLoggedIn } from "@/lib/server";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (!hasPassword()) redirect("/setup");
  if (await isLoggedIn()) redirect("/");
  return (
    <main className="narrow">
      <header><h1>Log in</h1></header>
      <LoginForm />
    </main>
  );
}
