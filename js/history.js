// Undo/redo multi-niveaux : on garde un historique de snapshots JSON de
// state.pages (suppression/rotation/réordonnancement/annotations). Simple et
// fiable pour une v1 : pas de "commandes" à inverser individuellement.

import { state } from './state.js';

const MAX_HISTORY = 50;
let undoStack = [];
let redoStack = [];

function snapshot() {
  return JSON.stringify(state.pages);
}

/** À appeler AVANT toute mutation de state.pages (annotation, rotation, suppression, réordonnancement). */
export function recordHistory() {
  undoStack.push(snapshot());
  if (undoStack.length > MAX_HISTORY) undoStack.shift();
  redoStack = [];
}

export function canUndo() {
  return undoStack.length > 0;
}

export function canRedo() {
  return redoStack.length > 0;
}

export function undo() {
  if (!canUndo()) return false;
  redoStack.push(snapshot());
  state.pages = JSON.parse(undoStack.pop());
  return true;
}

export function redo() {
  if (!canRedo()) return false;
  undoStack.push(snapshot());
  state.pages = JSON.parse(redoStack.pop());
  return true;
}

export function clearHistory() {
  undoStack = [];
  redoStack = [];
}
