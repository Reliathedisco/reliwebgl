"use client";

import dynamic from "next/dynamic";
import { useStageTimeline } from "@/hooks/use-stage-timeline";
import { SmoothScroll } from "@/components/motion/smooth-scroll";
import { Cta } from "@/components/ui/cta";
import { Mark } from "@/components/ui/mark";
import { Hearts } from "@/components/ui/hearts";
import { Ground } from "@/components/ui/ground";
import { Preloader } from "@/components/ui/preloader";
import { Hero } from "@/components/sections/hero";
import { Epilogue } from "@/components/sections/epilogue";
import { GlassType } from "@/components/type/glass-type";

// One heavy canvas, and it never renders on the server.
const Stage = dynamic(
  () => import("@/components/scene/stage").then((m) => m.Stage),
  { ssr: false },
);

export default function Page() {
  useStageTimeline();

  return (
    <>
      <SmoothScroll />
      <Preloader />
      <Stage />
      <Ground />
      <Mark />
      <Hearts />
      <Cta />

      {/*
        Two things only: the opening, and the writing that arrives over the
        scene it leaves behind. There is no page after the opening — the bee
        and the flower stay, and the copy comes and goes on top of them.
      */}
      <main id="top" className="relative z-40">
        <Hero />
        <Epilogue />
      </main>
      <GlassType />

      <div className="grain" aria-hidden />
    </>
  );
}
