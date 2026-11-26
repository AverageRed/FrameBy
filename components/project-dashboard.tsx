"use client";

import { FramebyLogo, FramebyWordmark } from "@/components/frameby-logo";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownUp, ArrowRight, BookOpen, BookmarkPlus, ListFilter, Ellipsis, ChevronDown, ChevronRight, Film, Grid2X2, List, Folder, FolderOpen, FolderPlus, LayoutTemplate, Plus, Search, Trash2, Wallet } from "lucide-react";
import { newProject, templates, type TemplateId } from "@/lib/storyboard/templates";
import type { CustomTemplateRecord } from "@/lib/storyboard/types";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "./ui/popover";
import { WorkspaceAccount } from "./workspace-account";
import { ScriptImportDialog } from "./script-import-dialog";
import { TemplateCanvas } from "./template-canvas";
import "./storyboard.css";
import "./project-dashboard.css";

type ProjectSummary = { id: string; name: string; updatedAt: string; shotCount: number; hasShots: boolean; cover: string | null; folderId: string | null };
type ProjectFolder = { id: string; name: string; parentId: string | null; emoji: string | null };
type Organization = {
  kind: "folder" | "project";
  action: "create" | "rename" | "move" | "duplicate" | "delete" | "template";
  id?: string;
  name: string;
  emoji?: string;
  destination: string | null;
  keepReferences?: boolean;
  clearShotRenders?: boolean;
};
type CreateProject = { name: string; template?: TemplateId; customTemplateId?: string; imported?: unknown; folderId: string | null };

async function projectsRequest<T>(init?: RequestInit): Promise<T> {
  const response = await fetch("/api/projects", { cache: "no-store", ...init });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Project request failed.");
  return payload;
}

export function ProjectDashboard() {
  const [client] = useState(() => new QueryClient());
  return <QueryClientProvider client={client}><Dashboard /></QueryClientProvider>;
}

const dateFormatter = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });

function Dashboard() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"projects" | "templates">("projects");
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set());
  const [showProjects, setShowProjects] = useState(true);
  const [showTemplates, setShowTemplates] = useState(false);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [mobileFolders, setMobileFolders] = useState(false);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [projectView, setProjectView] = useState<"cards" | "list">("cards");
  const [preview, setPreview] = useState<{ id: TemplateId | string; isCustom?: boolean; description?: string; board: ReturnType<typeof newProject> } | null>(null);
  function viewTemplate(id: TemplateId) {
    const template = templates.find((item) => item.id === id)!;
    create.reset();
    setDraft({ name: template.name, template: id, folderId });
    setPreview({ id, description: template.description, board: newProject(template.name, id) });
  }
  function viewCustomTemplate(item: CustomTemplateRecord) {
    create.reset();
    setDraft({ name: item.name, customTemplateId: item.id, folderId });
    setPreview({ id: item.id, isCustom: true, description: item.description, board: item.project });
  }
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("recent");
  const [draft, setDraft] = useState<CreateProject | null>(null);
  const [scriptOpen, setScriptOpen] = useState(false);
  const projects = useQuery({
    queryKey: ["projects"],
    queryFn: ({ signal }) => projectsRequest<{ projects: ProjectSummary[]; folders: ProjectFolder[] }>({ signal }),
    retry: false,
  });
  const customTemplatesQuery = useQuery({
    queryKey: ["custom-templates"],
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/templates", { cache: "no-store", signal });
      const json = (await res.json()) as { ok?: boolean; templates?: CustomTemplateRecord[] };
      return json.templates ?? [];
    },
    retry: false,
  });
  const deleteCustomTemplate = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch("/api/templates", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error("Could not delete template.");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["custom-templates"] });
    },
  });
  const customTemplates = customTemplatesQuery.data ?? [];
  const create = useMutation({
    mutationFn: (input: CreateProject) => projectsRequest<{ id: string }>({
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
    }),
    onSuccess: ({ id }) => {
      setDraft(null);
      setPreview(null);
      setScriptOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
      router.push(`/projects/${encodeURIComponent(id)}`);
    },
  });

  const organize = useMutation({
    mutationFn: async ({ destination, ...action }: Organization) => {
      if (action.action === "template" && action.id) {
        const res = await fetch("/api/templates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId: action.id,
            name: action.name,
            keepReferences: action.keepReferences !== false,
            keepPlot: true,
            clearShotRenders: action.clearShotRenders !== false,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Could not save custom template.");
        return json;
      }
      return projectsRequest({
        method: action.action === "create" ? "POST" : action.action === "delete" ? "DELETE" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...action, kind: action.kind === "folder" ? "folder" : undefined, folderId: destination }),
      });
    },
    onSuccess: async (_, action) => {
      if (action.action === "delete" && action.kind === "folder" && folderId === action.id) openFolder(action.destination);
      if (action.action === "template") await queryClient.invalidateQueries({ queryKey: ["custom-templates"] });
      else await queryClient.invalidateQueries({ queryKey: ["projects"] });
      setOrganization(null);
    },
  });

  function openFolder(id: string | null) {
    setShowProjects(true);
    setMobileFolders(false);
    setExpandedFolders((previous) => new Set([...previous, ...folderPath(id).map((folder) => folder.id)]));
    setFolderId(id);
    setSearch("");
    setTab("projects");
  }

  function openOrganization(action: Organization) {
    organize.reset();
    setOrganization(action);
  }

  function openCreate(template?: TemplateId) {
    create.reset();
    setDraft({ name: templates.find((item) => item.id === template)?.name ?? "", template, folderId });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft?.name.trim() && !create.isPending) create.mutate(draft);
  }

  const list = projects.data?.projects ?? [];
  const folders = projects.data?.folders ?? [];
  function folderPath(id: string | null) {
    const path: ProjectFolder[] = [];
    const seen = new Set<string>();
    for (let current = folders.find((folder) => folder.id === id);
      current && !seen.has(current.id);
      current = folders.find((folder) => folder.id === current?.parentId)) {
      path.unshift(current);
      seen.add(current.id);
    }
    return path;
  }
  const breadcrumbs = folderPath(folderId);
  const currentFolders = folders.filter((folder) => folder.parentId === folderId);
  const folderCounts = new Map<string, number>();
  for (const project of list) {
    for (const folder of folderPath(project.folderId)) folderCounts.set(folder.id, (folderCounts.get(folder.id) ?? 0) + 1);
  }

  function toggleFolder(id: string) {
    setExpandedFolders((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function folderTree(parentId: string | null) {
    return <>
      {folders.filter((folder) => folder.parentId === parentId).map((folder) => {
        const expanded = expandedFolders.has(folder.id);
        const hasChildren = folders.some((item) => item.parentId === folder.id) || list.some((project) => project.folderId === folder.id);
        return <li key={folder.id}>
          <div className="dashboard-tree-row">
            {hasChildren ? <button type="button" className="dashboard-tree-toggle" aria-expanded={expanded}
              aria-label={`${expanded ? "Collapse" : "Expand"} ${folder.name}`} onClick={() => toggleFolder(folder.id)}>
              {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button> : <span className="dashboard-tree-spacer" />}
            <button type="button" className="dashboard-tree-item" aria-current={folderId === folder.id && tab === "projects" ? "location" : undefined}
              onClick={() => openFolder(folder.id)}>
              <FolderMark emoji={folder.emoji} /><span className="truncate">{folder.name}</span>
              <span className="folder-count">{folderCounts.get(folder.id) ?? 0}</span>
            </button>
          </div>
          {expanded && hasChildren && <ul>{folderTree(folder.id)}</ul>}
        </li>;
      })}
      {list.filter((project) => project.folderId === parentId).map((project) => (
        <li key={project.id}><Link className="dashboard-tree-item dashboard-tree-project" href={`/projects/${encodeURIComponent(project.id)}`}>
          <Film size={14} aria-hidden="true" /><span className="truncate">{project.name}</span>
        </Link></li>
      ))}
    </>;
  }

  async function importBoard(file: File) {
    create.reset();
    try {
      if (file.size > 32 * 1024 * 1024) throw new Error("Choose a Frameby JSON file under 32 MB.");
      const parsed = JSON.parse(await file.text());
      const board = parsed?.project ?? parsed;
      if (!Array.isArray(board?.nodes)) throw new Error("Choose a Frameby storyboard JSON file.");
      setDraft({ name: typeof board.name === "string" ? board.name.slice(0, 90) : "Imported storyboard", imported: board, folderId });
    } catch (error) {
      setImportError(error instanceof Error ? error.message : "Could not read the storyboard.");
    }
  }
  const [importError, setImportError] = useState("");
  const folderOptions = (excluded?: string) => <>
    <option value="">All projects</option>
    {folders.filter((folder) => !excluded || !folderPath(folder.id).some((part) => part.id === excluded)).map((folder) =>
      <option key={folder.id} value={folder.id}>{folderPath(folder.id).map((part) => part.name).join(" / ")}</option>)}
  </>;
  const projectFields = () => <>
    <label>Project name<input required maxLength={90} value={draft?.name ?? ""} disabled={create.isPending}
      onChange={(event) => setDraft((current) => current && ({ ...current, name: event.target.value }))} /></label>
    <label>Destination folder<select value={draft?.folderId ?? ""} disabled={create.isPending}
      onChange={(event) => setDraft((current) => current && ({ ...current, folderId: event.target.value || null }))}>
      {folderOptions()}
    </select></label>
    {create.error && <p className="account-error" role="alert">{create.error.message}</p>}
  </>;

  const latest = !folderId && !search.trim() && filter === "all" ? list[0] : undefined;
  const term = search.trim().toLowerCase();
  const matches = list.filter((project) => {
    if ((project.folderId !== folderId) || !project.name.toLowerCase().includes(term)) return false;
    if (filter === "with-cover") return Boolean(project.cover);
    if (filter === "without-cover") return !project.cover;
    if (filter === "with-shots") return project.hasShots;
    return true;
  }).sort((left, right) => {
    if (sort === "name") return left.name.localeCompare(right.name);
    if (sort === "shots") return right.shotCount - left.shotCount;
    if (sort === "oldest") return Date.parse(left.updatedAt) - Date.parse(right.updatedAt);
    return Date.parse(right.updatedAt) - Date.parse(left.updatedAt);
  });

  return (
    <div className="dashboard">
      <aside className="dashboard-sidebar" aria-label="Workspace sidebar">
        <div className="dashboard-sidebar-head">
        <Link href="/projects" className="brand" aria-label="Frameby dashboard" onClick={() => openFolder(null)}>
          <FramebyLogo className="brandmark" /><FramebyWordmark className="dashboard-sidebar-label" />
        </Link>
          <WorkspaceAccount avatar />
        </div>
        <Button variant="default" className="dashboard-create" aria-label="New project" title="New project" onClick={() => openCreate()}>
          <Plus size={16} aria-hidden="true" /><span className="dashboard-sidebar-label">New project</span>
        </Button>
        <nav className="dashboard-nav" aria-label="Workspace views">
          <div className="dashboard-tree-section">
            <button type="button" aria-label="Projects" title="Projects" aria-pressed={tab === "projects" && !folderId} onClick={() => openFolder(null)}><FolderMark /><span className="dashboard-sidebar-label">Projects</span></button>
            <button type="button" className="dashboard-tree-toggle" aria-label={showProjects ? "Collapse projects" : "Expand projects"} aria-expanded={showProjects} onClick={() => setShowProjects(!showProjects)}>{showProjects ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</button>
          </div>
          {showProjects && (folders.length > 0 || list.length > 0) && <div role="group" className="dashboard-folder-tree" aria-label="Project folders"><ul>{folderTree(null)}</ul></div>}
          <div className="dashboard-tree-section">
            <button type="button" aria-label="Templates" title="Templates" aria-pressed={tab === "templates"} onClick={() => { setTab("templates"); setShowTemplates(true); }}><LayoutTemplate size={17} aria-hidden="true" /><span className="dashboard-sidebar-label">Templates</span></button>
            <button type="button" className="dashboard-tree-toggle" aria-label={showTemplates ? "Collapse templates" : "Expand templates"} aria-expanded={showTemplates} onClick={() => setShowTemplates(!showTemplates)}>{showTemplates ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</button>
          </div>
          {showTemplates && <div role="group" className="dashboard-folder-tree" aria-label="Starter templates"><ul>
            {templates.map((template) => <li key={template.id}><button type="button" className="dashboard-tree-item dashboard-tree-project" onClick={() => viewTemplate(template.id)}><LayoutTemplate size={14} aria-hidden="true" /><span className="truncate">{template.name}</span></button></li>)}
          </ul></div>}
          <Link href="/docs" className="dashboard-tree-item dashboard-docs-link" title="Documentation"><BookOpen size={14} aria-hidden="true" /><span className="dashboard-sidebar-label">Docs</span></Link>
        </nav>
        <div className="dashboard-sidebar-footer">
          <DashboardCredits />

        </div>
      </aside>
      <main className="dashboard-main">
        {tab === "projects" && <>
          {latest && <div className="dashboard-resume">
            <span className="truncate">Continue editing <strong>{latest.name}</strong></span>
            <Button asChild variant="outline"><Link href={`/projects/${encodeURIComponent(latest.id)}`} aria-label={`Continue editing ${latest.name}`}>
              Open project <ArrowRight size={14} aria-hidden="true" />
            </Link></Button>
          </div>}
          <section className="dashboard-section" aria-labelledby="dashboard-projects">
            <div className="dashboard-section-head">
                <div className="dashboard-view-switch" role="group" aria-label="Project view">
                  <button type="button" title="Cards" aria-label="Cards" aria-pressed={projectView === "cards"} onClick={() => setProjectView("cards")}><Grid2X2 size={15} /></button>
                  <button type="button" title="Folder list" aria-label="Folder list" aria-pressed={projectView === "list"} onClick={() => setProjectView("list")}><List size={16} /></button>
                </div>
              <h2 id="dashboard-projects">{breadcrumbs.at(-1)?.name ?? "Projects"}</h2>
              <div className="dashboard-project-tools">
                <label className="dashboard-search"><Search size={15} aria-hidden="true" /><input type="search" aria-label="Find a project" placeholder="Find a project" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
                <ProjectOptions label="Filter projects" icon={<ListFilter size={16} />} value={filter} onChange={setFilter}
                  options={[["all", "All projects"], ["with-cover", "With a cover"], ["without-cover", "Without a cover"], ["with-shots", "With shots"]]} />
                <ProjectOptions label="Sort projects" icon={<ArrowDownUp size={16} />} value={sort} onChange={setSort}
                  options={[["recent", "Recently updated"], ["oldest", "Least recently updated"], ["name", "Name A–Z"], ["shots", "Most shots"]]} />
                <Button type="button" className="dashboard-mobile-folders" aria-expanded={mobileFolders} onClick={() => setMobileFolders(!mobileFolders)}><Folder size={15} /> Folders</Button>
                <ScriptImportDialog open={scriptOpen} onOpenChange={(open) => { create.reset(); setScriptOpen(open); }}
                  initialFolderId={folderId} folderOptions={folderOptions()} saving={create.isPending}
                  saveError={create.error?.message} onCreate={(project, destination) =>
                    create.mutate({ name: project.name, imported: project, folderId: destination })} />
                <Button asChild><label className="dashboard-import">Import JSON<input className="sr-only" type="file" accept=".json,application/json"
                  onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; setImportError(""); if (file) void importBoard(file); }} /></label></Button>
                <Button type="button" onClick={() => openOrganization({ kind: "folder", action: "create", name: "", destination: folderId })}><FolderPlus size={15} /> New folder</Button>
              </div>
            </div>
            {importError && <p className="account-error" role="alert">{importError}</p>}
            {mobileFolders && <nav className="dashboard-mobile-tree" aria-label="Project folders">
              <button type="button" onClick={() => openFolder(null)}>All projects</button><ul>{folderTree(null)}</ul>
            </nav>}
            {breadcrumbs.length > 0 && <nav className="dashboard-folder-path" aria-label="Folder path">
              <button type="button" onClick={() => openFolder(null)}><FolderMark />All projects</button>
              {breadcrumbs.map((folder) => <span key={folder.id}><ChevronRight size={13} aria-hidden="true" />
                {folder.id === folderId ? <strong aria-current="location"><FolderMark emoji={folder.emoji} />{folder.name}</strong>
                  : <button type="button" onClick={() => openFolder(folder.id)}><FolderMark emoji={folder.emoji} />{folder.name}</button>}
              </span>)}
            </nav>}
            {!search.trim() && currentFolders.length > 0 && <div className={`dashboard-folder-list${projectView === "list" ? " folder-rows" : ""}`}>
              {currentFolders.map((folder) => <div className="dashboard-folder-entry" key={folder.id}><Button type="button" onClick={() => openFolder(folder.id)}><FolderMark emoji={folder.emoji} />
                <span>{folder.name}</span><span className="folder-count" aria-label={`${folderCounts.get(folder.id) ?? 0} projects`}>{folderCounts.get(folder.id) ?? 0}</span></Button>
              <ItemActions name={folder.name} actions={["rename", "move", "delete"]} onAction={(action) =>
                openOrganization({ kind: "folder", action, id: folder.id, name: folder.name, emoji: folder.emoji ?? "", destination: folder.parentId })} />
              </div>)}
            </div>}
            {projects.isPending ? <p className="dashboard-state" role="status">Loading projects…</p>
              : projects.isError ? <div className="dashboard-state"><p role="alert">{projects.error.message}</p><Button onClick={() => void projects.refetch()}>Retry</Button></div>
              : matches.length ? <div className={`dashboard-project-grid${projectView === "list" ? " project-rows" : ""}`}>
                {matches.map((project) => (
                  <article className="dashboard-project-card" key={project.id}>
                    <Link className="dashboard-project-link" href={`/projects/${encodeURIComponent(project.id)}`}>
                    <Cover src={project.cover} />
                    <div className="dashboard-project-info">
                      <h3 className="truncate">{project.name}</h3>
                      <p>{project.shotCount} {project.shotCount === 1 ? "shot" : "shots"} · {dateFormatter.format(new Date(project.updatedAt))}</p>
                    </div>
                    </Link>
                    <ItemActions name={project.name} actions={["rename", "duplicate", "template", "move", "delete"]} onAction={(action) =>
                      openOrganization({ kind: "project", action, id: project.id, name: project.name, destination: project.folderId, keepReferences: true, clearShotRenders: true })} />
                  </article>
                ))}
              </div>
              : <div className="dashboard-state dashboard-empty-projects">
                <FolderOpen size={20} aria-hidden="true" />
                {term || filter !== "all" ? "No projects match your search or filter." : folderId ? "No projects in this folder yet." : "Create a blank project or start from a template."}
                {(term || filter !== "all") && <Button onClick={() => { setSearch(""); setFilter("all"); }}>Clear filters</Button>}
              </div>}
          </section>
          <section className="dashboard-section dashboard-starters" aria-labelledby="dashboard-starters">
            <div className="dashboard-section-head">
              <h2 id="dashboard-starters">Start with a template</h2>
              <button type="button" className="dashboard-browse" onClick={() => setTab("templates")}>
                Browse starter templates<ChevronRight size={14} aria-hidden="true" />
              </button>
            </div>
            <div className="dashboard-starter-grid">
              {templates.map((item) => {
                return <button key={item.id} type="button" className={`dashboard-starter dashboard-starter-${item.id}`} onClick={() => viewTemplate(item.id)}>
                  <Cover src={item.cover} template={item.id} />
                  <span className="dashboard-starter-name"><strong>{item.name}</strong><small>{item.category}</small></span>
                  <ChevronRight size={15} aria-hidden="true" />
                </button>;
              })}
            </div>
            {customTemplates.length > 0 && (
              <>
                <div className="dashboard-section-head" style={{ marginTop: 22 }}>
                  <h2 id="dashboard-my-templates">My Templates</h2>
                  <span className="tiny">{customTemplates.length} saved</span>
                </div>
                <div className="dashboard-starter-grid">
                  {customTemplates.map((item) => (
                    <button key={item.id} type="button" className="dashboard-starter" onClick={() => viewCustomTemplate(item)}>
                      <Cover src={item.cover} />
                      <span className="dashboard-starter-name"><strong>{item.name}</strong><small>{item.category}</small></span>
                      <ChevronRight size={15} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        </>}
        {tab === "templates" && <section className="dashboard-section" aria-labelledby="dashboard-templates">
          {customTemplates.length > 0 && (
            <>
              <div className="dashboard-section-head">
                <h1 id="dashboard-my-templates-tab">My Templates</h1>
              </div>
              <div className="dashboard-grid" style={{ marginBottom: 28 }}>
                {customTemplates.map((item) => (
                  <article className="dashboard-card" key={item.id}>
                    <Cover src={item.cover} />
                    <div className="dashboard-card-body">
                      <h2>{item.name}</h2>
                      <p>{item.description}</p>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <Button className="dashboard-template-action" onClick={() => viewCustomTemplate(item)}>Use template <ArrowRight size={14} aria-hidden="true" /></Button>
                        <Button type="button" variant="ghost" aria-label={`Delete ${item.name}`} onClick={() => deleteCustomTemplate.mutate(item.id)}><Trash2 size={14} /></Button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
          <div className="dashboard-section-head">
            <h1 id="dashboard-templates">Starter Templates</h1>
          </div>
          <div className="dashboard-grid">
            {templates.map((item) => (
              <article className="dashboard-card" key={item.id}>
                <Cover src={item.cover} template={item.id} />
                <div className="dashboard-card-body">
                  <h2>{item.name}</h2>
                  <p>{item.description}</p>
                  <Button className="dashboard-template-action" onClick={() => viewTemplate(item.id)}>View template <ArrowRight size={14} aria-hidden="true" /></Button>
                </div>
              </article>
            ))}
          </div>
        </section>}
      </main>
      <Dialog open={preview !== null} onOpenChange={(open) => { if (!open && !create.isPending) { setPreview(null); setDraft(null); } }}>
        <DialogContent className="dashboard-dialog dashboard-template-preview" closeLabel="Close template preview">
          <DialogTitle className="account-title">{preview?.board.name}</DialogTitle>
          <DialogDescription className="hint">{preview?.description ?? templates.find((item) => item.id === preview?.id)?.description}</DialogDescription>
          {preview && <TemplateCanvas board={preview.board} />}
          <form className="account-form dashboard-template-form" onSubmit={submit}>
            {projectFields()}
            <Button variant="default" disabled={!draft?.name.trim() || create.isPending}>{create.isPending ? "Creating…" : "Use template"}</Button>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={organization !== null} onOpenChange={(open) => { if (!open && !organize.isPending) setOrganization(null); }}>
        <DialogContent className="dashboard-dialog dashboard-create-dialog" closeLabel="Close folder dialog">
          <DialogTitle className="account-title">{organization ? actionTitle(organization) : ""}</DialogTitle>
          <DialogDescription className="hint">{organization?.action === "create" ? `Create a folder in ${breadcrumbs.at(-1)?.name ?? "All projects"}.`
            : organization?.action === "delete" && organization.kind === "folder" ? `Delete ${organization.name}? Its contents will move to the parent folder.`
            : organization?.name}</DialogDescription>
          <form className="account-form" onSubmit={(event) => { event.preventDefault(); if (organization && !organize.isPending) organize.mutate(organization); }}>
            {organization && ["create", "rename", "template"].includes(organization.action) && <label>{organization.action === "template" ? "Template name" : "Name"}<input required maxLength={90} value={organization.name}
              onChange={(event) => setOrganization({ ...organization, name: event.target.value })} /></label>}
            {organization?.action === "template" && (
              <div style={{ display: "grid", gap: 8 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input type="checkbox" checked={organization.keepReferences !== false} onChange={(e) => setOrganization({ ...organization, keepReferences: e.target.checked })} />
                  <span>Keep reference nodes and wire roles</span>
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <input type="checkbox" checked={organization.clearShotRenders !== false} onChange={(e) => setOrganization({ ...organization, clearShotRenders: e.target.checked })} />
                  <span>Clear generated shot renders (keep clean empty shot slots)</span>
                </label>
              </div>
            )}
            {organization?.kind === "folder" && ["create", "rename"].includes(organization.action) && <fieldset className="dashboard-emoji-picker">
              <legend>Folder icon</legend>
              {[["", "Default folder"], ["🎬", "Clapperboard"], ["🎨", "Art palette"], ["🌱", "Seedling"], ["✨", "Sparkles"], ["📚", "Books"], ["📦", "Box"], ["💡", "Idea"]].map(([emoji, label]) => (
                <button key={label} type="button" title={label} aria-label={label} aria-pressed={(organization.emoji ?? "") === emoji}
                  onClick={() => setOrganization({ ...organization, emoji })}>{emoji || <Folder size={17} />}</button>
              ))}
            </fieldset>}
            {organization?.action === "move" && <label>Destination folder<select value={organization.destination ?? ""} onChange={(event) => setOrganization({ ...organization, destination: event.target.value || null })}>
              {folderOptions(organization.kind === "folder" ? organization.id : undefined)}
            </select></label>}
            {organize.error && <p className="account-error" role="alert">{organize.error.message}</p>}
            <div className="account-actions"><Button variant="default" disabled={organize.isPending}>
              {organization ? actionTitle(organization) : ""}
            </Button></div>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={draft !== null && preview === null} onOpenChange={(open) => { if (!open && !create.isPending) setDraft(null); }}>
        <DialogContent className="dashboard-dialog dashboard-create-dialog" closeLabel="Close new project">
          <DialogTitle className="account-title">{draft?.imported ? "Import project" : "New project"}</DialogTitle>
          <DialogDescription className="hint">Name the project and choose where to save it.</DialogDescription>
          <form className="account-form" onSubmit={submit}>
            {projectFields()}
            <div className="account-actions"><Button variant="default" disabled={!draft?.name.trim() || create.isPending}>{create.isPending ? "Saving…" : draft?.imported ? "Import project" : "Create project"}</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Cover({ src, template }: { src: string | null; template?: TemplateId }) {
  const safe = src && ((src.startsWith("/storyboard/") || /^\/api\/media\/asset_[a-f0-9]+$/i.test(src)) || /^(https:\/\/|data:image\/(?:png|jpeg|webp|gif|avif|svg\+xml)[;,])/i.test(src));
  return (
    <div className={`dashboard-cover${template ? ` dashboard-cover-${template}` : ""}`} aria-hidden="true">
      {safe
        // Imported and generated artwork can be stored as data URLs.
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={src!} alt="" loading="lazy" />
        : template ? <TemplateDiagram template={template} /> : <Film size={27} />}
    </div>
  );
}


function TemplateDiagram({ template }: { template: TemplateId }) {
  const product = template === "product";
  const shots = product ? ["Reveal", "Detail", "Hero shot"] : ["Establish", "Reaction", "New angle"];

  return (
    <div className="dashboard-template-diagram">
      <span className="dashboard-template-reference">{product ? "Product reference" : "Identity reference"}</span>
      <span className="dashboard-template-connector" />
      <div className="dashboard-template-shots">
        {shots.map((shot) => <span key={shot}>{shot}</span>)}
      </div>
    </div>
  );
}

function ProjectOptions({ label, icon, value, onChange, options }: {
  label: string; icon: React.ReactNode; value: string;
  onChange: (value: string) => void; options: [string, string][];
}) {
  return <Popover>
    <PopoverTrigger asChild>
      <Button type="button" variant="ghost" aria-label={label} title={label} data-active={value !== options[0]?.[0]}>{icon}</Button>
    </PopoverTrigger>
    <PopoverContent menu className="dashboard-options" align="end" aria-label={label}>
      <div role="group" aria-label={label}>
        {options.map(([id, text]) => <PopoverClose key={id} asChild>
          <button type="button" aria-pressed={id === value} onClick={() => onChange(id)}>{text}</button>
        </PopoverClose>)}
      </div>
    </PopoverContent>
  </Popover>;
}

function actionTitle({ action, kind }: Organization) {
  if (action === "template") return "Save as template";
  return `${{ create: "New", rename: "Rename", move: "Move", duplicate: "Duplicate", delete: "Delete" }[action]} ${kind}`;
}

function ItemActions({ name, actions, onAction }: {
  name: string; actions: Organization["action"][]; onAction: (action: Organization["action"]) => void;
}) {
  return <Popover>
    <PopoverTrigger asChild><Button className="dashboard-item-actions" variant="ghost" aria-label={`Actions for ${name}`}><Ellipsis size={16} /></Button></PopoverTrigger>
    <PopoverContent menu className="dashboard-options" align="end">
      <div role="group" aria-label={`Actions for ${name}`}>
        {actions.map((action) => <PopoverClose key={action} asChild><button type="button" onClick={() => onAction(action)}>
          {action === "template" ? <><BookmarkPlus size={14} style={{ marginRight: 6 }} />Save as template</> : { create: "New", rename: "Rename", move: "Move to folder", duplicate: "Duplicate", delete: "Delete" }[action]}
        </button></PopoverClose>)}
      </div>
    </PopoverContent>
  </Popover>;
}

function DashboardCredits() {
  const client = useQueryClient();
  useEffect(() => {
    const refresh = () => { void client.invalidateQueries({ queryKey: ["dashboard-credits"] }); };
    window.addEventListener("frameby-auth-change", refresh);
    return () => window.removeEventListener("frameby-auth-change", refresh);
  }, [client]);
  const credits = useQuery({
    queryKey: ["dashboard-credits"],
    queryFn: async ({ signal }) => {
      const config = await fetch("/api/openrouter", { signal }).then((response) => response.json());
      if (!config.available) return config.mockAvailable ? { label: "Mock render mode" } : null;
      const response = await fetch("/api/openrouter?path=%2Fapi%2Fv1%2Fkey", { signal });
      if (!response.ok) return null;
      const { data } = await response.json();
      if (typeof data?.limit_remaining === "number" && typeof data.limit === "number" && data.limit > 0) {
        return { label: `$${data.limit_remaining.toFixed(2)} of $${data.limit.toFixed(2)} left`, remaining: Math.max(0, Math.min(data.limit_remaining, data.limit)), limit: data.limit };
      }
      return null;
    },
    retry: false,
    staleTime: 30_000,
  });
  if (!credits.data) return null;
  return <div className="dashboard-credits">
    <span className="dashboard-credit-title"><Wallet size={15} aria-hidden="true" />{credits.data.label}</span>
    {credits.data.limit != null && <progress className="dashboard-credit-progress" aria-label="Remaining AI key budget" max={credits.data.limit} value={credits.data.remaining} />}
  </div>;
}

function FolderMark({ emoji }: { emoji?: string | null }) {
  return emoji ? <span aria-hidden="true">{emoji}</span> : <Folder className="dashboard-folder-icon" size={16} aria-hidden="true" />;
}
