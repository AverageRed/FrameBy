"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createAuthClient } from "better-auth/react";
import { UserRound } from "lucide-react";
import type { StudioController } from "./storyboard-studio";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";
import type { Backup } from "@/lib/workspace-backup";

const auth = createAuthClient();

async function backupRequest(url: string, init?: RequestInit): Promise<Backup> {
  const response = await fetch(url, init);
  const body = await response.json();
  if (!response.ok) throw new Error(body.message ?? "Workspace backup request failed.");
  return body;
}

export function WorkspaceAccount({ studio }: { studio?: StudioController }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" className="account-trigger" aria-label="Workspace account" title="Workspace account">
          <UserRound className="ico" aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="account-title">Workspace account</DialogTitle>
        <DialogDescription className="hint">Back up your storyboards and reference library to your account. Changes save locally as you work.</DialogDescription>
        {open && <AccountPanel studio={studio} />}
      </DialogContent>
    </Dialog>
  );
}

function AccountPanel({ studio }: { studio?: StudioController }) {
  const { data: session, isPending, error } = auth.useSession();
  return isPending ? <p role="status">Checking session…</p>
    : session ? <AccountBackup key={session.user.id} studio={studio} userId={session.user.id} email={session.user.email} />
      : error?.status === 503 ? <p role="status">Accounts are unavailable on this server. You can still use the local workspace.</p>
        : <AccountForm />;
}

function AccountForm() {
  const [signup, setSignup] = useState(false);
  const authenticate = useMutation({
    mutationFn: async (fields: FormData) => {
      const email = String(fields.get("email"));
      const password = String(fields.get("password"));
      const result = signup
        ? await auth.signUp.email({ name: String(fields.get("name")), email, password })
        : await auth.signIn.email({ email, password });
      if (result.error) throw new Error(result.error.message ?? "Authentication failed.");
      window.dispatchEvent(new Event("frameby-auth-change"));
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    authenticate.mutate(new FormData(event.currentTarget));
  }

  return (
    <form className="account-form" onSubmit={submit}>
      {signup && <label>Name<input name="name" autoComplete="name" required maxLength={90} /></label>}
      <label>Email<input name="email" type="email" autoComplete="email" required /></label>
      <label>Password<input name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} minLength={8} required /></label>
      {authenticate.error && <p className="account-error" role="alert">{authenticate.error.message}</p>}
      <div className="account-actions">
        <Button type="button" disabled={authenticate.isPending} onClick={() => { authenticate.reset(); setSignup(!signup); }}>{signup ? "Use existing account" : "Create an account"}</Button>
        <Button variant="default" disabled={authenticate.isPending}>{authenticate.isPending ? "Please wait…" : signup ? "Create account" : "Sign in"}</Button>
      </div>
    </form>
  );
}

function AccountBackup({ studio, userId, email }: { studio?: StudioController; userId: string; email: string }) {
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
        window.dispatchEvent(new Event("frameby-auth-change"));
        return;
      }
      if (!studio || !backup.data) throw new Error("Workspace is still loading.");
      if (operation === "restore") {
        const saved = await backupRequest("/api/workspace?restore=1");
        if (!saved.snapshot) throw new Error("No account backup found.");
        await studio.restore(saved.snapshot);
        queryClient.setQueryData(queryKey, { revision: saved.revision, savedAt: saved.savedAt });
        setMessage("Backup restored to this browser.");
      } else {
        const saved = await backupRequest("/api/workspace", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ revision: backup.data.revision, snapshot: studio.snapshot() }),
        });
        queryClient.setQueryData(queryKey, saved);
        setMessage("Workspace backed up.");
      }
    },
    onError: () => { void backup.refetch(); },
  });
  const locked = !studio || !backup.data || backup.isFetching || action.isPending;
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
        ? "Replace the account backup with the workspace in this browser?"
        : "Replace the workspace in this browser with the latest account backup?"}</p>}
      {action.error && <p className="account-error" role="alert">{action.error.message}</p>}
      {message && <p role="status">{message}</p>}
      <div className="account-actions">
        {confirmation ? <>
          <Button onClick={() => setConfirmation(undefined)}>Cancel</Button>
          <Button variant="default" disabled={locked} onClick={() => run(confirmation)}>{confirmation === "save" ? "Replace backup" : "Restore backup"}</Button>
        </> : <>
          <Button disabled={action.isPending} onClick={() => run("sign-out")}>Sign out</Button>
          <Button disabled={locked || !hasBackup} onClick={() => setConfirmation("restore")}>Restore</Button>
          <Button variant="default" disabled={locked} onClick={() => hasBackup ? setConfirmation("save") : run("save")}>Back up workspace</Button>
        </>}
      </div>
    </div>
  );
}
