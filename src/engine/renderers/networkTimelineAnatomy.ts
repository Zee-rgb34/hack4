import type {
  AnatomyDiagramConfig,
  NetworkCSConfig,
  TimelineConfig,
} from '../../types/lesson.ts';
import {
  drawArrowHead,
  drawNodeIcon,
  drawWrappedText,
  easeInOutCubic,
  easeOutCubic,
  roundRectPath,
  type HitRegion,
} from '../canvasHelpers.ts';

export function renderNetworkCsScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: NetworkCSConfig,
  params: Record<string, number>,
  progress: number,
  timeSec: number,
  selectedId: string | null
): HitRegion[] {
  ctx.save();
  const hits: HitRegion[] = [];
  const mode = config.mode ?? 'network';

  if (mode === 'binary') {
    const val = Math.max(0, Math.min(255, Math.round(params.decimalValue ?? config.decimalValue ?? 65)));
    const bits = config.bitCount ?? 8;
    const cellW = Math.min(54, (width - 100) / bits - 10);
    const totalW = bits * (cellW + 10) - 10;
    const startX = width / 2 - totalW / 2;
    const cy = height * 0.46;

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '700 22px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`Decimal ${val}  =  Binary ${val.toString(2).padStart(bits, '0')}`, width / 2, 48);

    const activePowers: string[] = [];

    for (let i = 0; i < bits; i++) {
      const power = bits - 1 - i;
      const bitVal = (val >> power) & 1;
      const placeVal = Math.pow(2, power);
      const x = startX + i * (cellW + 10);
      const pulse = bitVal === 1 ? Math.sin(timeSec * 4 + i * 0.5) * 2 : 0;

      if (bitVal === 1) activePowers.push(String(placeVal));

      // Place value above
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 11px "IBM Plex Mono", monospace';
      ctx.fillText(String(placeVal), x + cellW / 2, cy - 42);

      // Bit cell
      roundRectPath(ctx, x, cy - 26 + pulse, cellW, 58, 10);
      ctx.fillStyle = bitVal === 1 ? 'rgba(56, 189, 248, 0.22)' : 'rgba(30, 41, 59, 0.75)';
      ctx.fill();
      ctx.strokeStyle = bitVal === 1 ? '#38BDF8' : 'rgba(148, 163, 184, 0.3)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = bitVal === 1 ? '#F8FAFC' : '#64748B';
      ctx.font = '700 22px "IBM Plex Mono", monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(bitVal), x + cellW / 2, cy + 4 + pulse);
      ctx.textBaseline = 'alphabetic';
    }

    ctx.fillStyle = '#FBBF24';
    ctx.font = '600 13px "IBM Plex Mono", monospace';
    ctx.fillText(
      activePowers.length > 0 ? `Sum of active bits: ${activePowers.join(' + ')} = ${val}` : 'All bits OFF = 0',
      width / 2,
      height - 38
    );

    ctx.restore();
    return hits;
  }

  if (mode === 'sorting') {
    const baseArr = config.arrayValues ?? [42, 17, 68, 25, 53, 12];
    const n = baseArr.length;
    const sortedArr = [...baseArr].sort((a, b) => a - b);
    const blend = easeInOutCubic(Math.min(1, progress * 1.15));
    const barW = Math.min(54, (width - 140) / n - 14);
    const totalW = n * (barW + 14) - 14;
    const startX = width / 2 - totalW / 2;
    const maxVal = Math.max(...baseArr, 1);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 16px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(config.algorithmLabel ?? 'Animated Array Comparison & Ordering', width / 2, 42);

    for (let i = 0; i < n; i++) {
      const val = Math.round(baseArr[i] + (sortedArr[i] - baseArr[i]) * blend);
      const barH = (val / maxVal) * (height * 0.56);
      const x = startX + i * (barW + 14);
      const y = height - 60 - barH;
      const isFocus = Math.floor((timeSec * 3) % n) === i && blend < 0.98;

      roundRectPath(ctx, x, y, barW, barH, 6);
      ctx.fillStyle = blend > 0.95 ? '#10B981' : isFocus ? '#F59E0B' : '#38BDF8';
      ctx.fill();

      ctx.fillStyle = '#E2E8F0';
      ctx.font = '700 12px "IBM Plex Mono", monospace';
      ctx.fillText(String(val), x + barW / 2, y - 8);
    }

    ctx.restore();
    return hits;
  }

  // Network packet routing mode
  const nodes = config.nodes ?? [];
  const packets = config.packets ?? [];
  const speedMult = params.speedMultiplier ?? 1;
  const nodeMap = new Map<string, { px: number; py: number }>();

  for (const n of nodes) {
    nodeMap.set(n.id, {
      px: (n.x / 100) * width,
      py: (n.y / 100) * height,
    });
  }

  // Draw connection cables between any pair referenced by packets
  const drawnLinks = new Set<string>();
  for (const p of packets) {
    const key = [p.from, p.to].sort().join('->');
    if (drawnLinks.has(key)) continue;
    drawnLinks.add(key);
    const a = nodeMap.get(p.from);
    const b = nodeMap.get(p.to);
    if (!a || !b) continue;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(a.px, a.py);
    ctx.lineTo(b.px, b.py);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Loop packet progress smoothly so students always see live packet movement
  const loopT = (progress + ((timeSec * 0.12 * speedMult) % 1)) % 1;

  for (const p of packets) {
    const a = nodeMap.get(p.from);
    const b = nodeMap.get(p.to);
    if (!a || !b) continue;
    const span = Math.max(0.05, p.endProgress - p.startProgress);
    const localT = (loopT - p.startProgress) / span;
    if (localT >= 0 && localT <= 1) {
      const px = a.px + (b.px - a.px) * localT;
      const py = a.py + (b.py - a.py) * localT;

      // Packet capsule
      ctx.font = '700 10px "IBM Plex Mono", monospace';
      const w = Math.max(48, ctx.measureText(p.label).width + 14);
      roundRectPath(ctx, px - w / 2, py - 12, w, 24, 6);
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.label, px, py);
    }
  }

  ctx.textBaseline = 'alphabetic';
  for (const n of nodes) {
    const pos = nodeMap.get(n.id)!;
    const r = 28;
    const isSelected = selectedId === n.id;

    if (isSelected) {
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pos.px, pos.py, r + 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(pos.px, pos.py, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle =
      n.role === 'client' ? '#38BDF8' : n.role === 'dns' ? '#10B981' : n.role === 'server' ? '#A78BFA' : '#F59E0B';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    drawNodeIcon(ctx, n.role, pos.px, pos.py, 18, ctx.strokeStyle);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(n.label, pos.px, pos.py + r + 18);

    hits.push({
      id: n.id,
      label: n.label,
      detail: n.detail ?? `${n.role.toUpperCase()} node in the network path.`,
      x: pos.px,
      y: pos.py,
      radius: r + 10,
    });
  }

  ctx.restore();
  return hits;
}

export function renderTimelineScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: TimelineConfig,
  progress: number
): HitRegion[] {
  ctx.save();
  const events = config.events;
  const count = events.length;
  const startX = 64;
  const endX = width - 64;
  const axisY = height * 0.56;

  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(config.eraTitle, width / 2, 38);

  // Axis line animated draw
  const axisProgress = easeOutCubic(Math.min(1, progress * 1.6));
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(startX, axisY);
  ctx.lineTo(startX + (endX - startX) * axisProgress, axisY);
  ctx.stroke();

  const cardW = Math.min(190, (endX - startX) / Math.max(1, count) - 12);

  for (let i = 0; i < count; i++) {
    const ev = events[i];
    const t = count === 1 ? 0.5 : i / (count - 1);
    const x = startX + 20 + t * (endX - startX - 40);
    const appear = easeOutCubic(Math.max(0, Math.min(1, progress * (count + 0.5) - i * 0.7)));
    if (appear <= 0.02) continue;

    const above = i % 2 === 0;
    const cardY = above ? axisY - 134 : axisY + 26;
    const color = ev.color ?? '#38BDF8';

    ctx.globalAlpha = appear;

    // Connector stem
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, axisY);
    ctx.lineTo(x, above ? cardY + 94 : cardY);
    ctx.stroke();

    // Node dot on axis
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, axisY, 7, 0, Math.PI * 2);
    ctx.fill();

    // Cause-and-effect arc to next milestone
    if (config.showCauseArrows && i < count - 1) {
      const nextX = startX + 20 + ((i + 1) / (count - 1)) * (endX - startX - 40);
      const midX = (x + nextX) / 2;
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x + 8, axisY);
      ctx.quadraticCurveTo(midX, axisY + (above ? 24 : -24), nextX - 10, axisY);
      ctx.stroke();
    }

    // Event card
    const cx = Math.max(14, Math.min(width - cardW - 14, x - cardW / 2));
    roundRectPath(ctx, cx, cardY, cardW, 94, 10);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fill();
    ctx.strokeStyle = color + '88';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = '700 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(ev.causeTag ? `${ev.year} · ${ev.causeTag}` : ev.year, cx + 10, cardY + 18);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
    const nextY = drawWrappedText(ctx, ev.title, cx + 10, cardY + 35, cardW - 20, 15, 2);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '400 10.5px "DM Sans", sans-serif';
    drawWrappedText(ctx, ev.summary, cx + 10, nextY + 2, cardW - 20, 13, 2);
  }

  ctx.globalAlpha = 1;
  ctx.restore();
  return [];
}

export function renderAnatomyDiagramScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: AnatomyDiagramConfig,
  params: Record<string, number>,
  timeSec: number,
  selectedId: string | null
): HitRegion[] {
  ctx.save();
  const hits: HitRegion[] = [];
  const rate = params.rateMultiplier ?? params.heartRate ?? config.rateMultiplier ?? 1;
  const cx = width / 2;
  const cy = height / 2;

  if (config.template === 'heart') {
    const beatSpeed = rate > 10 ? rate / 60 : rate; // supports BPM or multiplier
    const pulse = 1 + Math.pow(Math.max(0, Math.sin(timeSec * beatSpeed * Math.PI * 2)), 4) * 0.08;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);

    // Heart chambers stylized schematic
    const rw = Math.min(180, width * 0.24);
    const rh = Math.min(130, height * 0.34);

    // Right side (deoxygenated blue)
    roundRectPath(ctx, -rw, -rh, rw - 4, rh * 2, 24);
    ctx.fillStyle = 'rgba(14, 165, 233, 0.22)';
    ctx.fill();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Left side (oxygenated red)
    roundRectPath(ctx, 4, -rh, rw - 4, rh * 2, 24);
    ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
    ctx.fill();
    ctx.strokeStyle = '#FB7185';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Septum & atrium/ventricle divider
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(-rw, 0);
    ctx.lineTo(rw, 0);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.restore();

    // Flowing blood cells (blue right side, red left side)
    for (let i = 0; i < 8; i++) {
      const t = (timeSec * 0.6 * beatSpeed + i / 8) % 1;
      const bx = cx - rw * 0.5 + Math.sin(t * Math.PI) * 14;
      const by = cy - rh * 0.8 + t * rh * 1.6;
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.arc(bx, by, 5, 0, Math.PI * 2);
      ctx.fill();

      const rx = cx + rw * 0.5 - Math.sin(t * Math.PI) * 14;
      const ry = cy - rh * 0.8 + t * rh * 1.6;
      ctx.fillStyle = '#FB7185';
      ctx.beginPath();
      ctx.arc(rx, ry, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (config.template === 'leaf_photosynthesis') {
    const leafW = Math.min(340, width * 0.56);
    const leafH = Math.min(200, height * 0.54);

    // Leaf cross-section vessel
    roundRectPath(ctx, cx - leafW / 2, cy - leafH / 2, leafW, leafH, 36);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
    ctx.fill();
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Central chloroplast chamber
    ctx.fillStyle = 'rgba(5, 150, 105, 0.35)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, leafW * 0.25, leafH * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#34D399';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Animated Sunlight photons coming down from top-left
    for (let i = 0; i < 5; i++) {
      const t = (timeSec * 0.65 * rate + i / 5) % 1;
      const px = cx - leafW * 0.45 + t * leafW * 0.45;
      const py = cy - leafH * 0.72 + t * leafH * 0.72;
      ctx.fillStyle = '#FBBF24';
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Animated O2 bubbles rising out
    for (let i = 0; i < 4; i++) {
      const t = (timeSec * 0.5 * rate + i / 4) % 1;
      const ox = cx + leafW * 0.1 + i * 18;
      const oy = cy - t * (leafH * 0.65);
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ox, oy, 5, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (config.template === 'cell') {
    const rX = Math.min(200, width * 0.32);
    const rY = Math.min(130, height * 0.34);

    // Outer membrane
    ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rX, rY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Nucleus
    ctx.fillStyle = 'rgba(139, 92, 246, 0.32)';
    ctx.beginPath();
    ctx.arc(cx - rX * 0.15, cy, rY * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#A78BFA';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Pulsing mitochondria
    const mScale = 1 + Math.sin(timeSec * 4 * rate) * 0.08;
    ctx.save();
    ctx.translate(cx + rX * 0.42, cy - rY * 0.25);
    ctx.scale(mScale, mScale);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.3)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 26, 13, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  } else if (config.template === 'earth_layers') {
    const maxR = Math.min(width, height) * 0.36;
    const layers = [
      { r: maxR, color: '#38BDF8', fill: 'rgba(56, 189, 248, 0.18)' },
      { r: maxR * 0.88, color: '#F97316', fill: 'rgba(249, 115, 22, 0.22)' },
      { r: maxR * 0.52, color: '#FBBF24', fill: 'rgba(251, 191, 36, 0.3)' },
      { r: maxR * 0.24, color: '#FEF08A', fill: 'rgba(254, 240, 138, 0.55)' },
    ];
    for (const l of layers) {
      ctx.fillStyle = l.fill;
      ctx.beginPath();
      ctx.arc(cx, cy, l.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = l.color;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  } else {
    // Generic clean schematic frame connecting hotspots
    const pts = config.hotspots.map((h) => ({
      px: (h.x / 100) * width,
      py: (h.y / 100) * height,
      color: h.color ?? '#38BDF8',
    }));
    for (let i = 0; i < pts.length - 1; i++) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pts[i].px, pts[i].py);
      ctx.lineTo(pts[i + 1].px, pts[i + 1].py);
      ctx.stroke();

      const t = (timeSec * 0.45 * rate + i * 0.25) % 1;
      const mx = pts[i].px + (pts[i + 1].px - pts[i].px) * t;
      const my = pts[i].py + (pts[i + 1].py - pts[i].py) * t;
      ctx.fillStyle = pts[i].color;
      ctx.beginPath();
      ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Interactive hotspots overlay
  for (const h of config.hotspots) {
    const hx = (h.x / 100) * width;
    const hy = (h.y / 100) * height;
    const color = h.color ?? '#38BDF8';
    const isSelected = selectedId === h.id;
    const ringR = 14 + Math.sin(timeSec * 3.5) * 2.5;

    ctx.strokeStyle = isSelected ? '#FBBF24' : color;
    ctx.lineWidth = isSelected ? 3 : 1.8;
    ctx.beginPath();
    ctx.arc(hx, hy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = isSelected ? '#FBBF24' : color;
    ctx.beginPath();
    ctx.arc(hx, hy, 6.5, 0, Math.PI * 2);
    ctx.fill();

    // Label pill (clean canvas callout box)
    ctx.font = '600 11.5px "Plus Jakarta Sans", sans-serif';
    const tw = ctx.measureText(h.label).width + 16;
    const lx = Math.max(12, Math.min(width - tw - 12, hx - tw / 2));
    const ly = hy + 20;
    roundRectPath(ctx, lx, ly, tw, 24, 6);
    ctx.fillStyle = isSelected ? 'rgba(30, 41, 59, 0.98)' : 'rgba(15, 23, 42, 0.88)';
    ctx.fill();
    ctx.strokeStyle = isSelected ? '#FBBF24' : color + '88';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(h.label, lx + tw / 2, ly + 12);
    ctx.textBaseline = 'alphabetic';

    hits.push({
      id: h.id,
      label: h.label,
      detail: h.detail,
      x: hx,
      y: hy,
      radius: 24,
    });
  }

  if (config.caption) {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 12px "DM Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(config.caption, width / 2, height - 16);
  }

  ctx.restore();
  return hits;
}

export { drawArrowHead };
