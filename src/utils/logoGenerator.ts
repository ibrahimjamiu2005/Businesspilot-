export type LogoShape = 'rounded' | 'circle' | 'shield' | 'hexagon' | 'diamond' | 'banner';
export type LogoIcon =
  | 'trend'
  | 'crown'
  | 'diamond'
  | 'star'
  | 'bag'
  | 'store'
  | 'leaf'
  | 'none';

export interface LogoPalette {
  id: string;
  name: string;
  bg: string;
  accent: string;
  text: string;
  border: string;
}

export interface LogoDesignOptions {
  initials: string;
  businessName: string;
  subtitle?: string;
  shape: LogoShape;
  icon: LogoIcon;
  palette: LogoPalette;
}

export const LOGO_PALETTES: LogoPalette[] = [
  { id: 'navy-butter', name: 'Navy & Butter', bg: '#14294D', accent: '#F5D77A', text: '#FAF7EE', border: '#2D528F' },
  { id: 'emerald-gold', name: 'Emerald & Gold', bg: '#0E3B2E', accent: '#F0C75E', text: '#F4F9F6', border: '#1E644E' },
  { id: 'royal-ivory', name: 'Royal Blue', bg: '#1B3A7A', accent: '#FFD166', text: '#FFFFFF', border: '#3860B2' },
  { id: 'crimson-cream', name: 'Crimson & Cream', bg: '#6B1726', accent: '#F6D38A', text: '#FFF8F0', border: '#9A2A3D' },
  { id: 'charcoal-gold', name: 'Obsidian Gold', bg: '#1B2029', accent: '#E8BE5E', text: '#F5F6F8', border: '#384152' },
  { id: 'teal-mint', name: 'Ocean Teal', bg: '#0D4A55', accent: '#8FE3CF', text: '#F2FCFA', border: '#1D7482' },
  { id: 'plum-peach', name: 'Velvet Plum', bg: '#3E1E4A', accent: '#F4B886', text: '#FAF4FC', border: '#653578' },
  { id: 'forest-lime', name: 'Forest Fresh', bg: '#1F3A26', accent: '#C6E76E', text: '#F5FBF1', border: '#34603E' },
];

export const LOGO_SHAPES: { id: LogoShape; label: string }[] = [
  { id: 'rounded', label: 'Square' },
  { id: 'circle', label: 'Circle' },
  { id: 'shield', label: 'Shield' },
  { id: 'hexagon', label: 'Hexagon' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'banner', label: 'Wordmark' },
];

export const LOGO_ICONS: { id: LogoIcon; label: string }[] = [
  { id: 'trend', label: 'Growth' },
  { id: 'crown', label: 'Crown' },
  { id: 'star', label: 'Star' },
  { id: 'diamond', label: 'Gem' },
  { id: 'bag', label: 'Shop' },
  { id: 'store', label: 'Store' },
  { id: 'leaf', label: 'Leaf' },
  { id: 'none', label: 'Text Only' },
];

export function deriveInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) return 'BP';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function traceShape(ctx: CanvasRenderingContext2D, shape: LogoShape, size: number, pad: number) {
  const cx = size / 2;
  const cy = size / 2;
  const inner = size - pad * 2;
  ctx.beginPath();

  switch (shape) {
    case 'circle':
      ctx.arc(cx, cy, inner / 2, 0, Math.PI * 2);
      ctx.closePath();
      break;
    case 'shield':
      ctx.moveTo(cx, pad);
      ctx.lineTo(size - pad - 12, pad + 32);
      ctx.lineTo(size - pad - 18, size * 0.56);
      ctx.quadraticCurveTo(size - pad - 24, size * 0.8, cx, size - pad);
      ctx.quadraticCurveTo(pad + 24, size * 0.8, pad + 18, size * 0.56);
      ctx.lineTo(pad + 12, pad + 32);
      ctx.closePath();
      break;
    case 'hexagon': {
      const r = inner / 2;
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 2;
        const px = cx + r * Math.cos(angle);
        const py = cy + r * Math.sin(angle);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    }
    case 'diamond':
      ctx.moveTo(cx, pad);
      ctx.lineTo(size - pad, cy);
      ctx.lineTo(cx, size - pad);
      ctx.lineTo(pad, cy);
      ctx.closePath();
      break;
    case 'banner':
      drawRoundedRect(ctx, pad, pad + 56, inner, inner - 112, 34);
      break;
    case 'rounded':
    default:
      drawRoundedRect(ctx, pad, pad, inner, inner, 46);
      break;
  }
}

function drawAccentIcon(
  ctx: CanvasRenderingContext2D,
  icon: LogoIcon,
  cx: number,
  cy: number,
  s: number,
  color: string
) {
  if (icon === 'none') return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(3, s * 0.14);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (icon) {
    case 'trend':
      ctx.beginPath();
      ctx.moveTo(-s * 0.7, s * 0.4);
      ctx.lineTo(-s * 0.2, -s * 0.1);
      ctx.lineTo(s * 0.15, s * 0.2);
      ctx.lineTo(s * 0.65, -s * 0.4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s * 0.3, -s * 0.4);
      ctx.lineTo(s * 0.65, -s * 0.4);
      ctx.lineTo(s * 0.65, -s * 0.05);
      ctx.stroke();
      break;
    case 'crown':
      ctx.beginPath();
      ctx.moveTo(-s * 0.65, s * 0.38);
      ctx.lineTo(-s * 0.55, -s * 0.22);
      ctx.lineTo(-s * 0.2, s * 0.08);
      ctx.lineTo(0, -s * 0.42);
      ctx.lineTo(s * 0.2, s * 0.08);
      ctx.lineTo(s * 0.55, -s * 0.22);
      ctx.lineTo(s * 0.65, s * 0.38);
      ctx.closePath();
      ctx.fill();
      break;
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? s * 0.62 : s * 0.26;
        const a = (Math.PI / 5) * i - Math.PI / 2;
        const x = r * Math.cos(a);
        const y = r * Math.sin(a);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'diamond':
      ctx.beginPath();
      ctx.moveTo(-s * 0.35, -s * 0.38);
      ctx.lineTo(s * 0.35, -s * 0.38);
      ctx.lineTo(s * 0.65, -s * 0.05);
      ctx.lineTo(0, s * 0.52);
      ctx.lineTo(-s * 0.65, -s * 0.05);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * 0.65, -s * 0.05);
      ctx.lineTo(s * 0.65, -s * 0.05);
      ctx.stroke();
      break;
    case 'bag':
      ctx.strokeRect(-s * 0.52, -s * 0.16, s * 1.04, s * 0.68);
      ctx.beginPath();
      ctx.arc(0, -s * 0.16, s * 0.28, Math.PI, 0);
      ctx.stroke();
      break;
    case 'store':
      ctx.beginPath();
      ctx.moveTo(-s * 0.62, -s * 0.12);
      ctx.lineTo(-s * 0.45, -s * 0.44);
      ctx.lineTo(s * 0.45, -s * 0.44);
      ctx.lineTo(s * 0.62, -s * 0.12);
      ctx.closePath();
      ctx.fill();
      ctx.strokeRect(-s * 0.5, -s * 0.12, s, s * 0.58);
      break;
    case 'leaf':
      ctx.beginPath();
      ctx.moveTo(-s * 0.45, s * 0.42);
      ctx.quadraticCurveTo(-s * 0.55, -s * 0.45, s * 0.5, -s * 0.42);
      ctx.quadraticCurveTo(s * 0.45, s * 0.45, -s * 0.45, s * 0.42);
      ctx.closePath();
      ctx.fill();
      break;
  }

  ctx.restore();
}

export function renderBusinessLogoDataUrl(options: LogoDesignOptions, size = 320): string {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const { palette, shape, icon } = options;
  const cleanInitials = (options.initials.trim() || deriveInitials(options.businessName))
    .slice(0, 3)
    .toUpperCase();
  const cleanSubtitle = (options.subtitle || '').trim().toUpperCase().slice(0, 14);

  // Subtle radial highlight inside shape
  ctx.save();
  traceShape(ctx, shape, size, 12);
  ctx.fillStyle = palette.bg;
  ctx.fill();
  ctx.clip();

  const grad = ctx.createRadialGradient(
    size * 0.35,
    size * 0.25,
    size * 0.05,
    size * 0.5,
    size * 0.5,
    size * 0.72
  );
  grad.addColorStop(0, 'rgba(255,255,255,0.14)');
  grad.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();

  // Outer accent ring
  ctx.save();
  traceShape(ctx, shape, size, 12);
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.restore();

  // Inner subtle frame (skipped for banner/diamond to stay clean)
  if (shape === 'rounded' || shape === 'circle' || shape === 'hexagon') {
    ctx.save();
    traceShape(ctx, shape, size, 26);
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  const cx = size / 2;
  const hasIcon = icon !== 'none';

  if (shape === 'banner') {
    const title = (options.businessName.trim() || cleanInitials).toUpperCase().slice(0, 16);
    const titleFont = title.length > 10 ? 28 : title.length > 7 ? 34 : 40;
    if (hasIcon) {
      drawAccentIcon(ctx, icon, cx, size * 0.37, 26, palette.accent);
    }
    ctx.fillStyle = palette.text;
    ctx.font = `800 ${titleFont}px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, cx, hasIcon ? size * 0.56 : size * 0.49);
    if (cleanSubtitle) {
      ctx.fillStyle = palette.accent;
      ctx.font = '700 15px "DM Sans", system-ui, sans-serif';
      ctx.fillText(cleanSubtitle, cx, size * 0.69);
    }
    return canvas.toDataURL('image/png');
  }

  // Standard emblem shapes
  if (hasIcon) {
    drawAccentIcon(ctx, icon, cx, shape === 'diamond' ? size * 0.31 : size * 0.28, 30, palette.accent);
  }

  const baseFont =
    cleanInitials.length === 1
      ? shape === 'diamond'
        ? 92
        : 112
      : cleanInitials.length === 2
      ? shape === 'diamond'
        ? 72
        : 92
      : shape === 'diamond'
      ? 54
      : 68;

  ctx.fillStyle = palette.text;
  ctx.font = `800 ${baseFont}px "Plus Jakarta Sans", system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const textY = hasIcon
    ? cleanSubtitle
      ? size * 0.54
      : size * 0.57
    : cleanSubtitle
    ? size * 0.46
    : size * 0.51;
  ctx.fillText(cleanInitials, cx, textY);

  if (cleanSubtitle && shape !== 'diamond') {
    ctx.fillStyle = palette.accent;
    ctx.font = '700 18px "DM Sans", system-ui, sans-serif';
    ctx.fillText(cleanSubtitle, cx, shape === 'shield' ? size * 0.72 : size * 0.76);
  }

  return canvas.toDataURL('image/png');
}

export function pickRandomLogoDesign(businessName: string): LogoDesignOptions {
  const palette = LOGO_PALETTES[Math.floor(Math.random() * LOGO_PALETTES.length)];
  const shape = LOGO_SHAPES[Math.floor(Math.random() * LOGO_SHAPES.length)].id;
  const icon = LOGO_ICONS[Math.floor(Math.random() * (LOGO_ICONS.length - 1))].id;
  return {
    initials: deriveInitials(businessName),
    businessName,
    subtitle: '',
    shape,
    icon,
    palette,
  };
}
