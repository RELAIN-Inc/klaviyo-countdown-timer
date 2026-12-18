import { Generator } from "./generator";

export default function Page() {
  return (
    <main>
      <header>
        <h1>Countdown timer for Klaviyo</h1>
        <p>Set a deadline, check the preview, then paste the HTML into your email.</p>
      </header>
      <Generator />
    </main>
  );
}
