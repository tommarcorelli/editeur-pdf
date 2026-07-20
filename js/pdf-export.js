// Génère le PDF final via pdf-lib.
//
// Stratégie (supporte la fusion de plusieurs documents sources) :
//  1. Pour CHAQUE document source utilisé, on l'ouvre une fois avec pdf-lib,
//     on y applique rotations + annotations aplaties + remplissage de
//     formulaire sur SES pages d'origine.
//  2. On assemble le document final en copiant les pages traitées, dans
//     l'ordre d'affichage courant (state.pages), depuis chaque source.
//
// C'est ce qui permet en un seul passage : fusion, réordonnancement,
// suppression, rotation, formulaires et annotations, sans jongler avec des
// API de réordonnancement bas niveau.

import { state, getSource } from './state.js';

const { PDFDocument, rgb, degrees, PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup } = window.PDFLib;

/**
 * @param {Array} customPageList - sous-ensemble optionnel de state.pages
 *   (utilisé pour la découpe : n'exporte qu'une plage de pages). Par défaut,
 *   exporte toutes les pages visibles dans l'ordre courant.
 * @param {string} customFileName - nom de fichier optionnel.
 */
export async function exportPdf(customPageList = null, customFileName = null) {
  const pageList = customPageList || state.pages.filter(p => !p.deleted);

  // Regroupe les pages à exporter par document source
  const bySource = new Map();
  for (const pageState of pageList) {
    if (!bySource.has(pageState.sourceId)) bySource.set(pageState.sourceId, []);
    bySource.get(pageState.sourceId).push(pageState);
  }

  // Traite chaque source indépendamment : rotation, annotations, formulaire
  const processedDocs = new Map();
  for (const [sourceId, statesForSource] of bySource) {
    const source = getSource(sourceId);
    const doc = await PDFDocument.load(source.bytes);

    for (const pageState of statesForSource) {
      const page = doc.getPage(pageState.originalIndex);
      if (pageState.rotation) {
        page.setRotation(degrees((page.getRotation().angle + pageState.rotation) % 360));
      }
      for (const ann of pageState.annotations) {
        await drawAnnotationOnPage(doc, page, ann);
      }
    }

    if (source.formValues && Object.keys(source.formValues).length > 0) {
      fillAndFlattenForm(doc, source.formValues);
    }

    processedDocs.set(sourceId, doc);
  }

  // Assemble le document final dans l'ordre d'affichage courant
  const outDoc = await PDFDocument.create();
  for (const pageState of pageList) {
    const doc = processedDocs.get(pageState.sourceId);
    const [copied] = await outDoc.copyPages(doc, [pageState.originalIndex]);
    outDoc.addPage(copied);
  }

  const bytes = await outDoc.save();
  downloadBlob(bytes, customFileName || suggestExportName());
}

/**
 * Export d'une plage de pages uniquement (découpe), en se basant sur les
 * positions d'affichage courantes (1-based), ex. "1-3,5".
 */
export async function exportPageRange(rangeSpec) {
  const visiblePages = state.pages.filter(p => !p.deleted);
  const indices = parseRangeSpec(rangeSpec, visiblePages.length);
  if (indices.length === 0) {
    throw new Error('Plage de pages invalide.');
  }
  const subset = indices.map(i => visiblePages[i - 1]);
  const base = (state.sources[0]?.fileName || 'document').replace(/\.pdf$/i, '');
  await exportPdf(subset, `${base}-extrait.pdf`);
}

function parseRangeSpec(spec, maxPage) {
  const result = new Set();
  const parts = spec.split(',').map(s => s.trim()).filter(Boolean);
  for (const part of parts) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) continue;
    const start = parseInt(m[1], 10);
    const end = m[2] ? parseInt(m[2], 10) : start;
    for (let i = Math.max(1, start); i <= Math.min(maxPage, end); i++) result.add(i);
  }
  return [...result].sort((a, b) => a - b);
}

async function drawAnnotationOnPage(doc, page, ann) {
  if (ann.type === 'text') {
    const [x, y] = ann.pdfPoint;
    page.drawText(ann.text, { x, y: y - ann.fontSize, size: ann.fontSize, color: hexToRgb(ann.color) });
  } else if (ann.type === 'highlight') {
    const [[x1, y1], [x2, y2]] = ann.pdfRect;
    page.drawRectangle({
      x: Math.min(x1, x2), y: Math.min(y1, y2),
      width: Math.abs(x2 - x1), height: Math.abs(y2 - y1),
      color: hexToRgb(ann.color), opacity: 0.4,
    });
  } else if (ann.type === 'draw') {
    for (let i = 1; i < ann.points.length; i++) {
      const [x1, y1] = ann.points[i - 1];
      const [x2, y2] = ann.points[i];
      page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 2, color: hexToRgb(ann.color) });
    }
  } else if (ann.type === 'image') {
    const [[x1, y1], [x2, y2]] = ann.pdfRect;
    const embedded = await embedImageAuto(doc, ann.dataUrl);
    page.drawImage(embedded, {
      x: Math.min(x1, x2), y: Math.min(y1, y2),
      width: Math.abs(x2 - x1), height: Math.abs(y2 - y1),
    });
  }
}

async function embedImageAuto(doc, dataUrl) {
  const isPng = dataUrl.startsWith('data:image/png');
  const base64 = dataUrl.split(',')[1];
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  return isPng ? doc.embedPng(bytes) : doc.embedJpg(bytes);
}

function fillAndFlattenForm(doc, formValues) {
  const form = doc.getForm();
  for (const [name, value] of Object.entries(formValues)) {
    try {
      const field = form.getField(name);
      if (field instanceof PDFTextField) {
        field.setText(String(value ?? ''));
      } else if (field instanceof PDFCheckBox) {
        value ? field.check() : field.uncheck();
      } else if (field instanceof PDFDropdown) {
        if (value) field.select(value);
      } else if (field instanceof PDFRadioGroup) {
        if (value) field.select(value);
      }
    } catch (err) {
      console.warn(`Champ de formulaire "${name}" introuvable ou non pris en charge :`, err);
    }
  }
  try {
    form.flatten();
  } catch (err) {
    console.warn('Aplatissement du formulaire partiellement échoué :', err);
  }
}

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function suggestExportName() {
  const base = (state.sources[0]?.fileName || 'document').replace(/\.pdf$/i, '');
  const suffix = state.sources.length > 1 ? '-fusionne' : '-modifie';
  return `${base}${suffix}.pdf`;
}

function downloadBlob(bytes, fileName) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
