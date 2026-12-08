import { ShieldCheck } from "lucide-react";

// The replacement sign-in system uses Google OAuth, not password invitations.
// A member must sign in once before their existing account can be promoted.
export default function AdminInviteCard() {
  return (
    <section className="mt-6 rounded-xl border border-border bg-card p-5">
      <h2 className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
        <ShieldCheck className="h-3.5 w-3.5" />
        Add an administrator
      </h2>
      <p className="mt-3 text-sm text-muted-foreground">
        Have the person sign in to Quest Unlocked with Google first. Once their account appears in the Users tab,
        you can promote them to admin there. Their Google password is never shared with Quest Unlocked.
      </p>
    </section>
  );
}
