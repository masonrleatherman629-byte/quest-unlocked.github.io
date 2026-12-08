import { Link } from "@tanstack/react-router";
import { KeyRound } from "lucide-react";
import { AuthLayout } from "@/components/auth/AuthLayout";

export function ResetPasswordPage() {
  return (
    <AuthLayout
      icon={KeyRound}
      title="Google manages your password"
      subtitle="Quest Unlocked does not store a separate password. Use Google to recover or change your account password."
    >
      <Link to="/login" className="flex h-12 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90">
        Continue to Google sign-in
      </Link>
    </AuthLayout>
  );
}
