// Couche d'annotation : un <canvas> transparent superposé au rendu de chaque page.
//
// Les annotations sont stockées en coordonnées PDF (espace utilisateur, via
// viewport.convertToPdfPoint), pas en pixels canvas, pour rester correctes
// après un changement de zoom ou de rotation.

import { state } from './state.js';
import { recordHistory } from './history.js';

// Sélection courante (une seule à la fois, tous documents/pages confondus).
// Réinitialisée à chaque nouveau rendu complet (renderAllPages) puisque les
// canvas sont recréés à ce moment-là.
let selection = null; // { pageState, ctx, canvas, viewport, annotation }

export function clearSelection() {
  selection = null;
}

export function createAnnotationCanvas(pageState, viewport) {
  const canvas = document.createElement('canvas');
  canvas.className = 'annotation-canvas';
  canvas.width = viewport.width;
  canvas.height = viewport.height;

  const ctx = canvas.getContext('2d');

  for (const ann of pageState.annotations) {
    drawAnnotation(ctx, ann, viewport);
  }

  attachToolListeners(canvas, ctx, pageState, viewport);

  return canvas;
}

function attachToolListeners(canvas, ctx, pageState, viewport) {
  let isDrawing = false;
  let freehandPoints = [];
  let dragStart = null;

  canvas.addEventListener('pointerdown', (e) => {
    const tool = state.currentTool;
    const { x, y } = getCanvasPos(canvas, e);

    if (tool === 'select') {
      selectAt(pageState, ctx, canvas, viewport, x, y);
      return;
    }

    if (tool === 'text') {
      const text = prompt('Texte à ajouter :');
      if (text && text.trim()) {
        recordHistory();
        const ann = {
          type: 'text',
          text: text.trim(),
          color: '#e21c3d',
          fontSize: 16,
          pdfPoint: viewport.convertToPdfPoint(x, y),
        };
        pageState.annotations.push(ann);
        drawAnnotation(ctx, ann, viewport);
      }
      return;
    }

    if (tool === 'image' || tool === 'signature') {
      placeImageAnnotation(ctx, pageState, viewport, x, y);
      return;
    }

    if (tool === 'highlight' || tool === 'draw') {
      isDrawing = true;
      canvas.setPointerCapture(e.pointerId);
      if (tool === 'draw') {
        freehandPoints = [[x, y]];
      } else {
        dragStart = { x, y };
      }
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!isDrawing) return;
    const { x, y } = getCanvasPos(canvas, e);

    if (state.currentTool === 'draw') {
      const [lastX, lastY] = freehandPoints[freehandPoints.length - 1];
      ctx.strokeStyle = '#1c9bff';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(lastX, lastY);
      ctx.lineTo(x, y);
      ctx.stroke();
      freehandPoints.push([x, y]);
    } else if (state.currentTool === 'highlight') {
      redrawStatic(ctx, canvas, pageState, viewport);
      drawHighlightRect(ctx, dragStart.x, dragStart.y, x, y);
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (!isDrawing) return;
    isDrawing = false;
    const { x, y } = getCanvasPos(canvas, e);

    if (state.currentTool === 'draw') {
      if (freehandPoints.length > 1) {
        recordHistory();
        pageState.annotations.push({
          type: 'draw',
          color: '#1c9bff',
          points: freehandPoints.map(([px, py]) => viewport.convertToPdfPoint(px, py)),
        });
      }
      freehandPoints = [];
    } else if (state.currentTool === 'highlight') {
      recordHistory();
      pageState.annotations.push({
        type: 'highlight',
        color: '#ffe14d',
        pdfRect: [viewport.convertToPdfPoint(dragStart.x, dragStart.y), viewport.convertToPdfPoint(x, y)],
      });
      redrawStatic(ctx, canvas, pageState, viewport);
      dragStart = null;
    }
  });
}

// --- Sélection + suppression d'une annotation existante ---

function selectAt(pageState, ctx, canvas, viewport, x, y) {
  // Désélectionne proprement l'annotation précédente (potentiellement sur une autre page)
  if (selection) {
    redrawStatic(selection.ctx, selection.canvas, selection.pageState, selection.viewport);
  }

  const hit = hitTestAnnotation(pageState, viewport, x, y);
  if (!hit) {
    selection = null;
    return;
  }

  selection = { pageState, ctx, canvas, viewport, annotation: hit };
  redrawStatic(ctx, canvas, pageState, viewport);
  drawSelectionOutline(ctx, hit, viewport);
}

function deleteSelectedAnnotation() {
  if (!selection) return;
  const { pageState, ctx, canvas, viewport, annotation } = selection;
  const idx = pageState.annotations.indexOf(annotation);
  if (idx === -1) return;

  recordHistory();
  pageState.annotations.splice(idx, 1);
  selection = null;
  redrawStatic(ctx, canvas, pageState, viewport);
}

window.addEventListener('keydown', (e) => {
  if ((e.key === 'Delete' || e.key === 'Backspace') && selection) {
    // Évite de supprimer une annotation si l'utilisateur tape dans un champ de formulaire ou un input
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    e.preventDefault();
    deleteSelectedAnnotation();
  }
});

function hitTestAnnotation(pageState, viewport, x, y) {
  for (let i = pageState.annotations.length - 1; i >= 0; i--) {
    const ann = pageState.annotations[i];
    if (isPointOnAnnotation(ann, viewport, x, y)) return ann;
  }
  return null;
}

function isPointOnAnnotation(ann, viewport, x, y) {
  if (ann.type === 'text') {
    const [tx, ty] = viewport.convertToViewportPoint(ann.pdfPoint[0], ann.pdfPoint[1]);
    const approxWidth = ann.text.length * ann.fontSize * 0.55;
    return x >= tx - 2 && x <= tx + approxWidth + 2 && y >= ty - 2 && y <= ty + ann.fontSize * 1.3 + 2;
  }
  if (ann.type === 'highlight' || ann.type === 'image') {
    const [x1, y1] = viewport.convertToViewportPoint(ann.pdfRect[0][0], ann.pdfRect[0][1]);
    const [x2, y2] = viewport.convertToViewportPoint(ann.pdfRect[1][0], ann.pdfRect[1][1]);
    return x >= Math.min(x1, x2) && x <= Math.max(x1, x2) && y >= Math.min(y1, y2) && y <= Math.max(y1, y2);
  }
  if (ann.type === 'draw') {
    const pts = ann.points.map(([px, py]) => viewport.convertToViewportPoint(px, py));
    for (let i = 1; i < pts.length; i++) {
      if (distanceToSegment(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) < 8) return true;
    }
    return false;
  }
  return false;
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = x1 + t * dx, projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

function getAnnotationBounds(ann, viewport) {
  if (ann.type === 'text') {
    const [tx, ty] = viewport.convertToViewportPoint(ann.pdfPoint[0], ann.pdfPoint[1]);
    const approxWidth = ann.text.length * ann.fontSize * 0.55;
    return { x: tx, y: ty, w: approxWidth, h: ann.fontSize * 1.3 };
  }
  if (ann.type === 'highlight' || ann.type === 'image') {
    const [x1, y1] = viewport.convertToViewportPoint(ann.pdfRect[0][0], ann.pdfRect[0][1]);
    const [x2, y2] = viewport.convertToViewportPoint(ann.pdfRect[1][0], ann.pdfRect[1][1]);
    return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
  }
  if (ann.type === 'draw') {
    const pts = ann.points.map(([px, py]) => viewport.convertToViewportPoint(px, py));
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }
  return null;
}

function drawSelectionOutline(ctx, ann, viewport) {
  const b = getAnnotationBounds(ann, viewport);
  if (!b) return;
  ctx.save();
  ctx.strokeStyle = '#7c5cff';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
  ctx.restore();
}

/**
 * Place une image (ou une signature, qui est une image PNG transparente)
 * au point cliqué, avec une taille par défaut proportionnelle à l'image
 * source, plafonnée pour rester lisible sur la page.
 */
function placeImageAnnotation(ctx, pageState, viewport, canvasX, canvasY) {
  const pending = state.pendingImageData;
  if (!pending) {
    alert(state.currentTool === 'signature'
      ? "Crée d'abord ta signature avec le bouton dédié."
      : "Choisis d'abord une image à insérer.");
    return;
  }

  const maxDisplayWidth = state.currentTool === 'signature' ? 160 : 220;
  const ratio = pending.naturalHeight / pending.naturalWidth;
  const displayWidth = Math.min(maxDisplayWidth, pending.naturalWidth);
  const displayHeight = displayWidth * ratio;

  recordHistory();

  const ann = {
    type: 'image',
    dataUrl: pending.dataUrl,
    pdfRect: [
      viewport.convertToPdfPoint(canvasX, canvasY),
      viewport.convertToPdfPoint(canvasX + displayWidth, canvasY + displayHeight),
    ],
  };
  pageState.annotations.push(ann);

  const img = new Image();
  img.onload = () => {
    ctx.drawImage(img, canvasX, canvasY, displayWidth, displayHeight);
  };
  img.src = pending.dataUrl;
}

function getCanvasPos(canvas, e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function redrawStatic(ctx, canvas, pageState, viewport) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const ann of pageState.annotations) {
    drawAnnotation(ctx, ann, viewport);
  }
}

function drawAnnotation(ctx, ann, viewport) {
  if (ann.type === 'text') {
    const [x, y] = viewport.convertToViewportPoint(ann.pdfPoint[0], ann.pdfPoint[1]);
    ctx.fillStyle = ann.color;
    ctx.font = `${ann.fontSize}px sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(ann.text, x, y);
  } else if (ann.type === 'highlight') {
    const [x1, y1] = viewport.convertToViewportPoint(ann.pdfRect[0][0], ann.pdfRect[0][1]);
    const [x2, y2] = viewport.convertToViewportPoint(ann.pdfRect[1][0], ann.pdfRect[1][1]);
    drawHighlightRect(ctx, x1, y1, x2, y2);
  } else if (ann.type === 'draw') {
    const pts = ann.points.map(([px, py]) => viewport.convertToViewportPoint(px, py));
    ctx.strokeStyle = ann.color;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const [x, y] of pts.slice(1)) ctx.lineTo(x, y);
    ctx.stroke();
  } else if (ann.type === 'image') {
    const [x1, y1] = viewport.convertToViewportPoint(ann.pdfRect[0][0], ann.pdfRect[0][1]);
    const [x2, y2] = viewport.convertToViewportPoint(ann.pdfRect[1][0], ann.pdfRect[1][1]);
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
    };
    img.src = ann.dataUrl;
  }
}

function drawHighlightRect(ctx, x1, y1, x2, y2) {
  ctx.fillStyle = 'rgba(255, 225, 77, 0.4)';
  ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
}
