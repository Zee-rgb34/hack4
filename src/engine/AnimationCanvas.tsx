import React, { useEffect, useRef, useState } from 'react';
import type { VisualScene } from '../types/lesson.ts';
import { drawBackgroundGrid, type HitRegion } from './canvasHelpers.ts';
import {
  initParticles,
  renderMathScene,
  renderParticlesScene,
  type SimParticle,
} from './renderers/particlesAndMath.ts';
import {
  renderCircuitEnergyScene,
  renderOrbitalScene,
  renderProcessFlowScene,
} from './renderers/flowOrbitalCircuit.ts';
import {
  renderAnatomyDiagramScene,
  renderNetworkCsScene,
  renderTimelineScene,
} from './renderers/networkTimelineAnatomy.ts';

interface AnimationCanvasProps {
  scene: VisualScene;
  isPlaying: boolean;
  progress: number; // 0..1
  playbackSpeed: number;
  audioElement: HTMLAudioElement | null;
  interactiveParams: Record<string, number>;
  selectedRegionId: string | null;
  onSelectRegion: (region: { id: string; label: string; detail: string } | null) => void;
  className?: string;
}

export const AnimationCanvas: React.FC<AnimationCanvasProps> = ({
  scene,
  isPlaying,
  progress,
  playbackSpeed,
  audioElement,
  interactiveParams,
  selectedRegionId,
  onSelectRegion,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ width: 760, height: 440 });
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const particlesRef = useRef<{ sceneId: string; width: number; height: number; list: SimParticle[] } | null>(null);
  const hitRegionsRef = useRef<HitRegion[]>([]);
  const timeRef = useRef<number>(0);
  const previousMediaTimeRef = useRef(0);
  const previousFrameTimeRef = useRef(performance.now());

  // Keep latest props in refs so the renderer reads the media clock without restarting its loop.
  const latestRef = useRef({
    scene,
    isPlaying,
    progress,
    playbackSpeed,
    audioElement,
    interactiveParams,
    selectedRegionId,
    size,
  });
  latestRef.current = {
    scene,
    isPlaying,
    progress,
    playbackSpeed,
    audioElement,
    interactiveParams,
    selectedRegionId,
    size,
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(300, Math.floor(entry.contentRect.width));
        const h = Math.max(260, Math.floor(entry.contentRect.height));
        setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let rafId = 0;

    const frame = (now: number) => {
      const frameDelta = Math.min(0.05, Math.max(0, (now - previousFrameTimeRef.current) / 1000));
      previousFrameTimeRef.current = now;
      const {
        scene: curScene,
        isPlaying: fallbackPlaying,
        progress: fallbackProgress,
        playbackSpeed: fallbackSpeed,
        audioElement: audio,
        interactiveParams: params,
        selectedRegionId: selId,
        size: dims,
      } = latestRef.current;

      const mediaTime = audio && Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
      const playing = audio
        ? !audio.paused && !audio.ended
        : fallbackPlaying;
      const curProgress =
        audio && Number.isFinite(audio.duration) && audio.duration > 0
          ? Math.max(0, Math.min(1, mediaTime / audio.duration))
          : fallbackProgress;
      const mediaDelta = Math.max(0, mediaTime - previousMediaTimeRef.current);
      const simulationDelta = audio
        ? playing
          ? Math.min(0.05, mediaDelta)
          : 0
        : playing
          ? frameDelta * fallbackSpeed
          : 0;
      previousMediaTimeRef.current = mediaTime;
      if (audio) {
        timeRef.current = mediaTime;
      } else if (playing) {
        timeRef.current += frameDelta * fallbackSpeed;
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.floor(dims.width * dpr);
        const targetH = Math.floor(dims.height * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          drawBackgroundGrid(ctx, dims.width, dims.height);

          let hits: HitRegion[] = [];
          const t = timeRef.current;

          if (curScene.componentType === 'particles' && curScene.particles) {
            const padX = Math.max(32, dims.width * 0.1);
            const padTop = 58;
            const padBottom = curScene.particles.showHeatSource ? 76 : 56;
            const boxW = dims.width - padX * 2;
            const boxH = dims.height - padTop - padBottom;

            if (
              !particlesRef.current ||
              particlesRef.current.sceneId !== curScene.id ||
              Math.abs(particlesRef.current.width - dims.width) > 20 ||
              Math.abs(particlesRef.current.height - dims.height) > 20
            ) {
              particlesRef.current = {
                sceneId: curScene.id,
                width: dims.width,
                height: dims.height,
                list: initParticles(curScene.particles, padX, padTop, boxW, boxH),
              };
            }
            hits = renderParticlesScene(
              ctx,
              dims.width,
              dims.height,
              curScene.particles,
              params,
              t,
              simulationDelta,
              particlesRef.current.list,
              playing
            );
          } else if (curScene.componentType === 'math' && curScene.math) {
            hits = renderMathScene(ctx, dims.width, dims.height, curScene.math, params, curProgress, t);
          } else if (curScene.componentType === 'process_flow' && curScene.processFlow) {
            hits = renderProcessFlowScene(
              ctx,
              dims.width,
              dims.height,
              curScene.processFlow,
              params,
              curProgress,
              t,
              selId
            );
          } else if (curScene.componentType === 'orbital_astronomy' && curScene.orbital) {
            hits = renderOrbitalScene(ctx, dims.width, dims.height, curScene.orbital, params, t);
          } else if (curScene.componentType === 'circuit_energy' && curScene.circuitEnergy) {
            hits = renderCircuitEnergyScene(
              ctx,
              dims.width,
              dims.height,
              curScene.circuitEnergy,
              params,
              t
            );
          } else if (curScene.componentType === 'network_cs' && curScene.networkCs) {
            hits = renderNetworkCsScene(
              ctx,
              dims.width,
              dims.height,
              curScene.networkCs,
              params,
              curProgress,
              t,
              selId
            );
          } else if (curScene.componentType === 'timeline' && curScene.timeline) {
            hits = renderTimelineScene(ctx, dims.width, dims.height, curScene.timeline, curProgress);
          } else if (curScene.componentType === 'anatomy_diagram' && curScene.anatomyDiagram) {
            hits = renderAnatomyDiagramScene(
              ctx,
              dims.width,
              dims.height,
              curScene.anatomyDiagram,
              params,
              t,
              selId
            );
          }

          hitRegionsRef.current = hits;
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const findHit = (clientX: number, clientY: number): HitRegion | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    for (const region of hitRegionsRef.current) {
      if (Math.hypot(x - region.x, y - region.y) <= region.radius) {
        return region;
      }
    }
    return null;
  };

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = findHit(e.clientX, e.clientY);
    if (hit) {
      onSelectRegion({ id: hit.id, label: hit.label, detail: hit.detail });
    } else {
      onSelectRegion(null);
    }
  };

  const handleMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = findHit(e.clientX, e.clientY);
    setHoveredId(hit ? hit.id : null);
  };

  return (
    <div ref={containerRef} className={`relative w-full h-full overflow-hidden ${className}`}>
      <canvas
        ref={canvasRef}
        onClick={handleClick}
        onMouseMove={handleMove}
        onMouseLeave={() => setHoveredId(null)}
        style={{ width: size.width, height: size.height }}
        className={`block w-full h-full ${hoveredId ? 'cursor-pointer' : 'cursor-default'}`}
        aria-label={`Animated visualization for ${scene.title}`}
      />
    </div>
  );
};
