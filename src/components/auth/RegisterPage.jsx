import { UserPlus } from "lucide-react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { useAuth } from "@/lib/AuthContext";
import { GoogleIcon } from "@/components/auth/GoogleIcon";

export function RegisterPage() {
  const { navigateToLogin } = useAuth();
  return (
    <AuthLayout icon={UserPlus} title="Join Quest Unlocked" subtitle="Create or use your Google account to continue.">
      <button type="button" onClick={navigateToLogin} className="flex h-12 w-full items-center justify-center gap-3 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90">
        <GoogleIcon className="h-5 w-5" /> Continue with Google
      </button>
      <p className="mt-5 text-center text-xs leading-relaxed text-muted-foreground">
        You can use an existing Google account. No separate Quest Unlocked password is needed.
      </p>
    </AuthLayout>
  );
}
