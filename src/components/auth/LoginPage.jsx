import { LogIn } from "lucide-react";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { useAuth } from "@/lib/AuthContext";
import { GoogleIcon } from "@/components/auth/GoogleIcon";

export function LoginPage() {
  const { navigateToLogin } = useAuth();
  return (
    <AuthLayout icon={LogIn} title="Welcome to Quest Unlocked" subtitle="Sign in securely with your Google account.">
      <button type="button" onClick={navigateToLogin} className="flex h-12 w-full items-center justify-center gap-3 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90">
        <GoogleIcon className="h-5 w-5" /> Continue with Google
      </button>
      <p className="mt-5 text-center text-xs leading-relaxed text-muted-foreground">
        Quest Unlocked uses Google sign-in. Your Google password is never shared with this website.
      </p>
    </AuthLayout>
  );
}
