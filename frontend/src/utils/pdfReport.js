// Shared, branded PDF building blocks for Sa7a7ly reports (feedback, mock exam reports, ...).
// Latin text is drawn as real PDF text (sharp, searchable). Any text that contains Arabic
// is drawn through a high-resolution canvas so the browser shapes and orders it correctly.
import { jsPDF } from 'jspdf';

export const PDF_COLORS = {
  brand: [5, 150, 105], // emerald-600
  brandDark: [6, 78, 59], // emerald-900
  brandSoft: [236, 253, 245], // emerald-50
  ink: [15, 23, 42], // slate-900
  body: [51, 65, 85], // slate-700
  muted: [100, 116, 139], // slate-500
  line: [226, 232, 240], // slate-200
  zebra: [248, 250, 252], // slate-50
  amber: [217, 119, 6],
  amberSoft: [255, 251, 235],
  red: [220, 38, 38],
  redSoft: [254, 242, 242],
  white: [255, 255, 255],
};

const LATIN_FONT = "'Inter','Segoe UI','Helvetica Neue',Arial,sans-serif";
const ARABIC_FONT = "'IBM Plex Sans Arabic','Noto Naskh Arabic','Segoe UI','Tahoma',Arial,sans-serif";
const PX_PER_MM = 12; // canvas resolution for canvas-rendered text
const PT_TO_MM = 0.3528;

export const hasArabic = (value) => /[؀-ۿ]/.test(String(value || ''));
// jsPDF's built-in Helvetica only covers Latin-1; anything else (Arabic, Greek, math symbols) is drawn via canvas.
const needsCanvas = (value) => /[^\n\t\x20-\xFF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026]/.test(String(value || ''));

const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;

export const loadImage = (src) =>
  new Promise((resolve, reject) => {
    if (!src) {
      reject(new Error('No image'));
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      resolve({ dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height });
    };
    img.onerror = reject;
    img.src = src;
  });

const ensureFonts = async () => {
  try {
    if (document.fonts && document.fonts.load) {
      await Promise.all([
        document.fonts.load("16px 'IBM Plex Sans Arabic'", 'ع'),
        document.fonts.load("700 16px 'IBM Plex Sans Arabic'", 'ع'),
        document.fonts.load("16px 'Inter'", 'A'),
        document.fonts.load("700 16px 'Inter'", 'A'),
      ]);
    }
  } catch (err) {
    // Fonts are optional; the canvas falls back to system fonts.
  }
};

/**
 * Report builder. Usage:
 *   const r = await createReport({ rtl, logoSrc, title, subtitle });
 *   r.infoGrid([...]); r.scoreCard({...}); r.table({...}); r.save('file.pdf');
 */
export const createReport = async ({
  rtl = false,
  logoSrc,
  title,
  subtitle,
  footerText = 'Sa7a7ly',
  generatedLabel,
  theme = 'brand', // 'brand' (dark banner) | 'classic' (light header + framed body)
} = {}) => {
  const classic = theme === 'classic';
  await ensureFonts();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const PAGE_M = 16; // page margin
  let M = PAGE_M; // content start (inset inside the frame in classic mode)
  let CW = W - M * 2; // content width
  const frames = {}; // classic: page -> frame top
  const BOTTOM = H - 18; // keep space for footer
  let y = 0;
  let logo = null;
  try {
    logo = logoSrc ? await loadImage(logoSrc) : null;
  } catch (err) {
    logo = null;
  }

  const measureCanvas = document.createElement('canvas').getContext('2d');

  const fontCss = (sizePt, bold, arabic) =>
    `${bold ? '700' : '400'} ${Math.round(sizePt * PT_TO_MM * PX_PER_MM)}px ${arabic ? ARABIC_FONT : LATIN_FONT}`;

  // Wrap text into lines that fit `width` mm.
  const wrap = (text, width, sizePt, bold) => {
    const value = String(text ?? '');
    const arabic = hasArabic(value);
    if (!needsCanvas(value)) {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(sizePt);
      return value.split('\n').flatMap((part) => (part ? doc.splitTextToSize(part, width) : ['']));
    }
    measureCanvas.font = fontCss(sizePt, bold, arabic);
    const maxPx = width * PX_PER_MM;
    const lines = [];
    value.split('\n').forEach((para) => {
      const words = para.split(/\s+/).filter(Boolean);
      let line = '';
      words.forEach((word) => {
        const test = line ? `${line} ${word}` : word;
        if (!line || measureCanvas.measureText(test).width <= maxPx) {
          line = test;
        } else {
          lines.push(line);
          line = word;
        }
      });
      lines.push(line);
    });
    return lines;
  };

  const lineHeight = (sizePt, arabic) => sizePt * PT_TO_MM * (arabic ? 1.75 : 1.45);

  // Draw one already-wrapped line. `align`: 'start' | 'end' | 'center' (logical, follows rtl).
  const drawLine = (line, x, top, width, { size = 10, bold = false, color = PDF_COLORS.body, align = 'start' } = {}) => {
    const value = String(line ?? '');
    if (!value) return;
    const arabic = hasArabic(value);
    const lineRtl = arabic || (rtl && align !== 'center' && false);
    const physical =
      align === 'center' ? 'center' : (align === 'start') !== rtl ? 'left' : 'right';
    if (!needsCanvas(value)) {
      doc.setFont('helvetica', bold ? 'bold' : 'normal');
      doc.setFontSize(size);
      doc.setTextColor(...color);
      const tx = physical === 'left' ? x : physical === 'right' ? x + width : x + width / 2;
      doc.text(value, tx, top + size * PT_TO_MM * 0.95, { align: physical, baseline: 'alphabetic' });
      return;
    }
    const hMm = lineHeight(size, true);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * PX_PER_MM);
    canvas.height = Math.ceil(hMm * PX_PER_MM);
    const ctx = canvas.getContext('2d');
    ctx.font = fontCss(size, bold, arabic);
    ctx.fillStyle = rgb(color);
    ctx.textBaseline = 'middle';
    ctx.direction = lineRtl ? 'rtl' : 'ltr';
    ctx.textAlign = physical === 'center' ? 'center' : physical;
    const cx = physical === 'left' ? 0 : physical === 'right' ? canvas.width : canvas.width / 2;
    ctx.fillText(value, cx, canvas.height / 2);
    doc.addImage(canvas.toDataURL('image/png'), 'PNG', x, top - hMm * 0.12, width, hMm, undefined, 'FAST');
  };

  // Paragraph: wraps and paginates. Returns new y.
  const text = (value, { x = M, width = CW, size = 10, bold = false, color = PDF_COLORS.body, align = 'start', gap = 0 } = {}) => {
    const lines = wrap(value, width, size, bold);
    const arabic = hasArabic(value);
    const lh = lineHeight(size, arabic);
    lines.forEach((line) => {
      ensureSpace(lh);
      drawLine(line, x, y, width, { size, bold, color, align });
      y += lh;
    });
    y += gap;
    return y;
  };

  const classicHeader = () => {
    doc.setFillColor(248, 250, 252);
    doc.rect(0, 0, W, 38, 'F');
    doc.setDrawColor(...PDF_COLORS.line);
    doc.line(0, 38, W, 38);
    let textX = M;
    if (logo) {
      const ratio = logo.width / logo.height || 1;
      let lw = 22;
      let lh = lw / ratio;
      if (lh > 18) {
        lh = 18;
        lw = lh * ratio;
      }
      doc.addImage(logo.dataUrl, 'PNG', rtl ? W - M - lw : M, 8 + (24 - lh) / 2, lw, lh, undefined, 'FAST');
      textX = M + 30;
    }
    const textW = W - textX - M;
    const tx = rtl ? M : textX;
    drawLine(title, tx, 12, textW, { size: 18, bold: true, color: PDF_COLORS.ink });
    if (subtitle) {
      drawLine(subtitle, tx, 23.5, textW, { size: 10, color: PDF_COLORS.muted });
    }
    y = 48;
  };

  const header = () => {
    if (classic) {
      classicHeader();
      return;
    }
    // Brand band
    doc.setFillColor(...PDF_COLORS.brandDark);
    doc.rect(0, 0, W, 30, 'F');
    doc.setFillColor(...PDF_COLORS.brand);
    doc.rect(0, 30, W, 1.2, 'F');

    const logoBox = 18;
    const logoX = rtl ? W - M - logoBox : M;
    if (logo) {
      doc.setFillColor(...PDF_COLORS.white);
      doc.roundedRect(logoX, 6, logoBox, logoBox, 3, 3, 'F');
      const ratio = logo.width / logo.height || 1;
      let lw = logoBox - 3;
      let lh = lw / ratio;
      if (lh > logoBox - 3) {
        lh = logoBox - 3;
        lw = lh * ratio;
      }
      doc.addImage(logo.dataUrl, 'PNG', logoX + (logoBox - lw) / 2, 6 + (logoBox - lh) / 2, lw, lh, undefined, 'FAST');
    }
    const textX = rtl ? M + 42 : M + (logo ? logoBox + 5 : 0);
    const textW = W - M * 2 - (logo ? logoBox + 5 : 0) - 42;
    drawLine(title, rtl ? textX : textX, 8, textW, { size: 16, bold: true, color: PDF_COLORS.white, align: 'start' });
    if (subtitle) {
      drawLine(subtitle, textX, 17, textW, { size: 9, color: [167, 243, 208], align: 'start' });
    }
    // Date on the opposite side
    const dateText = new Date().toLocaleDateString(rtl ? 'ar-EG' : 'en-GB', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    const sideX = rtl ? M : W - M - 40;
    if (generatedLabel) {
      drawLine(generatedLabel, sideX, 9, 40, { size: 8, color: [209, 250, 229], align: 'end' });
    }
    drawLine(dateText, sideX, 14.5, 40, { size: 9, bold: true, color: PDF_COLORS.white, align: 'end' });
    y = 40;
  };

  const newPage = () => {
    doc.addPage();
    if (classic) {
      if (frames.active) {
        frames[doc.getNumberOfPages()] = PAGE_M;
        y = PAGE_M + 7;
      } else {
        y = PAGE_M + 4;
      }
      return;
    }
    // Slim continuation header
    doc.setFillColor(...PDF_COLORS.brandDark);
    doc.rect(0, 0, W, 10, 'F');
    drawLine(title, M, 2.6, CW, { size: 8.5, bold: true, color: PDF_COLORS.white, align: 'start' });
    y = 18;
  };

  const ensureSpace = (needed) => {
    if (y + needed > BOTTOM) newPage();
  };

  const sectionTitle = (label) => {
    ensureSpace(14);
    y += 3;
    const barX = rtl ? W - M - 1.2 : M;
    doc.setFillColor(...PDF_COLORS.brand);
    doc.rect(barX, y, 1.2, 5.5, 'F');
    drawLine(label, rtl ? M : M + 3.5, y - 0.4, CW - 3.5, { size: 12, bold: true, color: PDF_COLORS.ink });
    y += 9;
  };

  // Info grid: items [{label, value}], `columns` per row.
  const infoGrid = (items, { columns = 2 } = {}) => {
    const rows = Math.ceil(items.length / columns);
    const cellW = CW / columns;
    const cellH = 15;
    const h = rows * cellH;
    ensureSpace(h + 4);
    doc.setFillColor(...PDF_COLORS.zebra);
    doc.setDrawColor(...PDF_COLORS.line);
    doc.roundedRect(M, y, CW, h, 2.5, 2.5, 'FD');
    items.forEach((item, i) => {
      const r = Math.floor(i / columns);
      let c = i % columns;
      if (rtl) c = columns - 1 - c;
      const cx = M + c * cellW;
      const cy = y + r * cellH;
      if (c > 0) {
        doc.setDrawColor(...PDF_COLORS.line);
        doc.line(cx, cy + 3, cx, cy + cellH - 3);
      }
      if (r > 0 && i % columns === 0) {
        doc.line(M + 3, cy, M + CW - 3, cy);
      }
      drawLine(item.label, cx + 4, cy + 3, cellW - 8, { size: 7.5, color: PDF_COLORS.muted });
      const value = wrap(item.value || '—', cellW - 8, 10.5, true)[0] || '—';
      drawLine(value, cx + 4, cy + 8, cellW - 8, { size: 10.5, bold: true, color: PDF_COLORS.ink });
    });
    y += h + 6;
  };

  const toneFor = (percent) =>
    percent >= 75 ? [PDF_COLORS.brand, PDF_COLORS.brandSoft] : percent >= 50 ? [PDF_COLORS.amber, PDF_COLORS.amberSoft] : [PDF_COLORS.red, PDF_COLORS.redSoft];

  // Big score card with progress bar.
  const scoreCard = ({ label, score, total, note }) => {
    const h = 30;
    ensureSpace(h + 6);
    const hasTotal = total !== null && total !== undefined && Number(total) > 0;
    const percent = hasTotal ? Math.max(0, Math.min(100, Math.round((Number(score) / Number(total)) * 100))) : null;
    const [tone, soft] = percent === null ? [PDF_COLORS.brand, PDF_COLORS.brandSoft] : toneFor(percent);
    doc.setFillColor(...soft);
    doc.setDrawColor(...tone);
    doc.setLineWidth(0.4);
    doc.roundedRect(M, y, CW, h, 3, 3, 'FD');
    doc.setLineWidth(0.2);

    const leftW = 62;
    const scoreX = rtl ? M + CW - leftW : M;
    drawLine(label, scoreX + 6, y + 4.5, leftW - 8, { size: 8, color: PDF_COLORS.muted });
    const scoreText = `${score ?? '—'}${hasTotal ? ` / ${total}` : ''}`;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(24);
    doc.setTextColor(...tone);
    doc.text(scoreText, rtl ? scoreX + leftW - 6 : scoreX + 6, y + 21, { align: rtl ? 'right' : 'left' });

    const barX = rtl ? M + 8 : M + leftW;
    const barW = CW - leftW - 8;
    if (percent !== null) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.text(`${percent}%`, rtl ? barX : barX + barW, y + 12, { align: rtl ? 'left' : 'right' });
      doc.setFillColor(...PDF_COLORS.white);
      doc.roundedRect(barX, y + 16, barW, 3.2, 1.6, 1.6, 'F');
      doc.setFillColor(...tone);
      const fill = Math.max(3.2, (barW * percent) / 100);
      doc.roundedRect(rtl ? barX + barW - fill : barX, y + 16, fill, 3.2, 1.6, 1.6, 'F');
    }
    if (note) {
      drawLine(note, barX, y + 22, barW, { size: 8, color: PDF_COLORS.body, align: rtl ? 'start' : 'start' });
    }
    y += h + 6;
  };

  // Table with wrapping cells and page breaks.
  // columns: [{ header, width (fraction), align: 'start'|'center'|'end' }]; rows: arrays of strings
  // rowTone(row, index) may return [r,g,b] to tint a cell column `toneColumn`.
  const table = ({ columns, rows, toneColumn = null, rowTone = null, size = 9 }) => {
    const cols = rtl ? [...columns].reverse() : columns;
    const widths = cols.map((c) => c.width * CW);
    const xs = widths.reduce((acc, w, i) => [...acc, (acc[i] ?? M) + w], [M]);
    const pad = 3;

    const drawHead = () => {
      ensureSpace(10 + 8);
      doc.setFillColor(...PDF_COLORS.ink);
      doc.roundedRect(M, y, CW, 8, 1.5, 1.5, 'F');
      cols.forEach((c, i) => {
        drawLine(c.header, xs[i] + pad, y + 1.9, widths[i] - pad * 2, {
          size: 8,
          bold: true,
          color: PDF_COLORS.white,
          align: c.align || 'start',
        });
      });
      y += 8;
    };

    drawHead();
    rows.forEach((row, ri) => {
      const cells = rtl ? [...row].reverse() : row;
      const wrapped = cells.map((cell, i) => wrap(cell, widths[i] - pad * 2, size, cols[i].bold));
      const lhs = cells.map((cell) => lineHeight(size, hasArabic(cell)));
      const rowH = Math.max(...wrapped.map((lines, i) => lines.length * lhs[i])) + pad * 2;
      if (y + rowH > BOTTOM) {
        newPage();
        drawHead();
      }
      if (ri % 2 === 1) {
        doc.setFillColor(...PDF_COLORS.zebra);
        doc.rect(M, y, CW, rowH, 'F');
      }
      doc.setDrawColor(...PDF_COLORS.line);
      doc.line(M, y + rowH, M + CW, y + rowH);
      cells.forEach((cell, i) => {
        const origIndex = rtl ? cells.length - 1 - i : i;
        let color = cols[i].color || PDF_COLORS.body;
        if (rowTone && toneColumn !== null && origIndex === toneColumn) {
          color = rowTone(row, ri) || color;
        }
        wrapped[i].forEach((line, li) => {
          drawLine(line, xs[i] + pad, y + pad + li * lhs[i], widths[i] - pad * 2, {
            size,
            bold: !!cols[i].bold,
            color,
            align: cols[i].align || 'start',
          });
        });
      });
      y += rowH;
    });
    y += 6;
  };

  const bullets = (items, { color = PDF_COLORS.body, dot = PDF_COLORS.brand } = {}) => {
    items.forEach((item) => {
      const lines = wrap(item, CW - 8, 10, false);
      const lh = lineHeight(10, hasArabic(item));
      ensureSpace(lh + 1);
      doc.setFillColor(...dot);
      doc.circle(rtl ? M + CW - 2 : M + 2, y + lh / 2, 0.9, 'F');
      lines.forEach((line) => {
        ensureSpace(lh);
        drawLine(line, rtl ? M : M + 6, y, CW - 6, { size: 10, color });
        y += lh;
      });
      y += 1.2;
    });
    y += 3;
  };

  // Shaded call-out box with a paragraph inside.
  const callout = (value, { tone = PDF_COLORS.brand, soft = PDF_COLORS.brandSoft } = {}) => {
    const lines = wrap(value, CW - 12, 10, false);
    const lh = lineHeight(10, hasArabic(value));
    const h = lines.length * lh + 8;
    if (y + h > BOTTOM && h < BOTTOM - 30) newPage();
    doc.setFillColor(...soft);
    doc.roundedRect(M, y, CW, Math.min(h, BOTTOM - y), 2.5, 2.5, 'F');
    doc.setFillColor(...tone);
    doc.rect(rtl ? M + CW - 1.2 : M, y, 1.2, Math.min(h, BOTTOM - y), 'F');
    y += 4;
    lines.forEach((line) => {
      ensureSpace(lh);
      drawLine(line, M + 6, y, CW - 12, { size: 10, color: PDF_COLORS.ink });
      y += lh;
    });
    y += 8;
  };

  // Classic summary strip: equal boxes with a centered label and value (e.g. Student | Assignment | Grade).
  const summaryBox = (items, { widths } = {}) => {
    const h = 22;
    ensureSpace(h + 6);
    const ws = (widths || items.map(() => 1 / items.length)).map((f) => f * CW);
    const ordered = rtl ? [...items].reverse() : items;
    const orderedW = rtl ? [...ws].reverse() : ws;
    doc.setDrawColor(...PDF_COLORS.line);
    doc.roundedRect(M, y, CW, h, 3, 3, 'S');
    let x = M;
    ordered.forEach((item, i) => {
      const w = orderedW[i];
      if (i > 0) doc.line(x, y, x, y + h);
      drawLine(item.label, x + 3, y + 4, w - 6, { size: 8, bold: true, color: PDF_COLORS.muted, align: 'center' });
      const value = wrap(item.value || 'N/A', w - 8, 10.5, true)[0] || 'N/A';
      drawLine(value, x + 4, y + 11, w - 8, { size: 10.5, bold: true, color: PDF_COLORS.ink, align: 'center' });
      x += w;
    });
    y += h + 8;
  };

  // Classic framed body: everything after this call sits inside a rounded border on every page.
  const beginFrame = (label) => {
    if (label) {
      ensureSpace(30);
      drawLine(label, M, y, CW, { size: 12, bold: true, color: PDF_COLORS.ink });
      y += 7;
    }
    frames.active = true;
    frames[doc.getNumberOfPages()] = y;
    M = PAGE_M + 6;
    CW = W - M * 2;
    y += 7;
  };

  // Plain bold heading with a thin rule underneath (classic look).
  const heading = (label) => {
    ensureSpace(16);
    y += 2;
    drawLine(label, M, y, CW, { size: 11.5, bold: true, color: PDF_COLORS.ink });
    y += lineHeight(11.5, hasArabic(label)) + 0.5;
    doc.setDrawColor(...PDF_COLORS.line);
    doc.line(M, y, M + CW, y);
    y += 4;
  };

  // One question: label + marks on one line, "lost" note, then the reason paragraph.
  const questionBlock = ({ label, marks, details, reason, reasonLabel }) => {
    const reasonLines = reason ? wrap(reason, CW - 4, 10, false) : [];
    const rlh = lineHeight(10, hasArabic(reason));
    ensureSpace(14 + Math.min(3, reasonLines.length) * rlh);
    const marksW = 40;
    drawLine(label, rtl ? M + marksW : M, y, CW - marksW, { size: 10.5, bold: true, color: PDF_COLORS.ink });
    if (marks) {
      drawLine(marks, rtl ? M : M + CW - marksW, y, marksW, { size: 10.5, bold: true, color: PDF_COLORS.ink, align: 'end' });
    }
    y += lineHeight(10.5, hasArabic(label)) + 0.5;
    if (details) {
      drawLine(details, M, y, CW, { size: 8.5, color: PDF_COLORS.muted });
      y += lineHeight(8.5, hasArabic(details)) + 0.8;
    }
    if (reasonLines.length) {
      if (reasonLabel) {
        ensureSpace(rlh);
        drawLine(reasonLabel, M, y, CW, { size: 9, bold: true, color: PDF_COLORS.body });
        y += lineHeight(9, hasArabic(reasonLabel));
      }
      reasonLines.forEach((line) => {
        ensureSpace(rlh);
        drawLine(line, M, y, CW, { size: 10, color: PDF_COLORS.body });
        y += rlh;
      });
    }
    y += 2.5;
    doc.setDrawColor(...PDF_COLORS.line);
    doc.line(M, y, M + CW, y);
    y += 4.5;
  };

  let finalized = false;
  const finalize = () => {
    if (finalized) return;
    finalized = true;
    const pages = doc.getNumberOfPages();
    const lastBottom = Math.min(BOTTOM + 2, y + 2);
    for (let i = 1; i <= pages; i += 1) {
      doc.setPage(i);
      if (classic && frames[i] !== undefined) {
        doc.setDrawColor(...PDF_COLORS.line);
        doc.setLineWidth(0.3);
        doc.roundedRect(PAGE_M, frames[i], W - PAGE_M * 2, (i === pages ? lastBottom : BOTTOM + 2) - frames[i], 3, 3, 'S');
        doc.setLineWidth(0.2);
      }
      doc.setDrawColor(...PDF_COLORS.line);
      if (!classic) doc.line(PAGE_M, H - 12, W - PAGE_M, H - 12);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...PDF_COLORS.muted);
      const pageLabel = `${i} / ${pages}`;
      doc.text(pageLabel, rtl ? PAGE_M : W - PAGE_M, H - 7, { align: rtl ? 'left' : 'right' });
      drawLine(footerText, rtl ? W / 2 : PAGE_M, H - 9.6, W / 2 - PAGE_M, {
        size: 8,
        color: PDF_COLORS.muted,
        align: 'start',
      });
    }
  };

  header();

  return {
    doc,
    rtl,
    get y() {
      return y;
    },
    set y(v) {
      y = v;
    },
    margin: M,
    contentWidth: CW,
    text,
    sectionTitle,
    infoGrid,
    scoreCard,
    table,
    bullets,
    callout,
    summaryBox,
    beginFrame,
    heading,
    questionBlock,
    ensureSpace,
    finalize,
    save: (fileName) => {
      finalize();
      doc.save(fileName);
    },
    output: (type = 'blob') => {
      finalize();
      return doc.output(type);
    },
  };
};

export const safeFileName = (value, fallback = 'report') =>
  (String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9؀-ۿ]+/g, '-')
    .replace(/(^-|-$)+/g, '') || fallback);
