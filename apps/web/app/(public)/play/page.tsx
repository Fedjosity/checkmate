import { Suspense } from "react";
import { PlayHub } from "@/components/play/PlayHub";

export default function PlayPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#161920]" />}>
      <PlayHub />
    </Suspense>
  );
}
