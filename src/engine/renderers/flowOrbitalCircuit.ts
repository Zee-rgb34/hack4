import type {
  CircuitEnergyConfig,
  OrbitalConfig,
  ProcessFlowConfig,
} from '../../types/lesson.ts';
import {
  drawArrowHead,
  drawNodeIcon,
  easeOutCubic,
  roundRectPath,
  type HitRegion,
} from '../canvasHelpers.ts';

export function renderProcessFlowScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: ProcessFlowConfig,
  params: Record<string, number>,
  progress: number,
  timeSec: number,
  selectedId: string | null
): HitRegion[] {
  ctx.save();
  const hits: HitRegion[] = [];
  const flowSpeed = params.flowSpeed ?? config.flowSpeed ?? 1;

  if (config.title) {
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '600 13px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(config.title, 28, 30);
  }

  const nodeMap = new Map<string, { px: number; py: number }>();
  for (const n of config.nodes) {
    nodeMap.set(n.id, {
      px: (n.x / 100) * width,
      py: (n.y / 100) * height,
    });
  }

  // Draw links + animated flowing pulses
  for (let i = 0; i < config.links.length; i++) {
    const link = config.links[i];
    const fromPos = nodeMap.get(link.from);
    const toPos = nodeMap.get(link.to);
    if (!fromPos || !toPos) continue;

    const dx = toPos.px - fromPos.px;
    const dy = toPos.py - fromPos.py;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const curve = link.curved ?? 0;
    const cx = (fromPos.px + toPos.px) / 2 + nx * curve * 2;
    const cy = (fromPos.py + toPos.py) / 2 + ny * curve * 2;

    const color = link.color ?? '#38BDF8';
    ctx.strokeStyle = color + '55';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(fromPos.px, fromPos.py);
    ctx.quadraticCurveTo(cx, cy, toPos.px, toPos.py);
    ctx.stroke();

    // Arrowhead near target node boundary
    const tArrow = 0.84;
    const ax = (1 - tArrow) * (1 - tArrow) * fromPos.px + 2 * (1 - tArrow) * tArrow * cx + tArrow * tArrow * toPos.px;
    const ay = (1 - tArrow) * (1 - tArrow) * fromPos.py + 2 * (1 - tArrow) * tArrow * cy + tArrow * tArrow * toPos.py;
    const tx = 2 * (1 - tArrow) * (cx - fromPos.px) + 2 * tArrow * (toPos.px - cx);
    const ty = 2 * (1 - tArrow) * (cy - fromPos.py) + 2 * tArrow * (toPos.py - cy);
    drawArrowHead(ctx, ax, ay, Math.atan2(ty, tx), 9, color);

    // Animated particles flowing along quadratic curve
    const count = link.particleCount ?? 4;
    for (let p = 0; p < count; p++) {
      const t = ((timeSec * 0.42 * flowSpeed + p / count + i * 0.13) % 1);
      const px = (1 - t) * (1 - t) * fromPos.px + 2 * (1 - t) * t * cx + t * t * toPos.px;
      const py = (1 - t) * (1 - t) * fromPos.py + 2 * (1 - t) * t * cy + t * t * toPos.py;

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Link label
    if (link.label) {
      const lx = 0.25 * fromPos.px + 0.5 * cx + 0.25 * toPos.px;
      const ly = 0.25 * fromPos.py + 0.5 * cy + 0.25 * toPos.py;
      ctx.font = '600 11px "DM Sans", sans-serif';
      const w = ctx.measureText(link.label).width + 14;
      roundRectPath(ctx, lx - w / 2, ly - 11, w, 20, 6);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fill();
      ctx.strokeStyle = color + '66';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#E2E8F0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(link.label, lx, ly - 1);
    }
  }

  // Draw nodes
  ctx.textBaseline = 'alphabetic';
  const activeIndex = Math.min(
    config.nodes.length - 1,
    Math.floor(progress * config.nodes.length)
  );

  for (let i = 0; i < config.nodes.length; i++) {
    const n = config.nodes[i];
    const pos = nodeMap.get(n.id)!;
    const isSelected = selectedId === n.id;
    const isActiveStep = i === activeIndex;
    const radius = Math.min(34, Math.max(24, width * 0.036));
    const appear = easeOutCubic(Math.min(1, progress * 3 + 0.3));

    ctx.globalAlpha = appear;

    // Outer highlight ring
    if (isSelected || isActiveStep) {
      ctx.strokeStyle = isSelected ? '#FBBF24' : n.color;
      ctx.lineWidth = isSelected ? 3 : 2;
      ctx.beginPath();
      ctx.arc(pos.px, pos.py, radius + 6 + Math.sin(timeSec * 3) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Node circle
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(pos.px, pos.py, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = n.color;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    drawNodeIcon(ctx, n.icon, pos.px, pos.py, radius * 0.65, n.color);

    // Label below node
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(n.label, pos.px, pos.py + radius + 17);

    if (n.sublabel) {
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 10px "DM Sans", sans-serif';
      ctx.fillText(n.sublabel, pos.px, pos.py + radius + 31);
    }

    hits.push({
      id: n.id,
      label: n.label,
      detail: n.detail,
      x: pos.px,
      y: pos.py,
      radius: radius + 10,
    });
  }

  ctx.globalAlpha = 1;
  ctx.restore();
  return hits;
}

export function renderOrbitalScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: OrbitalConfig,
  params: Record<string, number>,
  timeSec: number
): HitRegion[] {
  ctx.save();
  const cx = width / 2;
  const cy = height / 2;
  const scaleRef = Math.min(width, height) * 0.45;
  const speedMult = params.orbitalSpeed ?? params.speedMultiplier ?? 1;
  const tiltOverride = params.axialTiltDeg;

  // Starfield subtle dots
  ctx.fillStyle = 'rgba(226, 232, 240, 0.25)';
  for (let i = 0; i < 28; i++) {
    const sx = ((i * 97 + 31) % 100) * 0.01 * width;
    const sy = ((i * 53 + 17) % 100) * 0.01 * height;
    ctx.fillRect(sx, sy, 1.5, 1.5);
  }

  // Central body (Sun / Nucleus / Planet)
  const centerR = config.centerRadius;
  const glow = ctx.createRadialGradient(cx, cy, centerR * 0.2, cx, cy, centerR * 2.2);
  glow.addColorStop(0, '#FFFFFF');
  glow.addColorStop(0.35, config.centerColor);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, centerR * 2.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = config.centerColor;
  ctx.beginPath();
  ctx.arc(cx, cy, centerR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(config.centerLabel, cx, cy + centerR + 18);

  // Orbiting bodies
  for (let i = 0; i < config.bodies.length; i++) {
    const body = config.bodies[i];
    const rOrbit = (body.orbitRadius / 44) * scaleRef;

    // Orbit ring
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rOrbit, rOrbit * 0.82, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const initialRad = ((body.initialAngleDeg ?? i * 75) * Math.PI) / 180;
    const angle = initialRad + timeSec * 0.75 * body.speed * speedMult;
    const bx = cx + Math.cos(angle) * rOrbit;
    const by = cy + Math.sin(angle) * rOrbit * 0.82;

    // Optional light rays from Sun toward planet
    if (config.showLightRays) {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    // Optional gravity force vector
    if (config.showForceVectors) {
      const dx = cx - bx;
      const dy = cy - by;
      const len = Math.max(1, Math.hypot(dx, dy));
      const fx = bx + (dx / len) * 34;
      const fy = by + (dy / len) * 34;
      ctx.strokeStyle = '#F43F5E';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(fx, fy);
      ctx.stroke();
      drawArrowHead(ctx, fx, fy, Math.atan2(dy, dx), 7, '#F43F5E');
    }

    // Atmosphere halo
    if (body.hasAtmosphere) {
      ctx.fillStyle = body.color + '33';
      ctx.beginPath();
      ctx.arc(bx, by, body.radius + 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Body sphere
    ctx.fillStyle = body.color;
    ctx.beginPath();
    ctx.arc(bx, by, body.radius, 0, Math.PI * 2);
    ctx.fill();

    // Axial tilt axis line (if seasons mode or tilt defined)
    const tiltDeg = tiltOverride ?? body.axialTiltDeg ?? 0;
    if (Math.abs(tiltDeg) > 0.5 || config.mode === 'seasons') {
      const tiltRad = ((tiltDeg || 23.5) * Math.PI) / 180;
      const axisLen = body.radius + 11;
      ctx.strokeStyle = '#FDE68A';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(bx - Math.sin(tiltRad) * axisLen, by - Math.cos(tiltRad) * axisLen);
      ctx.lineTo(bx + Math.sin(tiltRad) * axisLen, by + Math.cos(tiltRad) * axisLen);
      ctx.stroke();
    }

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 12px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(body.name, bx, by + body.radius + 16);
  }

  ctx.restore();
  return [];
}

export function renderCircuitEnergyScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: CircuitEnergyConfig,
  params: Record<string, number>,
  timeSec: number
): HitRegion[] {
  ctx.save();

  if (config.mode === 'wave') {
    const amp = params.amplitude ?? config.amplitude ?? 42;
    const freq = params.frequency ?? config.frequency ?? 2;
    const waveType = config.waveType ?? 'transverse';
    const cy = height * 0.54;
    const startX = 64;
    const endX = width - 64;
    const span = endX - startX;

    // Equilibrium axis
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(startX, cy);
    ctx.lineTo(endX, cy);
    ctx.stroke();
    ctx.setLineDash([]);

    if (waveType === 'longitudinal') {
      const cols = 30;
      for (let i = 0; i <= cols; i++) {
        const baseX = startX + (i / cols) * span;
        const disp = Math.sin((i / cols) * Math.PI * 2 * freq - timeSec * 4) * (amp * 0.4);
        for (let r = -2; r <= 2; r++) {
          ctx.fillStyle = '#38BDF8';
          ctx.beginPath();
          ctx.arc(baseX + disp, cy + r * 20, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else {
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let x = 0; x <= span; x += 3) {
        const y = cy - Math.sin((x / span) * Math.PI * 2 * freq - timeSec * 4) * amp;
        if (x === 0) ctx.moveTo(startX + x, y);
        else ctx.lineTo(startX + x, y);
      }
      ctx.stroke();

      // Highlight individual oscillating medium particles
      for (let i = 0; i <= 16; i++) {
        const px = startX + (i / 16) * span;
        const py = cy - Math.sin((i / 16) * Math.PI * 2 * freq - timeSec * 4) * amp;
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 14px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      `${config.waveLabel ?? 'Wave Propagation'}  |  Amplitude = ${Math.round(amp)} px  |  Frequency = ${freq.toFixed(1)} Hz`,
      width / 2,
      40
    );
    ctx.restore();
    return [];
  }

  // Electrical Circuit mode
  const V = params.voltage ?? config.voltage ?? 9;
  const R = params.resistance ?? config.resistance ?? 4;
  const closed = config.switchClosed !== false && (params.switchClosed ?? 1) > 0.5;
  const currentA = closed ? V / Math.max(0.5, R) : 0;

  const left = Math.max(70, width * 0.16);
  const right = width - left;
  const top = 74;
  const bottom = height - 68;
  const midX = (left + right) / 2;
  const midY = (top + bottom) / 2;

  // Wire loop
  ctx.strokeStyle = closed ? '#38BDF8' : '#64748B';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(left, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right, bottom);
  ctx.lineTo(left, bottom);
  ctx.closePath();
  ctx.stroke();

  // Battery on left edge
  ctx.fillStyle = '#0B1120';
  ctx.fillRect(left - 24, midY - 26, 48, 52);
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(left - 18, midY - 10);
  ctx.lineTo(left + 18, midY - 10); // long + plate
  ctx.stroke();
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(left - 10, midY + 10);
  ctx.lineTo(left + 10, midY + 10); // short - plate
  ctx.stroke();

  ctx.fillStyle = '#FBBF24';
  ctx.font = '700 12px "IBM Plex Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${V.toFixed(1)} V`, left - 26, midY + 4);

  // Bulb / Load on right edge
  const brightness = Math.min(1, currentA / 4);
  if (closed && brightness > 0.05) {
    const glow = ctx.createRadialGradient(right, midY, 4, right, midY, 34 + brightness * 30);
    glow.addColorStop(0, `rgba(253, 224, 71, ${0.95 * brightness})`);
    glow.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(right, midY, 34 + brightness * 30, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(right, midY, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = closed ? '#FDE047' : '#94A3B8';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  drawNodeIcon(ctx, 'bolt', right, midY, 16, closed ? '#FDE047' : '#94A3B8');

  // Resistor on bottom edge
  roundRectPath(ctx, midX - 42, bottom - 14, 84, 28, 6);
  ctx.fillStyle = '#1E293B';
  ctx.fill();
  ctx.strokeStyle = '#A78BFA';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#DDD6FE';
  ctx.font = '600 11px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`R = ${R.toFixed(1)} Ω`, midX, bottom + 4);

  // Moving electron charges along perimeter
  if (closed && currentA > 0) {
    const w = right - left;
    const h = bottom - top;
    const perim = 2 * (w + h);
    const numCharges = 16;
    for (let i = 0; i < numCharges; i++) {
      const dist = ((i / numCharges) * perim + timeSec * currentA * 55) % perim;
      let px = left;
      let py = top;
      if (dist < w) {
        px = left + dist;
        py = top;
      } else if (dist < w + h) {
        px = right;
        py = top + (dist - w);
      } else if (dist < 2 * w + h) {
        px = right - (dist - w - h);
        py = bottom;
      } else {
        px = left;
        py = bottom - (dist - 2 * w - h);
      }
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Ohm's Law readout at top
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 15px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(
    `Ohm's Law: I = V / R = ${V.toFixed(1)}V / ${R.toFixed(1)}Ω = ${currentA.toFixed(2)} A`,
    width / 2,
    38
  );

  ctx.restore();
  return [];
}
