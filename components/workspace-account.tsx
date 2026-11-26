"use client";

import { useState, type FormEvent } from "react";
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createAuthClient } from "better-auth/react";
import { usernameClient } from "better-auth/client/plugins";
import { useRouter } from "next/navigation";
import { Settings2, UserRound } from "lucide-react";
import type { StudioController } from "./storyboard-studio";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";
import type { Backup } from "@/lib/workspace-backup";

const auth = createAuthClient({ plugins: [usernameClient()] });

async function backupRequest(url: string, init?: RequestInit): Promise<Backup> {
  const response = await fetch(url, init);
  const body = await response.json();
  if (!response.ok) throw new Error(body.message ?? "Workspace backup request failed.");
  return body;
}

export function WorkspaceAccount({ studio, avatar = false }: { studio?: StudioController; avatar?: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" className="account-trigger" aria-label="Workspace account" title="Workspace account">
          {avatar ? <AccountAvatar /> : <UserRound className="ico" aria-hidden="true" />}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="account-title">Workspace account</DialogTitle>
        <DialogDescription className="hint">Back up your storyboards and reference library to your account. Projects and references are shared on this server.</DialogDescription>
        {open && <AccountPanel studio={studio} profile={avatar} />}
        {studio && (
          <Button
            type="button"
            variant="outline"
            className="account-studio-settings"
            onClick={() => { setOpen(false); window.setTimeout(() => studio.runAction("settings"), 0); }}
          >
            <Settings2 className="ico" size={16} aria-hidden="true" />
            Studio & Provider Settings
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}

const fallbackAvatar = "/avatars/frameby-waves.svg";

function AccountAvatar() {
  const { data } = auth.useSession();
  return (
    // User avatars may be hosted on an external HTTPS URL.
    // eslint-disable-next-line @next/next/no-img-element
    <img className="dashboard-account-avatar" src={data?.user.image || fallbackAvatar} alt="" referrerPolicy="no-referrer"
      onError={(event) => { if (event.currentTarget.getAttribute("src") !== fallbackAvatar) event.currentTarget.src = fallbackAvatar; }} />
  );
}

function ProfileSettings({ name, image }: { name: string; image?: string | null }) {
  const update = useMutation({
    mutationFn: async (fields: FormData) => {
      const url = String(fields.get("image") || "").trim();
      if (url && new URL(url).protocol !== "https:") throw new Error("Enter an HTTPS avatar URL.");
      const result = await auth.updateUser({ name: String(fields.get("name")).trim(), image: url || null });
      if (result.error) throw new Error(result.error.message || "Could not update profile.");
    },
  });

  return <form className="account-form" onSubmit={(event) => { event.preventDefault(); update.mutate(new FormData(event.currentTarget)); }}>
    <label>Display name<input name="name" required maxLength={90} defaultValue={name} /></label>
    <label>Avatar URL<input name="image" type="url" placeholder="Use the default Waves avatar" defaultValue={image || ""} /></label>
    {update.error && <p className="account-error" role="alert">{update.error.message}</p>}
    {update.isSuccess && <p role="status">Profile updated.</p>}
    <Button disabled={update.isPending}>Save profile</Button>
  </form>;
}

function AccountPanel({ studio, profile }: { studio?: StudioController; profile: boolean }) {
  const { data: session, isPending, error } = auth.useSession();
  return isPending ? <p role="status">Checking session…</p>
    : session ? <>{profile && <ProfileSettings key={session.user.id} name={session.user.name} image={session.user.image} />}<AccountBackup key={session.user.id} studio={studio} userId={session.user.id} email={session.user.email} /></>
      : error?.status === 503 ? <p role="status">Accounts are unavailable on this server. You can still use the shared workspace.</p>
        : <AccountForm />;
}

export function WorkspaceLogin() {
  const [client] = useState(() => new QueryClient());
  return <QueryClientProvider client={client}><AccountForm standalone /></QueryClientProvider>;
}

function AccountForm({ standalone = false }: { standalone?: boolean }) {
  const config = useQuery({
    queryKey: ["account-config"],
    queryFn: async () => {
      const reply = await fetch("/api/auth/config");
      if (!reply.ok) throw new Error("Could not load account settings.");
      return reply.json() as Promise<{ signupDisabled: boolean; workspaceLocked: boolean }>;
    },
  });
  const [signup, setSignup] = useState(false);
  const authenticate = useMutation({
    mutationFn: async (fields: FormData) => {
      const identity = String(fields.get("identity") ?? "").trim();
      const password = String(fields.get("password"));
      const result = signup
        ? await auth.signUp.email({ name: String(fields.get("name")).trim(), email: identity, username: String(fields.get("username")).trim(), password })
        : identity.includes("@") ? await auth.signIn.email({ email: identity, password })
          : await auth.signIn.username({ username: identity, password });
      if (result.error) throw new Error(result.error.message ?? "Authentication failed.");
      if (standalone) {
        const requested = new URLSearchParams(window.location.search).get("next");
        const target = requested && URL.parse(requested, window.location.origin);
        window.location.assign(target && target.origin === window.location.origin && target.pathname !== "/login" ? target.pathname + target.search : "/");
      } else window.dispatchEvent(new Event("frameby-auth-change"));
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    authenticate.mutate(new FormData(event.currentTarget));
  }

  return (
    <form className="account-form" onSubmit={submit}>
      {signup && <label>Name<input name="name" autoComplete="name" required maxLength={90} /></label>}
      {signup && <label>Username<input name="username" autoComplete="username" required minLength={3} maxLength={30} /></label>}
      <label>{signup ? "Email" : "Username or email"}<input key={signup ? "signup" : "signin"} name="identity" type={signup ? "email" : "text"} autoComplete={signup ? "email" : "username"} required /></label>
      <label>Password<input name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} minLength={8} required /></label>
      {authenticate.error && <p className="account-error" role="alert">{authenticate.error.message}</p>}
      <div className="account-actions">
        {config.data?.signupDisabled === false && <Button type="button" disabled={authenticate.isPending} onClick={() => { authenticate.reset(); setSignup(!signup); }}>{signup ? "Use existing account" : "Create an account"}</Button>}
        <Button variant="default" disabled={authenticate.isPending}>{authenticate.isPending ? "Please wait…" : signup ? "Create account" : "Sign in"}</Button>
      </div>
    </form>
  );
}

function AccountBackup({ studio, userId, email }: { studio?: StudioController; userId: string; email: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const queryKey = ["workspace-backup", userId];
  const backup = useQuery({
    queryKey,
    queryFn: ({ signal }) => backupRequest("/api/workspace", { signal }),
    refetchOnWindowFocus: false,
    retry: false,
  });
  const [confirmation, setConfirmation] = useState<"save" | "restore">();
  const [message, setMessage] = useState("");
  const action = useMutation({
    mutationFn: async (operation: "save" | "restore" | "sign-out") => {
      if (operation === "sign-out") {
        const result = await auth.signOut();
        if (result.error) throw new Error(result.error.message ?? "Sign out failed.");
        queryClient.removeQueries({ queryKey });
        const config = await fetch("/api/auth/config").then((response) => response.json()).catch(() => null);
        if (config?.workspaceLocked) { router.replace("/login"); router.refresh(); return; }
        window.dispatchEvent(new Event("frameby-auth-change"));
        return;
      }
      if (!backup.data) throw new Error("Workspace is still loading.");
      if (operation === "restore") {
        await backupRequest("/api/workspace", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ revision: backup.data.revision, mcpRevision: backup.data.mcpRevision, snapshotRevision: backup.data.snapshotRevision }),
        });
        await queryClient.invalidateQueries({ queryKey: ["projects"] });
        router.replace("/");
        router.refresh();
        setMessage("Workspace restored on the server.");
      } else {
        await studio?.flush();
        const saved = await backupRequest("/api/workspace", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ revision: backup.data.revision }),
        });
        queryClient.setQueryData(queryKey, saved);
        setMessage("Workspace backed up.");
      }
    },
    onError: () => { void backup.refetch(); },
  });
  const locked = !backup.data || backup.isFetching || action.isPending;
  const hasBackup = Boolean(backup.data?.savedAt);

  function run(operation: "save" | "restore" | "sign-out") {
    setConfirmation(undefined);
    setMessage("");
    action.mutate(operation);
  }

  return (
    <div className="account-form">
      <p className="truncate">{email}</p>
      <details className="hint"><summary>Account ID for server API access</summary><code className="break-all select-all">{userId}</code></details>
      <p className="hint">{backup.isPending ? "Checking for backups…" : backup.data?.savedAt
        ? "Last backup " + new Date(backup.data.savedAt).toLocaleString()
        : backup.isError ? backup.error.message : "No account backup yet."}</p>
      {confirmation && <p role="status">{confirmation === "save"
        ? "Replace your account backup with a snapshot of the shared workspace?"
        : "Restore this backup to the shared server? It will replace projects, folders, settings, and the reference library for everyone using it."}</p>}
      {action.error && <p className="account-error" role="alert">{action.error.message}</p>}
      {message && <p role="status">{message}</p>}
      <div className="account-actions">
        {confirmation ? <>
          <Button onClick={() => setConfirmation(undefined)}>Cancel</Button>
          <Button variant="default" disabled={locked} onClick={() => run(confirmation)}>{confirmation === "save" ? "Replace backup" : "Restore backup"}</Button>
        </> : <>
          <Button disabled={action.isPending} onClick={() => run("sign-out")}>Sign out</Button>
          <Button disabled={locked || !hasBackup} onClick={() => { void backup.refetch(); setConfirmation("restore"); }}>Restore</Button>
          <Button variant="default" disabled={locked} onClick={() => hasBackup ? setConfirmation("save") : run("save")}>Back up workspace</Button>
        </>}
      </div>
    </div>
  );
}
