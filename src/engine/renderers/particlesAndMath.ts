import type { MathConfig, ParticlesConfig } from '../../types/lesson.ts';
import {
  drawArrowHead,
  easeInOutCubic,
  easeOutCubic,
  roundRectPath,
  type HitRegion,
} from '../canvasHelpers.ts';

export interface SimParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  baseX: number;
  baseY: number;
  radius: number;
  color: string;
  symbol: string;
  behavior: 'free' | 'lattice' | 'flow_right' | 'orbit_center';
}

export function initParticles(
  config: ParticlesConfig,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): SimParticle[] {
  const result: SimParticle[] = [];
  const totalCount = config.species.reduce((acc, s) => acc + s.count, 0);
  const cols = Math.max(4, Math.ceil(Math.sqrt(totalCount * (boxW / Math.max(1, boxH)))));
  const rows = Math.max(2, Math.ceil(totalCount / cols));

  let globalIdx = 0;
  for (const sp of config.species) {
    for (let i = 0; i < sp.count; i++) {
      const col = globalIdx % cols;
      const row = Math.floor(globalIdx / cols);
      const cellW = (boxW - 48) / cols;
      const cellH = (boxH - 48) / rows;
      const bx = boxX + 24 + cellW * (col + 0.5);
      const by = boxY + 24 + cellH * (row + 0.5);

      const angle = ((globalIdx * 137.5) % 360) * (Math.PI / 180);
      // Side separation for diffusion mode
      let px = bx;
      if (config.mode === 'diffusion' && config.hasMembrane) {
        const leftSide = config.species.indexOf(sp) === 0;
        px = leftSide
          ? boxX + 24 + ((i * 37) % Math.max(40, boxW * 0.42))
          : boxX + boxW * 0.55 + ((i * 41) % Math.max(40, boxW * 0.4));
      }

      result.push({
        x: px,
        y: by,
        vx: Math.cos(angle),
        vy: Math.sin(angle),
        baseX: bx,
        baseY: by,
        radius: sp.radius,
        color: sp.color,
        symbol: sp.symbol,
        behavior: sp.behavior ?? 'free',
      });
      globalIdx++;
    }
  }
  return result;
}

export function renderParticlesScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: ParticlesConfig,
  params: Record<string, number>,
  timeSec: number,
  dtSec: number,
  particlesState: SimParticle[],
  isPlaying: boolean
): HitRegion[] {
  const padX = Math.max(32, width * 0.1);
  const padTop = 58;
  const padBottom = config.showHeatSource ? 76 : 56;
  const boxX = padX;
  const boxY = padTop;
  const boxW = width - padX * 2;
  const boxH = height - padTop - padBottom;

  const tempK = params.temperatureK ?? config.temperatureK ?? 300;
  const speedScale = Math.sqrt(Math.max(40, tempK) / 300) * 125;

  // Container frame
  ctx.save();
  roundRectPath(ctx, boxX, boxY, boxW, boxH, 14);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fill();
  ctx.strokeStyle = tempK > 450 ? 'rgba(244, 63, 94, 0.55)' : 'rgba(148, 163, 184, 0.32)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Optional semi-permeable membrane
  if (config.hasMembrane) {
    const midX = boxX + boxW / 2;
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(midX, boxY + 8);
    ctx.lineTo(midX, boxY + boxH - 8);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Semi-permeable Membrane', midX, boxY + 20);
  }

  // Heat source glow at bottom
  if (config.showHeatSource || tempK > 340) {
    const heatIntensity = Math.min(1, Math.max(0.2, (tempK - 180) / 450));
    const heatGrad = ctx.createLinearGradient(0, boxY + boxH - 36, 0, boxY + boxH + 20);
    heatGrad.addColorStop(0, 'rgba(249, 115, 22, 0)');
    heatGrad.addColorStop(1, `rgba(249, 115, 22, ${0.42 * heatIntensity})`);
    ctx.fillStyle = heatGrad;
    roundRectPath(ctx, boxX + 2, boxY + boxH - 36, boxW - 4, 34, 10);
    ctx.fill();

    // Animated thermal waves
    ctx.strokeStyle = `rgba(251, 146, 60, ${0.75 * heatIntensity})`;
    ctx.lineWidth = 2;
    const waveCount = 7;
    for (let i = 0; i < waveCount; i++) {
      const wx = boxX + (boxW / (waveCount + 1)) * (i + 1);
      const phase = timeSec * 4 + i;
      ctx.beginPath();
      for (let wy = 0; wy <= 18; wy += 3) {
        const ox = Math.sin(phase + wy * 0.3) * 3.5;
        if (wy === 0) ctx.moveTo(wx + ox, boxY + boxH + 18 - wy);
        else ctx.lineTo(wx + ox, boxY + boxH + 18 - wy);
      }
      ctx.stroke();
    }
    ctx.fillStyle = '#FB923C';
    ctx.font = '600 11px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Thermal Energy Input', boxX + boxW / 2, boxY + boxH + 34);
  }

  // Update & draw particles
  const effectiveLattice =
    tempK < 220 || (particlesState[0]?.behavior === 'lattice' && tempK < 260);

  if (isPlaying && dtSec > 0) {
    const safeDt = Math.min(dtSec, 0.05);
    for (const p of particlesState) {
      if (effectiveLattice) {
        const vibAmp = Math.max(1.5, (tempK / 220) * 5.5);
        p.x = p.baseX + Math.sin(timeSec * 12 + p.baseY) * vibAmp;
        p.y = p.baseY + Math.cos(timeSec * 11 + p.baseX) * vibAmp;
      } else if (p.behavior === 'flow_right') {
        p.x += speedScale * 0.9 * safeDt;
        p.y += p.vy * speedScale * 0.25 * safeDt;
        if (p.x > boxX + boxW - p.radius) p.x = boxX + p.radius + 4;
        if (p.y < boxY + p.radius + 6 || p.y > boxY + boxH - p.radius - 6) p.vy *= -1;
      } else {
        p.x += p.vx * speedScale * safeDt;
        p.y += p.vy * speedScale * safeDt;
        if (p.x < boxX + p.radius + 6) {
          p.x = boxX + p.radius + 6;
          p.vx = Math.abs(p.vx);
        } else if (p.x > boxX + boxW - p.radius - 6) {
          p.x = boxX + boxW - p.radius - 6;
          p.vx = -Math.abs(p.vx);
        }
        if (p.y < boxY + p.radius + 6) {
          p.y = boxY + p.radius + 6;
          p.vy = Math.abs(p.vy);
        } else if (p.y > boxY + boxH - p.radius - 6) {
          p.y = boxY + boxH - p.radius - 6;
          p.vy = -Math.abs(p.vy);
        }
      }
    }

    // Simple pairwise elastic collision for free particles
    if (!effectiveLattice) {
      for (let i = 0; i < particlesState.length; i++) {
        for (let j = i + 1; j < particlesState.length; j++) {
          const a = particlesState[i];
          const b = particlesState[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const minDist = a.radius + b.radius + 1;
          const distSq = dx * dx + dy * dy;
          if (distSq > 0 && distSq < minDist * minDist) {
            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = (minDist - dist) * 0.5;
            a.x -= nx * overlap;
            a.y -= ny * overlap;
            b.x += nx * overlap;
            b.y += ny * overlap;
            const dvx = a.vx - b.vx;
            const dvy = a.vy - b.vy;
            const dot = dvx * nx + dvy * ny;
            if (dot > 0) {
              a.vx -= dot * nx;
              a.vy -= dot * ny;
              b.vx += dot * nx;
              b.vy += dot * ny;
            }
          }
        }
      }
    }
  }

  // Draw lattice bonds if in solid lattice state
  if (effectiveLattice) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < particlesState.length; i++) {
      for (let j = i + 1; j < particlesState.length; j++) {
        const a = particlesState[i];
        const b = particlesState[j];
        const dx = b.baseX - a.baseX;
        const dy = b.baseY - a.baseY;
        if (dx * dx + dy * dy < 95 * 95) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }
    }
  }

  // Draw particles + velocity trails
  for (const p of particlesState) {
    if (!effectiveLattice && tempK > 240) {
      const trailLen = Math.min(24, (tempK / 300) * 11);
      ctx.strokeStyle = p.color + '55';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * trailLen, p.y - p.vy * trailLen);
      ctx.stroke();
    }

    const g = ctx.createRadialGradient(
      p.x - p.radius * 0.3,
      p.y - p.radius * 0.3,
      1,
      p.x,
      p.y,
      p.radius
    );
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.35, p.color);
    g.addColorStop(1, p.color + 'AA');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();

    if (p.radius >= 8 && p.symbol.length <= 3) {
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 8px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.symbol, p.x, p.y + 0.5);
    }
  }

  // Top telemetry bar inside canvas (clean factual readout)
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 12px "DM Sans", sans-serif';
  ctx.textAlign = 'left';
  const stateLabel =
    tempK < 240 ? 'Low Energy (Vibrating Solid)' : tempK < 400 ? 'Moderate Energy (Flowing)' : 'High Kinetic Energy (Rapid Gas)';
  ctx.fillText(
    `${config.containerLabel ?? 'Molecular System'} · ${stateLabel}`,
    boxX,
    boxY - 14
  );

  ctx.textAlign = 'right';
  ctx.font = '600 12px "IBM Plex Mono", monospace';
  ctx.fillStyle = tempK > 420 ? '#FB7185' : '#38BDF8';
  const approxSpeedMs = Math.round(Math.sqrt(tempK) * 28);
  ctx.fillText(`T = ${Math.round(tempK)} K  |  Avg Speed ~ ${approxSpeedMs} m/s`, boxX + boxW, boxY - 14);

  // Legend & optional reaction equation at bottom
  ctx.textAlign = 'left';
  let lx = boxX;
  for (const sp of config.species) {
    ctx.fillStyle = sp.color;
    ctx.beginPath();
    ctx.arc(lx + 6, height - 18, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 12px "DM Sans", sans-serif';
    ctx.fillText(`${sp.name} (${sp.symbol})`, lx + 16, height - 14);
    lx += ctx.measureText(`${sp.name} (${sp.symbol})`).width + 36;
  }

  if (config.reactionEquation) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#FBBF24';
    ctx.font = '600 13px "IBM Plex Mono", monospace';
    ctx.fillText(config.reactionEquation, boxX + boxW, height - 14);
  }

  ctx.restore();
  return [];
}

export function renderMathScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: MathConfig,
  params: Record<string, number>,
  progress: number,
  timeSec: number
): HitRegion[] {
  ctx.save();
  const mode = config.mode;

  if (mode === 'objects') {
    const leftVal = Math.round(params.leftValue ?? config.leftValue ?? 3);
    const rightVal = Math.round(params.rightValue ?? config.rightValue ?? 2);
    const op = config.operation ?? 'add';
    const c1 = config.objectColor ?? '#38BDF8';
    const c2 = config.secondaryColor ?? '#F59E0B';
    const mergeT = easeInOutCubic(Math.min(1, Math.max(0, (progress - 0.15) / 0.55)));

    let resultVal = leftVal + rightVal;
    let opSymbol = '+';
    if (op === 'subtract') {
      resultVal = Math.max(0, leftVal - rightVal);
      opSymbol = '−';
    } else if (op === 'multiply') {
      resultVal = leftVal * rightVal;
      opSymbol = '×';
    } else if (op === 'divide') {
      resultVal = rightVal > 0 ? Number((leftVal / rightVal).toFixed(2)) : 0;
      opSymbol = '÷';
    }

    // Equation banner at top
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 28px "IBM Plex Mono", monospace';
    ctx.fillText(`${leftVal}  ${opSymbol}  ${rightVal}  =  ${resultVal}`, width / 2, 58);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 13px "DM Sans", sans-serif';
    ctx.fillText(
      op === 'add'
        ? 'Watch the two groups slide together into a single combined total'
        : op === 'subtract'
        ? 'Watch the subtracted objects fade away from the starting group'
        : op === 'multiply'
        ? `${leftVal} groups of ${rightVal} ${config.objectLabel ?? 'objects'}`
        : `Splitting ${leftVal} into ${rightVal} equal groups`,
      width / 2,
      84
    );

    const blockSize = Math.min(34, Math.max(18, width / 26));
    const gap = 8;

    if (op === 'multiply') {
      const groups = Math.min(8, leftVal);
      const perGroup = Math.min(10, rightVal);
      const groupW = perGroup * (blockSize * 0.72 + 4) + 18;
      const cols = Math.min(4, groups);
      const rows = Math.ceil(groups / cols);
      const startX = width / 2 - (cols * (groupW + 14) - 14) / 2;
      const startY = 122;

      for (let g = 0; g < groups; g++) {
        const col = g % cols;
        const row = Math.floor(g / cols);
        const gx = startX + col * (groupW + 14);
        const gy = startY + row * 72;
        const appear = easeOutCubic(Math.max(0, Math.min(1, progress * groups - g * 0.5)));

        ctx.globalAlpha = appear;
        roundRectPath(ctx, gx, gy, groupW, 56, 10);
        ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        for (let i = 0; i < perGroup; i++) {
          ctx.fillStyle = i % 2 === 0 ? c1 : c2;
          ctx.beginPath();
          ctx.arc(gx + 18 + i * (blockSize * 0.72 + 4), gy + 28, blockSize * 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    } else if (op === 'subtract') {
      const total = Math.max(leftVal, 1);
      const cols = Math.min(10, total);
      const startX = width / 2 - (cols * (blockSize + gap) - gap) / 2;
      const startY = height * 0.45;
      for (let i = 0; i < leftVal; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const isRemoved = i >= leftVal - rightVal;
        const alpha = isRemoved ? Math.max(0.15, 1 - mergeT * 0.85) : 1;
        const dy = isRemoved ? mergeT * 36 : 0;
        ctx.globalAlpha = alpha;
        roundRectPath(
          ctx,
          startX + col * (blockSize + gap),
          startY + row * (blockSize + gap) + dy,
          blockSize,
          blockSize,
          7
        );
        ctx.fillStyle = isRemoved ? '#F43F5E' : c1;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else {
      // Addition visual: two groups slide toward center
      const total = leftVal + rightVal;
      const cols = Math.min(12, Math.max(6, total));
      const combinedW = Math.min(total, cols) * (blockSize + gap) - gap;
      const combinedStartX = width / 2 - combinedW / 2;
      const sepOffset = (1 - mergeT) * Math.min(90, width * 0.14);
      const baseY = height * 0.46;

      // Group A
      for (let i = 0; i < leftVal; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = combinedStartX + col * (blockSize + gap) - sepOffset;
        const y = baseY + row * (blockSize + gap);
        roundRectPath(ctx, x, y, blockSize, blockSize, 8);
        ctx.fillStyle = c1;
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.font = '700 12px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(i + 1), x + blockSize / 2, y + blockSize / 2);
      }

      // Group B
      for (let j = 0; j < rightVal; j++) {
        const idx = leftVal + j;
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = combinedStartX + col * (blockSize + gap) + sepOffset;
        const y = baseY + row * (blockSize + gap);
        roundRectPath(ctx, x, y, blockSize, blockSize, 8);
        ctx.fillStyle = c2;
        ctx.fill();
        ctx.fillStyle = '#0F172A';
        ctx.font = '700 12px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(mergeT > 0.6 ? idx + 1 : j + 1), x + blockSize / 2, y + blockSize / 2);
      }

      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '600 13px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        mergeT > 0.75
          ? `Combined Total: ${resultVal} ${config.objectLabel ?? 'Objects'}`
          : `Group A (${leftVal}) + Group B (${rightVal})`,
        width / 2,
        height - 32
      );
    }
  } else if (mode === 'graph') {
    const fn = config.functionType ?? 'quadratic';
    const a = params.coeffA ?? config.coeffA ?? 1;
    const b = params.coeffB ?? config.coeffB ?? 0;
    const c = params.coeffC ?? config.coeffC ?? 0;

    const plotX = 72;
    const plotY = 58;
    const plotW = width - 144;
    const plotH = height - 108;
    const cx = plotX + plotW / 2;
    const cy = plotY + plotH / 2;
    const scaleX = plotW / 12; // -6 to +6
    const scaleY = plotH / 12;

    // Axes
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(plotX, cy);
    ctx.lineTo(plotX + plotW, cy);
    ctx.moveTo(cx, plotY);
    ctx.lineTo(cx, plotY + plotH);
    ctx.stroke();

    // Axis ticks
    ctx.fillStyle = '#64748B';
    ctx.font = '500 10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    for (let x = -5; x <= 5; x++) {
      if (x === 0) continue;
      const px = cx + x * scaleX;
      ctx.beginPath();
      ctx.moveTo(px, cy - 4);
      ctx.lineTo(px, cy + 4);
      ctx.stroke();
      ctx.fillText(String(x), px, cy + 16);
    }

    const evalY = (x: number): number => {
      if (fn === 'linear') return a * x + c;
      if (fn === 'sine') return a * Math.sin(Math.max(0.5, b || 1) * x) + c;
      if (fn === 'exponential') return a * Math.pow(1.5, x) + c;
      return a * x * x + b * x + c;
    };

    // Animated curve draw
    const drawLimit = easeOutCubic(Math.min(1, progress * 1.4));
    const maxX = -5.5 + drawLimit * 11;

    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    let started = false;
    for (let x = -5.5; x <= maxX; x += 0.08) {
      const y = evalY(x);
      const px = cx + x * scaleX;
      const py = cy - y * scaleY;
      if (py >= plotY - 20 && py <= plotY + plotH + 20) {
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      } else {
        started = false;
      }
    }
    ctx.stroke();

    // Moving tracer point
    const traceX = -3.5 + ((timeSec * 0.8) % 7);
    const traceY = evalY(traceX);
    const tpx = cx + traceX * scaleX;
    const tpy = cy - traceY * scaleY;
    if (tpy >= plotY && tpy <= plotY + plotH) {
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(tpx, tpy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FDE68A';
      ctx.font = '600 11px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`(${traceX.toFixed(1)}, ${traceY.toFixed(1)})`, tpx + 10, tpy - 8);
    }

    // Formula header
    let eq = config.equationText ?? '';
    if (fn === 'linear') {
      eq = `y = ${a.toFixed(1)}x ${c >= 0 ? '+' : '−'} ${Math.abs(c).toFixed(1)}`;
    } else if (fn === 'quadratic') {
      eq = `y = ${a.toFixed(1)}x² ${b >= 0 ? '+' : '−'} ${Math.abs(b).toFixed(1)}x ${c >= 0 ? '+' : '−'} ${Math.abs(c).toFixed(1)}`;
    }
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 18px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(eq, width / 2, 34);
  } else {
    // Geometry (right triangle / circle / area)
    const a = params.paramA ?? config.paramA ?? 3;
    const b = params.paramB ?? config.paramB ?? 4;
    const shape = config.shape ?? 'right_triangle';
    const reveal = easeOutCubic(Math.min(1, progress * 1.5));

    if (shape === 'circle') {
      const r = Math.min(height * 0.28, 30 + a * 12);
      const cx = width / 2;
      const cy = height * 0.52;
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2 * reveal);
      ctx.stroke();

      const angle = timeSec * 0.8;
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
      ctx.stroke();

      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 18px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        `r = ${a}  |  C = ${(2 * Math.PI * a).toFixed(2)}  |  A = ${(Math.PI * a * a).toFixed(2)}`,
        width / 2,
        42
      );
    } else {
      // Right triangle with animated sides & area squares
      const scale = Math.min(28, (height * 0.42) / Math.max(a, b));
      const base = b * scale;
      const leg = a * scale;
      const ox = width / 2 - base / 2;
      const oy = height * 0.68;

      ctx.strokeStyle = '#38BDF8';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + base * reveal, oy);
      ctx.lineTo(ox, oy - leg * reveal);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const hyp = Math.sqrt(a * a + b * b).toFixed(2);
      ctx.fillStyle = '#F8FAFC';
      ctx.font = '700 18px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        config.formulaText ?? `a² + b² = c²   →   ${a}² + ${b}² = ${hyp}²`,
        width / 2,
        42
      );

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '600 13px "IBM Plex Mono", monospace';
      ctx.fillText(`b = ${b}`, ox + base / 2, oy + 22);
      ctx.fillText(`a = ${a}`, ox - 28, oy - leg / 2);
      ctx.fillStyle = '#F59E0B';
      ctx.fillText(`c = ${hyp}`, ox + base * 0.56, oy - leg * 0.56);
    }
  }

  ctx.restore();
  return [];
}

export { drawArrowHead };
