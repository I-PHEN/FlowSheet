/**
 * Flowsheet home — command-first launchpad, your saved plants, curriculum Bento grid,
 * and Orion's live 3D showcase + pre-recorded voice briefing.
 */

import { C } from '@/lib/design/tokens';
import { AmbientBackground } from '@/components/ui/ambient-background';
import { TopBar } from '@/components/home/TopBar';
import { HomeLaunchpad } from '@/components/home/HomeLaunchpad';
import { ProjectsGrid } from '@/components/home/ProjectsGrid';
import { CurriculumBento } from '@/components/home/CurriculumBento';
import { OrionShowcase } from '@/components/home/OrionShowcase';

export default function Home() {
  return (
    <div
      className="relative flex min-h-dvh flex-col"
      style={{ backgroundColor: C.bgBase, color: C.textPrimary }}
    >
      <AmbientBackground />
      <TopBar />

      <main className="relative z-10 mx-auto w-full max-w-[1240px] flex-1 px-4 pb-16 sm:px-6">
        <HomeLaunchpad />
        <ProjectsGrid />
        <CurriculumBento />
        <OrionShowcase />
      </main>
    </div>
  );
}
