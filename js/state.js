// État global partagé entre les modules.
//
// state.sources : un document PDF chargé = une "source" (permet la fusion :
// plusieurs sources peuvent coexister, leurs pages étant mélangées dans state.pages).
// state.pages    : liste ordonnée des pages affichées, chacune référençant sa source.

let sourceCounter = 0;

export const state = {
  sources: [],  // { id, pdfDoc (proxy pdf.js), bytes (Uint8Array), fileName, formValues: {} }
  scale: 1.0,
  currentTool: 'select',
  currentPageIndex: 0,
  pages: [],    // { sourceId, originalIndex, rotation, deleted, annotations: [] }
  pendingImageData: null, // { dataUrl, naturalWidth, naturalHeight } en attente de placement (image/signature)
};

export function resetState() {
  state.sources = [];
  state.scale = 1.0;
  state.currentTool = 'select';
  state.currentPageIndex = 0;
  state.pages = [];
  state.pendingImageData = null;
}

export function addSource({ pdfDoc, bytes, fileName }) {
  const id = `src-${++sourceCounter}`;
  state.sources.push({ id, pdfDoc, bytes, fileName, formValues: {} });
  return id;
}

export function getSource(sourceId) {
  return state.sources.find(s => s.id === sourceId);
}

export function getVisiblePages() {
  return state.pages.filter(p => !p.deleted);
}

export function hasAnyFormFields() {
  // Rempli dynamiquement par forms.js pendant le rendu
  return state.sources.some(s => s._hasFormFields);
}
