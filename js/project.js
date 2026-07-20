// Projet non-destructif : sauvegarde l'état complet d'édition (PDF source(s)
// encodés en base64 + pages/rotations/suppressions/annotations/valeurs de
// formulaire) dans un fichier .pdfproj (JSON). Permet de reprendre l'édition
// plus tard sans avoir aplati/perdu les annotations, contrairement à l'export
// PDF final qui, lui, est toujours destructif (cf. limites du projet).

import { state, addSource } from './state.js';
import { renderAllPages } from './pdf-viewer.js';

const PROJECT_VERSION = 1;

export async function saveProject() {
  if (state.sources.length === 0) {
    throw new Error('Aucun document ouvert.');
  }

  const project = {
    version: PROJECT_VERSION,
    savedAt: new Date().toISOString(),
    sources: state.sources.map(s => ({
      id: s.id,
      fileName: s.fileName,
      bytesBase64: bytesToBase64(s.bytes),
      formValues: s.formValues,
    })),
    pages: state.pages,
    scale: state.scale,
  };

  const json = JSON.stringify(project);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const base = (state.sources[0]?.fileName || 'document').replace(/\.pdf$/i, '');
  a.download = `${base}.pdfproj`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function loadProject(file) {
  const text = await file.text();
  const project = JSON.parse(text);

  if (!project.version || !Array.isArray(project.sources) || !Array.isArray(project.pages)) {
    throw new Error('Fichier de projet invalide.');
  }

  // Recharge chaque source PDF (nouveaux id générés par addSource) et construit
  // une table de correspondance ancien id -> nouvel id pour remapper les pages.
  const idMap = new Map();

  for (const savedSource of project.sources) {
    const bytes = base64ToBytes(savedSource.bytesBase64);
    const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
    const newId = addSource({ pdfDoc, bytes, fileName: savedSource.fileName });
    const source = state.sources.find(s => s.id === newId);
    source.formValues = savedSource.formValues || {};
    idMap.set(savedSource.id, newId);
  }

  state.pages = project.pages.map(p => ({
    ...p,
    sourceId: idMap.get(p.sourceId),
  }));

  state.scale = project.scale || 1.0;
  state.currentPageIndex = 0;

  await renderAllPages();

  return {
    fileName: project.sources[0]?.fileName || 'projet',
    savedAt: project.savedAt,
  };
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
