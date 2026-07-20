import { state, resetState } from './state.js';
import { loadPdf, setZoom, getPageCount, renderAllPages } from './pdf-viewer.js';
import { renderThumbnails, showThumbnailsPanel } from './page-manager.js';
import { exportPdf, exportPageRange } from './pdf-export.js';
import { recordHistory, undo, redo, canUndo, canRedo, clearHistory } from './history.js';
import { openSignaturePad } from './signature.js';
import { saveProject, loadProject } from './project.js';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch(console.error);
  });
}

const btnOpen = document.getElementById('btn-open');
const fileInput = document.getElementById('file-input');
const btnOpenProject = document.getElementById('btn-open-project');
const projectInput = document.getElementById('project-input');
const btnSaveProject = document.getElementById('btn-save-project');
const fileNameLabel = document.getElementById('file-name');

const dropZone = document.getElementById('drop-zone');
const viewerContainer = document.getElementById('viewer-container');
const pagesWrapper = document.getElementById('pages-wrapper');

const docTools = document.getElementById('doc-tools');
const saveTools = document.getElementById('save-tools');
const sideTools = document.getElementById('side-tools');
const formBanner = document.getElementById('form-banner');

const btnZoomIn = document.getElementById('btn-zoom-in');
const btnZoomOut = document.getElementById('btn-zoom-out');
const zoomLevelLabel = document.getElementById('zoom-level');

const btnPrevPage = document.getElementById('btn-prev-page');
const btnNextPage = document.getElementById('btn-next-page');
const pageIndicator = document.getElementById('page-indicator');

const btnUndo = document.getElementById('btn-undo');
const btnRedo = document.getElementById('btn-redo');

const btnMerge = document.getElementById('btn-merge');
const mergeFileInput = document.getElementById('merge-file-input');
const btnSplit = document.getElementById('btn-split');

const imageFileInput = document.getElementById('image-file-input');
const btnCreateSignature = document.getElementById('btn-create-signature');

const btnExport = document.getElementById('btn-export');

const btnToggleTools = document.getElementById('btn-toggle-tools');
const btnToggleThumbs = document.getElementById('btn-toggle-thumbs');
const mainArea = document.getElementById('main-area');
const toastContainer = document.getElementById('toast-container');

function toast(message, { error = false } = {}) {
  const el = document.createElement('div');
  el.className = `toast${error ? ' toast-error' : ''}`;
  el.innerHTML = `<svg class="icon"><use href="#icon-${error ? 'alert' : 'save'}"/></svg><span>${message}</span>`;
  toastContainer.appendChild(el);
  setTimeout(() => {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 220);
  }, 2600);
}

// --- Bascules mobiles (panneaux en drawers sous 900px) ---
btnToggleTools.addEventListener('click', () => {
  document.getElementById('side-tools').classList.toggle('open');
  document.getElementById('thumbnails-panel').classList.remove('open');
});
btnToggleThumbs.addEventListener('click', () => {
  document.getElementById('thumbnails-panel').classList.toggle('open');
  document.getElementById('side-tools').classList.remove('open');
});

// --- Ouverture de fichier ---

btnOpen.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (file) await handleFile(file);
  fileInput.value = '';
});

['dragenter', 'dragover'].forEach(evt =>
  dropZone.addEventListener(evt, (e) => { e.preventDefault(); dropZone.classList.add('drag-over'); })
);
['dragleave', 'drop'].forEach(evt =>
  dropZone.addEventListener(evt, (e) => { e.preventDefault(); dropZone.classList.remove('drag-over'); })
);
dropZone.addEventListener('drop', async (e) => {
  const file = e.dataTransfer.files[0];
  if (file && file.type === 'application/pdf') {
    await handleFile(file);
  } else {
    alert('Merci de déposer un fichier PDF.');
  }
});

async function handleFile(file) {
  try {
    resetState();
    clearHistory();
    await loadPdf(file, file.name);
    fileNameLabel.textContent = file.name;

    dropZone.hidden = true;
    viewerContainer.hidden = false;
    docTools.hidden = false;
    saveTools.hidden = false;
    sideTools.hidden = false;
    btnToggleTools.hidden = false;
    btnToggleThumbs.hidden = false;

    updateZoomLabel();
    updatePageIndicator();
    updateUndoRedoButtons();
    updateFormBanner();
    showThumbnailsPanel();
    await renderThumbnails();
  } catch (err) {
    console.error(err);
    alert("Impossible d'ouvrir ce PDF. Le fichier est peut-être corrompu ou protégé.");
  }
}

function updateFormBanner() {
  const hasForm = state.sources.some(s => s._hasFormFields);
  formBanner.hidden = !hasForm;
}

// --- Projet non-destructif (reprendre/sauvegarder l'état d'édition) ---

btnOpenProject.addEventListener('click', () => projectInput.click());

projectInput.addEventListener('change', async () => {
  const file = projectInput.files[0];
  projectInput.value = '';
  if (!file) return;

  try {
    resetState();
    clearHistory();
    const info = await loadProject(file);
    fileNameLabel.textContent = info.fileName;

    dropZone.hidden = true;
    viewerContainer.hidden = false;
    docTools.hidden = false;
    saveTools.hidden = false;
    sideTools.hidden = false;
    btnToggleTools.hidden = false;
    btnToggleThumbs.hidden = false;

    updateZoomLabel();
    updatePageIndicator();
    updateUndoRedoButtons();
    updateFormBanner();
    showThumbnailsPanel();
    await renderThumbnails();
    toast('Projet repris');
  } catch (err) {
    console.error(err);
    alert("Impossible de reprendre ce projet (fichier .pdfproj corrompu ou invalide).");
  }
});

btnSaveProject.addEventListener('click', async () => {
  try {
    await saveProject();
    toast('Projet sauvegardé');
  } catch (err) {
    console.error(err);
    alert(err.message || 'Erreur lors de la sauvegarde du projet.');
  }
});

// --- Fusion (ajouter un autre PDF à la suite) ---

btnMerge.addEventListener('click', () => {
  if (!state.sources.length) {
    alert("Ouvre d'abord un premier PDF avant de fusionner.");
    return;
  }
  mergeFileInput.click();
});

mergeFileInput.addEventListener('change', async () => {
  const file = mergeFileInput.files[0];
  mergeFileInput.value = '';
  if (!file) return;

  try {
    recordHistory();
    await loadPdf(file, file.name, { append: true });
    updatePageIndicator();
    updateUndoRedoButtons();
    updateFormBanner();
    await renderThumbnails();
    toast(`${file.name} fusionné`);
  } catch (err) {
    console.error(err);
    alert("Impossible de fusionner ce PDF (fichier corrompu ou protégé ?).");
  }
});

// --- Découpe (exporter une plage de pages) ---

btnSplit.addEventListener('click', async () => {
  const total = getPageCount();
  const spec = prompt(`Quelles pages exporter dans un nouveau PDF ? (ex: 1-3,5) — document actuel : ${total} pages`);
  if (!spec) return;
  try {
    await exportPageRange(spec);
  } catch (err) {
    console.error(err);
    alert(err.message || 'Plage de pages invalide.');
  }
});

// --- Zoom ---

btnZoomIn.addEventListener('click', async () => { await setZoom(state.scale + 0.15); updateZoomLabel(); });
btnZoomOut.addEventListener('click', async () => { await setZoom(state.scale - 0.15); updateZoomLabel(); });
function updateZoomLabel() { zoomLevelLabel.textContent = `${Math.round(state.scale * 100)}%`; }

// --- Navigation entre pages ---

btnPrevPage.addEventListener('click', () => navigateBy(-1));
btnNextPage.addEventListener('click', () => navigateBy(1));

function navigateBy(delta) {
  const wraps = Array.from(pagesWrapper.querySelectorAll('.pdf-page-wrap'));
  if (wraps.length === 0) return;
  const containerTop = document.getElementById('main-area').scrollTop;
  let currentIdx = wraps.findIndex(w => w.offsetTop + w.offsetHeight / 2 > containerTop);
  if (currentIdx === -1) currentIdx = 0;
  const targetIdx = Math.min(wraps.length - 1, Math.max(0, currentIdx + delta));
  wraps[targetIdx].scrollIntoView({ behavior: 'smooth', block: 'start' });
  state.currentPageIndex = targetIdx;
  updatePageIndicator();
}

function updatePageIndicator() {
  pageIndicator.textContent = `${state.currentPageIndex + 1} / ${getPageCount()}`;
}

// --- Undo / Redo ---

btnUndo.addEventListener('click', async () => {
  if (undo()) {
    await renderAllPages();
    await renderThumbnails();
    updatePageIndicator();
    updateUndoRedoButtons();
  }
});

btnRedo.addEventListener('click', async () => {
  if (redo()) {
    await renderAllPages();
    await renderThumbnails();
    updatePageIndicator();
    updateUndoRedoButtons();
  }
});

function updateUndoRedoButtons() {
  btnUndo.disabled = !canUndo();
  btnRedo.disabled = !canRedo();
}

window.addEventListener('keydown', async (e) => {
  if (!(e.ctrlKey || e.metaKey)) return;
  if (e.key === 'z' && !e.shiftKey) {
    e.preventDefault();
    if (undo()) { await renderAllPages(); await renderThumbnails(); updateUndoRedoButtons(); }
  } else if (e.key === 'y' || (e.key === 'z' && e.shiftKey)) {
    e.preventDefault();
    if (redo()) { await renderAllPages(); await renderThumbnails(); updateUndoRedoButtons(); }
  }
});

// --- Sélection d'outil d'annotation ---

sideTools.addEventListener('click', (e) => {
  const btn = e.target.closest('.tool-btn');
  if (!btn) return;
  const tool = btn.dataset.tool;
  if (!tool) return; // ex: bouton "créer signature", géré séparément

  if (tool === 'rotate-page' || tool === 'delete-page') {
    handlePageAction(tool);
    return;
  }

  if (tool === 'image') {
    imageFileInput.click();
  }

  sideTools.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  state.currentTool = tool;
  mainArea.dataset.tool = tool;
  sideTools.classList.remove('open');
});

imageFileInput.addEventListener('change', () => {
  const file = imageFileInput.files[0];
  imageFileInput.value = '';
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      state.pendingImageData = {
        dataUrl: reader.result,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
      };
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
});

btnCreateSignature.addEventListener('click', () => {
  openSignaturePad(() => {
    sideTools.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
    state.currentTool = 'signature';
    mainArea.dataset.tool = 'signature';
    alert('Signature prête : clique sur la page à l\'endroit où la placer.');
  });
});

function handlePageAction(action) {
  const visiblePages = state.pages.filter(p => !p.deleted);
  const pageState = visiblePages[state.currentPageIndex];
  if (!pageState) return;

  if (action === 'rotate-page') {
    recordHistory();
    pageState.rotation = (pageState.rotation + 90) % 360;
  } else if (action === 'delete-page') {
    if (!confirm(`Supprimer la page ${state.currentPageIndex + 1} ?`)) return;
    recordHistory();
    pageState.deleted = true;
  }

  renderAllPages().then(async () => {
    await renderThumbnails();
    updatePageIndicator();
    updateUndoRedoButtons();
  });
}

// --- Export ---

btnExport.addEventListener('click', async () => {
  try {
    await exportPdf();
    toast('PDF enregistré');
  } catch (err) {
    console.error(err);
    alert("Erreur lors de l'export du PDF.");
  }
});
