import { PasswordForm } from "@/components/password-form";
import { requireStore } from "@/lib/server";

export default async function SettingsPage() {
  await requireStore();
  return (
    <div className="form-page">
      <header><h1>Settings</h1></header>
      <PasswordForm />
    </div>
  );
}
