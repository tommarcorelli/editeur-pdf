# Éditeur PDF

PWA en JavaScript vanilla (sans build) pour visualiser et modifier des fichiers PDF directement dans le navigateur, hors-ligne.

## Fonctionnalités

- **Visualisation** : rendu des pages (pdf.js), zoom, navigation.
- **Annotations** (par-dessus le contenu existant, pas de réédition du texte natif) :
  - Texte libre
  - Surlignage (rectangle)
  - Dessin libre
  - Insertion d'image (PNG/JPEG)
  - Signature manuscrite (pavé de dessin dédié)
- **Gestion des pages** : suppression, rotation, réordonnancement par glisser-déposer (miniatures).
- **Fusion** : ajouter les pages d'un autre PDF à la suite du document courant.
- **Découpe** : exporter une plage de pages (`1-3,5`) dans un nouveau fichier.
- **Formulaires PDF** : détection automatique des champs (texte, case à cocher, liste déroulante, radio), remplissage direct sur la page, aplatissement à l'export.
- **Undo/redo** multi-niveaux (boutons + Ctrl+Z / Ctrl+Y).
- **Hors-ligne** : PWA installable, service worker met en cache l'app et les bibliothèques (pdf.js, pdf-lib) dès la première visite.

## Limites connues

- Pas de réédition du texte natif d'un PDF (reflow) — uniquement ajout par-dessus.
- L'export "aplatit" tout : une fois enregistré, les annotations ne sont plus modifiables (pas d'état projet non-destructif en v1).
- Pas d'OCR : les PDF scannés (images) ne permettent pas de sélection/interaction avec le texte.
- Gros PDF (100+ pages) : performance du rendu canvas non optimisée spécifiquement.
- Groupes de boutons radio dans les formulaires : gérés de façon simplifiée (pas de véritable exclusivité visuelle native, juste le comportement `input type="radio"` standard du navigateur).

## Lancer en local

Aucune installation nécessaire (pas de build). Servir le dossier avec n'importe quel serveur statique, par exemple :

```bash
python -m http.server 8000
```

Puis ouvrir `http://localhost:8000`.

> Nécessaire pour que le service worker et les modules ES fonctionnent (ne pas ouvrir `index.html` directement en `file://`).

## Architecture

```
editeur-pdf/
├── index.html
├── manifest.json
├── service-worker.js
├── css/style.css
└── js/
    ├── state.js            → état partagé (documents chargés, pages, outil actif...)
    ├── history.js          → undo/redo (snapshots de state.pages)
    ├── pdf-viewer.js       → rendu pdf.js, zoom, chargement/fusion
    ├── annotation-layer.js → outils texte/surlignage/dessin/image/signature
    ├── forms.js            → détection et rendu des champs de formulaire
    ├── signature.js        → pavé de signature manuscrite
    ├── page-manager.js     → miniatures, rotation, suppression, réordonnancement
    ├── pdf-export.js       → assemblage final via pdf-lib (fusion, formulaire, découpe)
    └── main.js             → orchestration UI
```

Bibliothèques externes chargées en CDN (pas de build) : [pdf.js](https://mozilla.github.io/pdf.js/) pour le rendu, [pdf-lib](https://pdf-lib.js.org/) pour l'écriture/export.

## Tests (facultatif, développement uniquement)

Un test d'intégration réel se trouve dans `tests/` : il charge un vrai PDF (généré à la volée), le rend avec un vrai canvas (`node-canvas`) via `jsdom`, simule un vrai clic utilisateur (`PointerEvent`) sur la couche d'annotation, puis exporte — en utilisant directement le code de l'application (pas une logique reproduite).

```bash
npm install
npm test
```

> Nécessite que `canvas` puisse installer son binaire précompilé (ou compiler nativement) pour ta plateforme. Sans rapport avec l'application elle-même, qui reste 100% sans build.
