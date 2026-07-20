// Rendu des pages PDF avec pdf.js.
// Chaque page = un <canvas> de rendu + une couche d'annotation superposée
// + éventuellement une couche de champs de formulaire (inputs HTML réels).

import { state, addSource, getSource } from './state.js';
import { createAnnotationCanvas, clearSelection } from './annotation-layer.js';
import { buildFormLayer } from './forms.js';

pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.7.76/pdf.worker.min.js';

const pagesWrapper = document.getElementById('pages-wrapper');

/**
 * Charge un PDF. Par défaut, remplace le document courant.
 * Avec { append: true }, ajoute ses pages à la suite du document courant
 * (fusion) sans toucher aux pages déjà présentes.
 */
export async function loadPdf(fileOrBytes, fileName, { append = false } = {}) {
  const bytes = fileOrBytes instanceof File
    ? new Uint8Array(await fileOrBytes.arrayBuffer())
    : fileOrBytes;

  const bytesForPdfjs = bytes.slice(); // pdf.js "consomme" son buffer

  const pdfDoc = await pdfjsLib.getDocument({ data: bytesForPdfjs }).promise;
  const sourceId = addSource({ pdfDoc, bytes, fileName });

  const newPages = Array.from({ length: pdfDoc.numPages }, (_, i) => ({
    sourceId,
    originalIndex: i,
    rotation: 0,
    deleted: false,
    annotations: [],
  }));

  if (append) {
    state.pages.push(...newPages);
  } else {
    state.pages = newPages;
    state.scale = 1.0;
    state.currentPageIndex = 0;
  }

  await renderAllPages();
  return sourceId;
}

export async function renderAllPages() {
  clearSelection();
  pagesWrapper.innerHTML = '';

  for (const pageState of state.pages) {
    if (pageState.deleted) continue;
    await renderSinglePage(pageState);
  }
}

async function renderSinglePage(pageState) {
  const source = getSource(pageState.sourceId);
  const page = await source.pdfDoc.getPage(pageState.originalIndex + 1);
  const rotation = (page.rotate + pageState.rotation) % 360;
  const viewport = page.getViewport({ scale: state.scale, rotation });

  const wrap = document.createElement('div');
  wrap.className = 'pdf-page-wrap';
  wrap.dataset.sourceId = pageState.sourceId;
  wrap.dataset.originalIndex = pageState.originalIndex;
  wrap.style.width = `${viewport.width}px`;
  wrap.style.height = `${viewport.height}px`;

  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  wrap.appendChild(canvas);

  // Couche d'annotation (texte, surlignage, dessin, image, signature)
  const annCanvas = createAnnotationCanvas(pageState, viewport);
  wrap.appendChild(annCanvas);

  // Couche de champs de formulaire (si le PDF en contient), toujours interactive
  const annotations = await page.getAnnotations({ intent: 'display' });
  const formFields = annotations.filter(a => a.fieldType && !a.hidden);
  if (formFields.length > 0) {
    source._hasFormFields = true;
    const formLayer = buildFormLayer(formFields, viewport, source);
    wrap.appendChild(formLayer);
  }

  pagesWrapper.appendChild(wrap);
}

export async function setZoom(newScale) {
  state.scale = Math.min(3, Math.max(0.25, newScale));
  await renderAllPages();
  return state.scale;
}

export function getPageCount() {
  return state.pages.filter(p => !p.deleted).length;
}
