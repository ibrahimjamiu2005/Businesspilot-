import type { BusinessSettings, Customer, Sale } from '../types';
import {
  formatCurrency,
  formatShortDate,
  getSaleBalance,
  getSalePaid,
  getStatusLabel,
} from './format';

export function formatReceiptDateTime(createdAt?: string, fallbackDate?: string): string {
  if (createdAt) {
    const parsed = new Date(createdAt);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    }
  }
  if (fallbackDate) return formatShortDate(fallbackDate);
  return new Date().toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function buildReceiptShareText(
  sale: Sale,
  settings: BusinessSettings
): string {
  const printedNow = new Date().toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const displayBusinessName =
    settings.businessName && settings.businessName.trim().toLowerCase() !== 'businesspilot'
      ? settings.businessName.trim()
      : '';
  const displayTagline =
    settings.tagline &&
    settings.tagline.trim() !== 'Run Your Business. Control Everything.'
      ? settings.tagline.trim()
      : '';
  const lines = [
    displayBusinessName || 'Sales Receipt',
    displayTagline,
    settings.address ? settings.address : '',
    settings.phone ? `Tel: ${settings.phone}` : '',
    settings.email ? settings.email : '',
    '------------------------------',
    `Receipt: ${sale.invoiceNumber}`,
    `Recorded: ${formatReceiptDateTime(sale.createdAt, sale.date)}`,
    `Printed: ${printedNow}`,
    `Customer: ${sale.customerName}`,
    sale.recordedByName ? `Served by: ${sale.recordedByName}` : '',
    `Status: ${getStatusLabel(sale.status)}`,
    '------------------------------',
    ...sale.items.map(
      (i) =>
        `${i.name} x${i.quantity}  ${formatCurrency(i.quantity * i.unitPrice, settings.currency)}`
    ),
    '------------------------------',
    `Subtotal: ${formatCurrency(sale.subtotal, settings.currency)}`,
    sale.discount > 0 ? `Discount: -${formatCurrency(sale.discount, settings.currency)}` : '',
    sale.taxAmount > 0 ? `Tax (${sale.taxRate}%): ${formatCurrency(sale.taxAmount, settings.currency)}` : '',
    `Total: ${formatCurrency(sale.total, settings.currency)}`,
    `Paid: ${formatCurrency(getSalePaid(sale), settings.currency)}`,
    getSaleBalance(sale) > 0
      ? `Balance Due: ${formatCurrency(getSaleBalance(sale), settings.currency)}`
      : '',
    '------------------------------',
    settings.receiptFooter || 'Thank you for your business.',
  ];
  return lines.filter(Boolean).join('\n');
}

export async function downloadReceiptPng(
  sale: Sale,
  settings: BusinessSettings,
  customer?: Customer | null
): Promise<void> {
  const width = 640;
  const lineH = 28;
  const itemLines = sale.items.length;
  const height = 470 + itemLines * 42 + (sale.payments?.length || 0) * 24 + 90;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Header band (Blue & Butter)
  const displayBusinessName =
    settings.businessName && settings.businessName.trim().toLowerCase() !== 'businesspilot'
      ? settings.businessName.trim()
      : 'Sales Receipt';
  const displayTagline =
    settings.tagline &&
    settings.tagline.trim() !== 'Run Your Business. Control Everything.'
      ? settings.tagline.trim()
      : '';
  const hasPhone = Boolean(settings.phone?.trim());
  const headerH = hasPhone ? 148 : 132;
  ctx.fillStyle = '#14294D';
  ctx.fillRect(0, 0, width, headerH);
  ctx.fillStyle = '#F5D77A';
  ctx.fillRect(0, headerH - 6, width, 6);

  // Draw ONLY the owner's uploaded/created business logo (never BusinessPilot's logo)
  const logoSize = 72;
  const logoX = 32;
  const logoY = 30;
  let textStartX = 36;

  if (settings.logoDataUrl) {
    const logoImg = await loadImage(settings.logoDataUrl);
    if (logoImg) {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.roundRect(logoX, logoY, logoSize, logoSize, 10);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(logoX + 3, logoY + 3, logoSize - 6, logoSize - 6, 8);
      ctx.clip();
      ctx.drawImage(logoImg, logoX + 3, logoY + 3, logoSize - 6, logoSize - 6);
      ctx.restore();
      textStartX = logoX + logoSize + 18;
    }
  }

  ctx.fillStyle = '#FAF7EE';
  ctx.font = '700 26px system-ui, -apple-system, sans-serif';
  ctx.fillText(displayBusinessName.slice(0, 32), textStartX, 54);

  let subY = 78;
  if (displayTagline) {
    ctx.fillStyle = '#F5D77A';
    ctx.font = '500 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(displayTagline.slice(0, 56), textStartX, subY);
    subY += 20;
  }

  if (hasPhone) {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Tel: ${settings.phone.trim()}`, textStartX, subY);
    subY += 20;
  }

  const otherParts = [settings.address, settings.email, settings.website].filter(Boolean);
  if (otherParts.length > 0) {
    ctx.fillStyle = '#C7D4EA';
    ctx.font = '400 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(otherParts.join(' · ').slice(0, 62), textStartX, subY);
  }

  let y = headerH + 38;
  ctx.fillStyle = '#14233C';
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(`INVOICE ${sale.invoiceNumber}`, 36, y);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#1D3B6E';
  ctx.font = '700 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(getStatusLabel(sale.status).toUpperCase(), width - 36, y);
  ctx.textAlign = 'left';

  y += lineH;
  ctx.fillStyle = '#4B5E7B';
  ctx.font = '400 13px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Sale Time: ${formatReceiptDateTime(sale.createdAt, sale.date)}`, 36, y);
  ctx.textAlign = 'right';
  ctx.fillText(`Method: ${sale.paymentMethod}`, width - 36, y);
  ctx.textAlign = 'left';

  y += 22;
  ctx.fillText(`Customer: ${sale.customerName}`, 36, y);
  if (sale.recordedByName) {
    ctx.textAlign = 'right';
    ctx.fillText(`By: ${sale.recordedByName}`, width - 36, y);
    ctx.textAlign = 'left';
  }
  if (customer?.phone) {
    y += 20;
    ctx.fillText(`Tel: ${customer.phone}`, 36, y);
  }

  y += 26;
  ctx.strokeStyle = '#E6DFC8';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(36, y);
  ctx.lineTo(width - 36, y);
  ctx.stroke();

  y += 24;
  ctx.fillStyle = '#4B5E7B';
  ctx.font = '600 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('ITEM', 36, y);
  ctx.textAlign = 'right';
  ctx.fillText('AMOUNT', width - 36, y);
  ctx.textAlign = 'left';

  y += 14;
  for (const item of sale.items) {
    y += 28;
    ctx.fillStyle = '#14233C';
    ctx.font = '600 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(item.name.slice(0, 38), 36, y);
    ctx.textAlign = 'right';
    ctx.fillText(
      formatCurrency(item.quantity * item.unitPrice, settings.currency),
      width - 36,
      y
    );
    ctx.textAlign = 'left';
    ctx.fillStyle = '#4B5E7B';
    ctx.font = '400 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `${item.quantity} × ${formatCurrency(item.unitPrice, settings.currency)}`,
      36,
      y + 16
    );
    y += 14;
  }

  y += 20;
  ctx.strokeStyle = '#E6DFC8';
  ctx.beginPath();
  ctx.moveTo(36, y);
  ctx.lineTo(width - 36, y);
  ctx.stroke();

  const row = (label: string, value: string, bold = false, color = '#14233C') => {
    y += 26;
    ctx.fillStyle = color;
    ctx.font = `${bold ? '700 18px' : '400 15px'} system-ui, -apple-system, sans-serif`;
    ctx.fillText(label, 36, y);
    ctx.textAlign = 'right';
    ctx.fillText(value, width - 36, y);
    ctx.textAlign = 'left';
  };

  row('Subtotal', formatCurrency(sale.subtotal, settings.currency), false, '#4B5E7B');
  if (sale.discount > 0) {
    row('Discount', `-${formatCurrency(sale.discount, settings.currency)}`, false, '#047857');
  }
  if (sale.taxAmount > 0) {
    row(`Tax (${sale.taxRate}%)`, formatCurrency(sale.taxAmount, settings.currency), false, '#4B5E7B');
  }
  y += 6;
  row('Total', formatCurrency(sale.total, settings.currency), true, '#14294D');
  row('Amount Paid', formatCurrency(getSalePaid(sale), settings.currency), false, '#047857');
  const bal = getSaleBalance(sale);
  if (bal > 0) {
    row('Balance Due', formatCurrency(bal, settings.currency), true, '#BE123C');
  }

  const printedAt = new Date().toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  y += 38;
  ctx.fillStyle = '#4B5E7B';
  ctx.font = '400 13px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(settings.receiptFooter || 'Thank you for your business.', width / 2, y);
  y += 20;
  ctx.fillStyle = '#7A8AA3';
  ctx.font = '400 11px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(`Printed: ${printedAt}`, width / 2, y);
  ctx.textAlign = 'left';

  const url = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = url;
  link.download = `receipt-${sale.invoiceNumber}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
