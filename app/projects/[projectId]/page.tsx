import { Suspense } from "react";
import { StoryboardStudio } from "@/components/storyboard-studio";

async function ProjectEditor({ params }: Pick<PageProps<"/projects/[projectId]">, "params">) {
  const { projectId } = await params;
  return <StoryboardStudio projectId={projectId} />;
}

export default function ProjectPage({ params }: PageProps<"/projects/[projectId]">) {
  return (
    <Suspense fallback={<main className="p-6" role="status">Opening project…</main>}>
      <ProjectEditor params={params} />
    </Suspense>
  );
}
