export interface HitRegion {
  id: string;
  label: string;
  detail: string;
  x: number;
  y: number;
  radius: number;
}

export function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

export function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function drawBackgroundGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  // Deep slate-navy stage
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, '#0B1120');
  grad.addColorStop(1, '#111A2E');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle precision grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
  ctx.lineWidth = 1;
  const step = 36;
  ctx.beginPath();
  for (let x = step; x < width; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let y = step; y < height; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();
}

export function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  size: number,
  color: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, -size * 0.55);
  ctx.lineTo(-size, size * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 3
): number {
  const words = text.split(/\s+/);
  let line = '';
  let currentY = y;
  let lineCount = 0;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && line) {
      lineCount++;
      if (lineCount >= maxLines) {
        ctx.fillText(line.slice(0, Math.max(0, line.length - 1)) + '…', x, currentY);
        return currentY + lineHeight;
      }
      ctx.fillText(line, x, currentY);
      line = words[i];
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

export function drawNodeIcon(
  ctx: CanvasRenderingContext2D,
  icon: string,
  cx: number,
  cy: number,
  r: number,
  color: string
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (icon === 'sun') {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62);
      ctx.lineTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9);
      ctx.stroke();
    }
  } else if (icon === 'cloud') {
    ctx.beginPath();
    ctx.arc(cx - r * 0.25, cy + r * 0.1, r * 0.34, Math.PI * 0.5, Math.PI * 1.5);
    ctx.arc(cx, cy - r * 0.12, r * 0.38, Math.PI, Math.PI * 2);
    ctx.arc(cx + r * 0.3, cy + r * 0.1, r * 0.32, Math.PI * 1.5, Math.PI * 0.5);
    ctx.closePath();
    ctx.stroke();
  } else if (icon === 'droplet') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.72);
    ctx.quadraticCurveTo(cx + r * 0.62, cy + r * 0.1, cx, cy + r * 0.68);
    ctx.quadraticCurveTo(cx - r * 0.62, cy + r * 0.1, cx, cy - r * 0.72);
    ctx.closePath();
    ctx.stroke();
  } else if (icon === 'leaf') {
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, cy + r * 0.45);
    ctx.quadraticCurveTo(cx - r * 0.5, cy - r * 0.55, cx + r * 0.6, cy - r * 0.55);
    ctx.quadraticCurveTo(cx + r * 0.55, cy + r * 0.55, cx - r * 0.55, cy + r * 0.45);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, cy + r * 0.45);
    ctx.lineTo(cx + r * 0.3, cy - r * 0.25);
    ctx.stroke();
  } else if (icon === 'heart') {
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 0.58);
    ctx.bezierCurveTo(cx - r * 0.85, cy + r * 0.05, cx - r * 0.65, cy - r * 0.62, cx, cy - r * 0.22);
    ctx.bezierCurveTo(cx + r * 0.65, cy - r * 0.62, cx + r * 0.85, cy + r * 0.05, cx, cy + r * 0.58);
    ctx.stroke();
  } else if (icon === 'bolt') {
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.12, cy - r * 0.68);
    ctx.lineTo(cx - r * 0.32, cy + r * 0.06);
    ctx.lineTo(cx + r * 0.05, cy + r * 0.06);
    ctx.lineTo(cx - r * 0.12, cy + r * 0.68);
    ctx.lineTo(cx + r * 0.36, cy - r * 0.08);
    ctx.lineTo(cx - r * 0.02, cy - r * 0.08);
    ctx.closePath();
    ctx.stroke();
  } else if (icon === 'atom') {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.16, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.72, r * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  } else if (icon === 'mountain') {
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.72, cy + r * 0.48);
    ctx.lineTo(cx - r * 0.15, cy - r * 0.52);
    ctx.lineTo(cx + r * 0.2, cy + r * 0.05);
    ctx.lineTo(cx + r * 0.42, cy - r * 0.28);
    ctx.lineTo(cx + r * 0.75, cy + r * 0.48);
    ctx.closePath();
    ctx.stroke();
  } else if (icon === 'globe') {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 0.3, r * 0.62, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.62, cy);
    ctx.lineTo(cx + r * 0.62, cy);
    ctx.stroke();
  } else if (icon === 'client') {
    roundRectPath(ctx, cx - r * 0.55, cy - r * 0.4, r * 1.1, r * 0.68, 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.7, cy + r * 0.4);
    ctx.lineTo(cx + r * 0.7, cy + r * 0.4);
    ctx.stroke();
  } else if (icon === 'server' || icon === 'database') {
    roundRectPath(ctx, cx - r * 0.5, cy - r * 0.55, r, r * 1.1, 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.5, cy - r * 0.15);
    ctx.lineTo(cx + r * 0.5, cy - r * 0.15);
    ctx.moveTo(cx - r * 0.5, cy + r * 0.2);
    ctx.lineTo(cx + r * 0.5, cy + r * 0.2);
    ctx.stroke();
  } else if (icon === 'router' || icon === 'switch') {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.3, cy);
    ctx.lineTo(cx + r * 0.3, cy);
    ctx.moveTo(cx, cy - r * 0.3);
    ctx.lineTo(cx, cy + r * 0.3);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.48, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}
