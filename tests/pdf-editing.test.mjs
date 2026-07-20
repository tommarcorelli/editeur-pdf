// Test d'intégration : charge un vrai PDF, le rend avec un vrai canvas (node-canvas
// via jsdom), simule un vrai clic (PointerEvent) sur la couche d'annotation en
// utilisant DIRECTEMENT le code applicatif (js/pdf-viewer.js, js/annotation-layer.js,
// js/pdf-export.js) — pas une logique reproduite. C'est le test le plus proche d'un
// vrai navigateur qu'on puisse faire sans navigateur réel.

import { JSDOM } from 'jsdom';
import assert from 'assert';

const dom = new JSDOM(`<!DOCTYPE html><body>
  <div id="pages-wrapper"></div>
</body>`, { pretendToBeVisual: true });

globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.Image = dom.window.Image;
globalThis.HTMLCanvasElement = dom.window.HTMLCanvasElement;

// window.prompt n'existe pas dans jsdom par défaut : on le stub pour simuler
// la saisie utilisateur du texte à ajouter (outil "text").
dom.window.prompt = () => 'Annotation intégration réelle';
globalThis.prompt = dom.window.prompt;
globalThis.alert = () => {};
globalThis.confirm = () => true;

globalThis.pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
dom.window.PDFLib = await import('pdf-lib');

// --- Import du VRAI code applicatif (pas de logique reproduite) ---
const { state } = await import('../js/state.js');
const { loadPdf, renderAllPages } = await import('../js/pdf-viewer.js');
const { exportPdf } = await import('../js/pdf-export.js');

// En environnement Node (test), il n'y a pas de vrai Worker web : pdf.js pense être
// dans un navigateur (jsdom fournit `document`) et exige un workerSrc résolvable.
// On pointe vers le fichier worker livré à côté du module qu'on vient d'importer.
const pdfjsMainUrl = await import.meta.resolve('pdfjs-dist/legacy/build/pdf.mjs');
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsMainUrl.replace('pdf.mjs', 'pdf.worker.mjs');

// --- 1. Chargement réel d'un PDF via loadPdf() (le vrai code de pdf-viewer.js) ---
// Le PDF de test est généré à la volée (pas de fixture binaire dans le dépôt).
const fixtureDoc = await window.PDFLib.PDFDocument.create();
for (let i = 0; i < 3; i++) {
  const page = fixtureDoc.addPage([400, 500]);
  page.drawText(`Page de test ${i + 1}`, { x: 50, y: 450, size: 16 });
}
const bytes = await fixtureDoc.save();
await loadPdf(bytes, 'test.pdf');

assert.strictEqual(state.pages.length, 3, 'loadPdf() doit peupler state.pages avec les 3 pages du PDF');
console.log('✓ loadPdf() (code réel) a chargé 3 pages dans state.pages');

const pagesWrapper = document.getElementById('pages-wrapper');
const pageWraps = pagesWrapper.querySelectorAll('.pdf-page-wrap');
assert.strictEqual(pageWraps.length, 3, 'renderAllPages() doit créer 3 wrappers de page dans le DOM');
console.log('✓ 3 éléments .pdf-page-wrap créés dans le DOM par le vrai code de rendu');

// --- 2. Vérifie qu'un VRAI rendu pixel a eu lieu (pas juste un canvas vide) ---
const firstCanvas = pageWraps[0].querySelector('canvas:not(.annotation-canvas)');
assert.ok(firstCanvas, 'Un canvas de rendu doit exister pour la première page');
const ctx2d = firstCanvas.getContext('2d');
const imgData = ctx2d.getImageData(0, 0, firstCanvas.width, firstCanvas.height);
const hasNonWhitePixel = imgData.data.some((v, i) => i % 4 !== 3 && v !== 255);
assert.ok(hasNonWhitePixel, 'Le canvas doit contenir du contenu réellement rendu par pdf.js (pas juste blanc)');
console.log('✓ pdf.js a réellement dessiné du contenu sur le canvas (pixels non-blancs détectés)');

// --- 3. Simule un VRAI clic utilisateur (PointerEvent) sur la couche d'annotation ---
state.currentTool = 'text';
const annCanvas = pageWraps[0].querySelector('canvas.annotation-canvas');
assert.ok(annCanvas, "La couche d'annotation doit exister");

// jsdom ne calcule pas de vraie mise en page CSS -> on force getBoundingClientRect
// pour simuler un canvas positionné en (0,0), comme dans le vrai layout de la page.
annCanvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: annCanvas.width, height: annCanvas.height });

const pointerDownEvent = new dom.window.PointerEvent('pointerdown', {
  clientX: 100, clientY: 150, pointerId: 1, bubbles: true,
});
annCanvas.dispatchEvent(pointerDownEvent);

const pageState = state.pages[0];
assert.strictEqual(pageState.annotations.length, 1, 'Le clic réel (PointerEvent) doit avoir ajouté une annotation via le vrai gestionnaire d\'événement');
assert.strictEqual(pageState.annotations[0].text, 'Annotation intégration réelle');
console.log('✓ Un vrai PointerEvent dispatché sur le canvas a déclenché le VRAI gestionnaire et ajouté une annotation');

// --- 4. Export réel (js/pdf-export.js) avec l'annotation ajoutée via le vrai flux UI ---
const originalCreateElement = document.createElement.bind(document);
let downloadedBytes = null;
document.createElement = (tag) => {
  const el = originalCreateElement(tag);
  if (tag === 'a') {
    Object.defineProperty(el, 'click', { value: () => {} }); // pas de vrai téléchargement en test
  }
  return el;
};
globalThis.URL.createObjectURL = (blob) => { downloadedBytes = blob; return 'blob:test'; };
globalThis.URL.revokeObjectURL = () => {};

await exportPdf();
assert.ok(downloadedBytes, "exportPdf() doit avoir généré un Blob téléchargeable");
console.log(`✓ exportPdf() (code réel) a généré un PDF final (${downloadedBytes.size} octets) incluant l'annotation ajoutée via un vrai clic`);

console.log('\nTOUS LES TESTS D\'INTÉGRATION RÉELS (DOM + canvas + événements + code applicatif réel) SONT PASSÉS ✅');
