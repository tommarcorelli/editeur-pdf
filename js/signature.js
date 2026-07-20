// Petite modale avec un pavé de dessin pour créer une signature à main levée.
// Résultat : une image PNG à fond transparent, stockée dans state.pendingImageData
// puis placée sur la page comme une annotation "image" au clic suivant.

import { state } from './state.js';

let modalEl = null;

export function openSignaturePad(onSaved) {
  if (modalEl) modalEl.remove();

  modalEl = document.createElement('div');
  modalEl.className = 'modal-overlay';
  modalEl.innerHTML = `
    <div class="modal-box">
      <h3>Créer une signature</h3>
      <p class="modal-hint">Dessine ta signature ci-dessous avec la souris ou le doigt.</p>
      <canvas id="signature-pad" width="480" height="180"></canvas>
      <div class="modal-actions">
        <button id="sig-clear" class="btn">Effacer</button>
        <button id="sig-cancel" class="btn">Annuler</button>
        <button id="sig-save" class="btn btn-primary">Utiliser cette signature</button>
      </div>
    </div>
  `;
  document.body.appendChild(modalEl);

  const canvas = modalEl.querySelector('#signature-pad');
  const ctx = canvas.getContext('2d');
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#111';

  let drawing = false;
  let hasStroke = false;

  canvas.addEventListener('pointerdown', (e) => {
    drawing = true;
    hasStroke = true;
    const { x, y } = pos(canvas, e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const { x, y } = pos(canvas, e);
    ctx.lineTo(x, y);
    ctx.stroke();
  });
  window.addEventListener('pointerup', () => { drawing = false; });

  modalEl.querySelector('#sig-clear').addEventListener('click', () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasStroke = false;
  });

  modalEl.querySelector('#sig-cancel').addEventListener('click', closeModal);

  modalEl.querySelector('#sig-save').addEventListener('click', () => {
    if (!hasStroke) {
      alert("Dessine d'abord une signature avant de valider.");
      return;
    }
    const dataUrl = canvas.toDataURL('image/png');
    state.pendingImageData = { dataUrl, naturalWidth: canvas.width, naturalHeight: canvas.height };
    closeModal();
    onSaved?.();
  });
}

function pos(canvas, e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (canvas.width / rect.width),
    y: (e.clientY - rect.top) * (canvas.height / rect.height),
  };
}

function closeModal() {
  modalEl?.remove();
  modalEl = null;
}
