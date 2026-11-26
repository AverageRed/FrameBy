import { FramebyLogo } from "@/components/frameby-logo";
import { WorkspaceLogin } from "@/components/workspace-account";
import "@/components/storyboard.css";

export default function LoginPage() {
  return <main className="account-dialog">
    <FramebyLogo />
    <h1 className="account-title">Sign in to Frameby</h1>
    <WorkspaceLogin />
  </main>;
}
