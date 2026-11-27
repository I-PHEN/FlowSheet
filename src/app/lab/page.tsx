import { Suspense } from 'react';
import { DistillationLabArena } from '@/components/lab/DistillationLabArena';
import { StageLoader } from '@/components/three/StageLoader';

export default function LabPage() {
  return (
    <Suspense fallback={<StageLoader visible label="Loading ProcessX Lab..." />}>
      <DistillationLabArena />
    </Suspense>
  );
}
