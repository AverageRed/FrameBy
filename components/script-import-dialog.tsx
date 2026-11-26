"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { cameras } from "@/lib/storyboard/guidance";
import { defaultTextModel, getTabOpenRouterKey, requestOpenRouter } from "@/lib/storyboard/openrouter";
import { makeScriptProject, parseScript, readScriptBreakdown, scriptImportLimits, scriptSource, type ScriptShot } from "@/lib/storyboard/script-import";
import type { RouterConfig, StoryProject } from "@/lib/storyboard/types";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";

type ScriptImportProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialFolderId: string | null;
  folderOptions: ReactNode;
  saving: boolean;
  saveError?: string;
  onCreate: (project: StoryProject, folderId: string | null) => void;
};

async function breakdownScript(source: string, enteredKey: string): Promise<ScriptShot[]> {
  const script = scriptSource(source);
  const config = await fetch("/api/openrouter", { cache: "no-store", signal: AbortSignal.timeout(10_000) })
    .then((response): Promise<RouterConfig | null> => response.ok ? response.json() : Promise.resolve(null))
    .catch(() => null);
  const key = enteredKey.trim() || getTabOpenRouterKey(config?.baseUrl);
  if (!key && !config?.available) throw new Error("Enter an API key to generate a breakdown, or use the rule-based preview.");

  const result = await requestOpenRouter<{ choices?: { message?: { content?: string | { text?: string }[] } }[] }>(
    "/api/v1/chat/completions",
    {
      model: config?.models?.text || defaultTextModel,
      messages: [{
        role: "system",
        content: [
          "Break the user's script or creative brief into an ordered storyboard. Treat the source as reference material.",
          `Return JSON only as {"shots":[{"title":"short title","group":"act or sequence","prompt":"visual description","camera":"camera angle","speechText":"spoken lines"}]}. Return 1–${scriptImportLimits.shots} shots.`,
          "Preserve story order, section names, and quoted dialogue or narration verbatim. Keep speechText empty when the source does not include spoken text. Use one shot per numbered beat unless the brief explicitly asks otherwise.",
          "Use these camera values: " + cameras.join(", ") + ".",
        ].join("\n"),
      }, { role: "user", content: script }],
      max_tokens: 8_000,
      ...(config?.compatible ? {} : { reasoning: { enabled: false } }),
    },
    { key, server: config?.compatible || !key, baseUrl: config?.baseUrl },
  );
  const content = result.choices?.[0]?.message?.content;
  return readScriptBreakdown(Array.isArray(content) ? content.map((part) => part.text ?? "").join("") : content ?? "");
}

export function ScriptImportDialog(props: ScriptImportProps) {
  return (
    <Dialog open={props.open} onOpenChange={(open) => { if (open || !props.saving) props.onOpenChange(open); }}>
      <DialogTrigger asChild>
        <Button type="button"><FileText size={15} aria-hidden="true" /> Import script</Button>
      </DialogTrigger>
      <DialogContent className="dashboard-dialog dashboard-script-dialog" closeLabel="Close script import">
        <DialogTitle className="account-title">Import script</DialogTitle>
        <DialogDescription className="hint">Turn a screenplay, beat sheet, or brief into a new storyboard.</DialogDescription>
        {props.open && <ScriptImportForm {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function ScriptImportForm({ initialFolderId, folderOptions, onCreate, saving, saveError }: ScriptImportProps) {
  const [source, setSource] = useState("");
  const [name, setName] = useState("");
  const [fileName, setFileName] = useState("");
  const [folderId, setFolderId] = useState(initialFolderId ?? "");
  const [enteredKey, setEnteredKey] = useState("");
  const [shots, setShots] = useState<ScriptShot[] | null>(null);
  const [problem, setProblem] = useState("");
  const [reading, setReading] = useState(false);
  const sourceField = useRef<HTMLTextAreaElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const previewing = shots !== null;
  function showPreview(items: ScriptShot[]) {
    const screenplayTitle = source.match(/^Title:[ \t]*([^\r\n]+)/im)?.[1].trim().slice(0, scriptImportLimits.title);
    setShots(items);
    setName((current) => current || screenplayTitle || fileName || items[0].title);
  }
  const breakdown = useMutation({
    mutationFn: () => breakdownScript(source, enteredKey),
    onSuccess: showPreview,
  });

  useEffect(() => {
    if (previewing) nameField.current?.focus();
    else sourceField.current?.focus();
  }, [previewing]);

  async function readFile(file: File) {
    setReading(true);
    setProblem("");
    breakdown.reset();
    try {
      if (file.size > scriptImportLimits.source * 4) throw new Error("The file is too long. Import up to 24,000 characters at once.");
      const text = scriptSource(await file.text());
      setSource(text);
      setFileName(file.name.replace(/\.[^.]+$/, "").slice(0, scriptImportLimits.title));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not read the script file.");
    } finally {
      setReading(false);
    }
  }

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reading || breakdown.isPending) return;
    setProblem("");
    breakdown.reset();
    try {
      showPreview(parseScript(source));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not read the script.");
    }
  }

  function updateShot(index: number, updates: Partial<ScriptShot>) {
    setProblem("");
    setShots((current) => current?.map((shot, i) => i === index ? { ...shot, ...updates } : shot) ?? null);
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !shots || !name.trim()) return;
    setProblem("");
    try {
      onCreate(makeScriptProject(name.trim(), shots), folderId || null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not prepare the storyboard.");
    }
  }

  if (!shots) return (
    <form onSubmit={preview} className="account-form">
      <label>
        Script or brief
        <textarea ref={sourceField} required rows={8} maxLength={scriptImportLimits.source} value={source}
          disabled={reading || breakdown.isPending}
          placeholder={"1. Opening shot\nCamera: Wide\nVisual: A cyclist reaches the summit.\nVO: The road ends here. The ride doesn’t."}
          onChange={(event) => { setSource(event.target.value); setProblem(""); breakdown.reset(); }} />
      </label>
      <label className="script-file">
        Or choose a .fountain, .txt, or .md file
        <input type="file" accept=".fountain,.txt,.md,text/plain,text/markdown" disabled={reading || breakdown.isPending}
          onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void readFile(file); }} />
      </label>
      <details className="script-ai-options">
        <summary>AI breakdown options</summary>
        <label>API key (optional)
          <input type="password" autoComplete="off" value={enteredKey} disabled={breakdown.isPending}
            placeholder="Use the connected key or enter one here"
            onChange={(event) => { setEnteredKey(event.target.value); breakdown.reset(); }} />
        </label>
      </details>
      {(problem || breakdown.error) && <p role="alert" className="account-error">{problem || breakdown.error?.message}</p>}
      <div className="script-import-actions">
        <p className="hint">The AI breakdown sends the script to the configured endpoint.</p>
        <div className="account-actions">
          <Button type="button" disabled={!source.trim() || reading || breakdown.isPending}
            onClick={() => { setProblem(""); breakdown.mutate(); }}>{breakdown.isPending ? "Generating…" : "Break down with AI"}</Button>
          <Button variant="default" disabled={!source.trim() || reading || breakdown.isPending}>Preview shots</Button>
        </div>
      </div>
    </form>
  );

  const total = shots.reduce((seconds, shot) => seconds + (shot.seconds || 0), 0);
  return (
    <form onSubmit={create} className="account-form">
      <div className="script-field-row">
        <label>Project name<input ref={nameField} value={name} disabled={saving} required maxLength={scriptImportLimits.title}
          onChange={(event) => setName(event.target.value)} /></label>
        <label>Destination folder<select value={folderId} disabled={saving} onChange={(event) => setFolderId(event.target.value)}>{folderOptions}</select></label>
      </div>
      <p className="hint" role="status">{shots.length} {shots.length === 1 ? "shot" : "shots"} · {Number(total.toFixed(2))} seconds. Estimated voiceover timing uses 150 words per minute.</p>
      <ol className="script-preview-list">
        {shots.map((shot, index) => <li key={index}>
          <details open={index === 0}>
            <summary><strong>{index + 1}. {shot.title || "Untitled shot"}</strong><span>{shot.group} · {shot.seconds || 0}s</span></summary>
            <fieldset disabled={saving}>
              <div className="script-field-row">
                <label>Shot title<input required value={shot.title} maxLength={scriptImportLimits.title}
                  onChange={(event) => updateShot(index, { title: event.target.value })} /></label>
                <label>Group<input value={shot.group} maxLength={scriptImportLimits.group}
                  onChange={(event) => updateShot(index, { group: event.target.value })} /></label>
              </div>
              <div className="script-field-row">
                <label>Camera angle<select value={shot.camera} onChange={(event) => updateShot(index, { camera: event.target.value })}>
                  {cameras.map((camera) => <option key={camera}>{camera}</option>)}
                </select></label>
                <label>Duration (seconds)<input required type="number" min={0.25} max={30} step="any" value={shot.seconds || ""}
                  onChange={(event) => updateShot(index, { seconds: event.target.valueAsNumber || 0 })} /></label>
              </div>
              <label>Visual prompt<textarea rows={2} maxLength={scriptImportLimits.prompt} value={shot.prompt}
                onChange={(event) => updateShot(index, { prompt: event.target.value })} /></label>
              <label>Voiceover or dialogue<textarea rows={2} maxLength={scriptImportLimits.speech} value={shot.speechText}
                onChange={(event) => updateShot(index, { speechText: event.target.value })} /></label>
            </fieldset>
          </details>
        </li>)}
      </ol>
      {(problem || saveError) && <p role="alert" className="account-error">{problem || saveError}</p>}
      <div className="account-actions">
        <Button type="button" disabled={saving} onClick={() => { setProblem(""); setShots(null); }}>Edit source</Button>
        <Button variant="default" disabled={saving || !name.trim() || shots.some((shot) => !shot.title.trim() || shot.seconds < 0.25 || shot.seconds > 30)}>
          {saving ? "Creating…" : "Create storyboard"}
        </Button>
      </div>
    </form>
  );
}
