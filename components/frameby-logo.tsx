import Image from "next/image";

export function FramebyLogo({ className }: { className?: string }) {
  return <Image src="/logo-polished.svg" alt="" width={28} height={28} className={className} unoptimized />;
}

export function FramebyWordmark({ className }: { className?: string }) {
  return (
    <span
      className={className}
      style={{
        fontFamily: 'Georgia, "Times New Roman", serif',
        fontSize: "1.5em",
        fontWeight: 700,
        letterSpacing: "-0.04em",
        lineHeight: 1.15,
        whiteSpace: "nowrap",
      }}
    >
      Frame<span style={{ color: "#d9b6ed" }}>by</span>
    </span>
  );
}
