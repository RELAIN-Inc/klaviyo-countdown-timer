import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Nav } from "@/components/nav";
import { hasPassword } from "@/lib/auth";
import { isLoggedIn } from "@/lib/server";
import { runSetupChecks } from "@/lib/setup";
import { CheckItem } from "./check-item";
import { TestGif } from "./test-gif";

/** Open until a password is set, because nobody can log in before that. */
export default async function SetupPage() {
  const loggedIn = await isLoggedIn();
  if (hasPassword() && !loggedIn) redirect("/login");
  const checks = await runSetupChecks((await headers()).get("host"));
  const ready = checks.every((check) => check.ok);
  return (
    <>
      {loggedIn && <Nav />}
      <main className="narrow">
        <header>
          <h1>Setup</h1>
          <p>{ready ? "The settings are complete. Check that the test timer loads, too." : "Work through the red items from top to bottom, then reload this page."}</p>
        </header>
        <ul className="checks-list">
          {checks.map((check) => <CheckItem key={check.title} check={check} />)}
          {loggedIn && <TestGif />}
        </ul>
        {ready && <Link className="button primary" href="/designs">Go to your designs</Link>}
      </main>
    </>
  );
}
