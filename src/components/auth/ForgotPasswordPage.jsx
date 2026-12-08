import { Link } from "@tanstack/react-router";
import { KeyRound } from "lucide-react";
import { AuthLayout } from "@/components/auth/AuthLayout";

export function ForgotPasswordPage() {
  return (
    <AuthLayout
      icon={KeyRound}
      title="No password to reset"
      subtitle="Quest Unlocked uses Google sign-in, so your password is managed by Google."
    >
      <Link to="/login" className="flex h-12 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90">
        Continue to Google sign-in
      </Link>
    </AuthLayout>
  );
}
