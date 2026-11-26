import { Suspense } from "react";
import { ClientReviewPage } from "@/components/client-review-page";

async function ReviewContent({ params }: { params: Promise<{ shareToken: string }> }) {
  const { shareToken } = await params;
  return <ClientReviewPage shareToken={shareToken} />;
}

export default function ReviewPage({
  params,
}: {
  params: Promise<{ shareToken: string }>;
}) {
  return (
    <Suspense fallback={<main className="p-6" role="status">Loading client review…</main>}>
      <ReviewContent params={params} />
    </Suspense>
  );
}
