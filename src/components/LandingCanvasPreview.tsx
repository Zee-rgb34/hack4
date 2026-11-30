import { memo, useEffect, useState } from 'react';
import { AnimationCanvas } from '../engine/AnimationCanvas.tsx';
import type { VisualScene } from '../types/lesson.ts';

interface LandingCanvasPreviewProps {
  scene: VisualScene;
}

export const LandingCanvasPreview = memo(function LandingCanvasPreview({
  scene,
}: LandingCanvasPreviewProps) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let frameId = 0;
    let lastFrame = performance.now();
    let lastUpdate = lastFrame;
    let accumulated = 0;
    setProgress(0);

    const tick = (now: number) => {
      const elapsed = (now - lastFrame) / 1000;
      lastFrame = now;
      accumulated += elapsed;
      if (now - lastUpdate >= 1000 / 24) {
        lastUpdate = now;
        setProgress((value) => (value + accumulated / 8) % 1);
        accumulated = 0;
      }
      frameId = requestAnimationFrame(tick);
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [scene]);

  return (
    <AnimationCanvas
      scene={scene}
      isPlaying={true}
      progress={progress}
      playbackSpeed={1}
      audioElement={null}
      interactiveParams={{}}
      selectedRegionId={null}
      onSelectRegion={() => {}}
    />
  );
});
