// Panneau de miniatures : suppression, rotation et réordonnancement des pages
// par glisser-déposer. Fonctionne à travers plusieurs documents sources
// (fusion) : chaque page garde la trace de son document d'origine.

import { state, getSource } from './state.js';
import { renderAllPages } from './pdf-viewer.js';
import { recordHistory } from './history.js';

const thumbList = document.getElementById('thumbnails-list');
const thumbsPanel = document.getElementById('thumbnails-panel');

// Identifiant unique stable pour chaque page affichée (sourceId + originalIndex
// ne suffit plus seul comme clé DOM en cas de fusion avec doublons potentiels,
// mais reste unique en pratique ici puisqu'une page source n'apparaît qu'une fois).
function pageKey(pageState) {
  return `${pageState.sourceId}::${pageState.originalIndex}`;
}

export async function renderThumbnails() {
  thumbList.innerHTML = '';
  const visiblePages = state.pages.filter(p => !p.deleted);

  for (let displayIndex = 0; displayIndex < visiblePages.length; displayIndex++) {
    const pageState = visiblePages[displayIndex];
    const item = await buildThumbItem(pageState, displayIndex + 1);
    thumbList.appendChild(item);
  }
}

async function buildThumbItem(pageState, displayNumber) {
  const source = getSource(pageState.sourceId);
  const page = await source.pdfDoc.getPage(pageState.originalIndex + 1);
  const rotation = (page.rotate + pageState.rotation) % 360;
  const viewport = page.getViewport({ scale: 0.18, rotation });

  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;

  const item = document.createElement('div');
  item.className = 'thumb-item';
  item.draggable = true;
  item.dataset.key = pageKey(pageState);
  item.title = 'Clic : pivoter · Double-clic : supprimer';

  const label = document.createElement('span');
  label.className = 'thumb-label';
  label.textContent = displayNumber;

  item.appendChild(canvas);
  item.appendChild(label);

  item.addEventListener('click', async () => {
    recordHistory();
    pageState.rotation = (pageState.rotation + 90) % 360;
    await renderAllPages();
    await renderThumbnails();
  });

  item.addEventListener('dblclick', async () => {
    if (confirm(`Supprimer la page ${displayNumber} ?`)) {
      recordHistory();
      pageState.deleted = true;
      await renderAllPages();
      await renderThumbnails();
    }
  });

  attachDragReorder(item);

  return item;
}

function attachDragReorder(item) {
  item.addEventListener('dragstart', () => item.classList.add('dragging'));
  item.addEventListener('dragend', () => item.classList.remove('dragging'));
  item.addEventListener('dragover', (e) => e.preventDefault());

  item.addEventListener('drop', async (e) => {
    e.preventDefault();
    const draggingItem = thumbList.querySelector('.dragging');
    if (!draggingItem || draggingItem === item) return;

    recordHistory();
    reorderPages(draggingItem.dataset.key, item.dataset.key);
    await renderAllPages();
    await renderThumbnails();
  });
}

function reorderPages(draggedKey, targetKey) {
  const fromIdx = state.pages.findIndex(p => pageKey(p) === draggedKey);
  const toIdx = state.pages.findIndex(p => pageKey(p) === targetKey);
  if (fromIdx === -1 || toIdx === -1) return;

  const [moved] = state.pages.splice(fromIdx, 1);
  const newToIdx = state.pages.findIndex(p => pageKey(p) === targetKey);
  state.pages.splice(newToIdx, 0, moved);
}

export function showThumbnailsPanel() {
  thumbsPanel.hidden = false;
}

export function hideThumbnailsPanel() {
  thumbsPanel.hidden = true;
}
