// Détecte les champs de formulaire (AcroForm) via les annotations pdf.js et
// construit une couche d'inputs HTML réels, positionnés par-dessus le rendu.
// Les valeurs sont stockées dans source.formValues (clé = nom du champ) et
// réinjectées dans le PDF via pdf-lib au moment de l'export (pdf-export.js).

export function buildFormLayer(formFields, viewport, source) {
  const layer = document.createElement('div');
  layer.className = 'form-fields-layer';
  layer.style.width = `${viewport.width}px`;
  layer.style.height = `${viewport.height}px`;

  for (const field of formFields) {
    const el = buildFieldElement(field, source);
    if (!el) continue;

    const [x1, y1] = viewport.convertToViewportPoint(field.rect[0], field.rect[1]);
    const [x2, y2] = viewport.convertToViewportPoint(field.rect[2], field.rect[3]);
    const left = Math.min(x1, x2);
    const top = Math.min(y1, y2);
    const w = Math.abs(x2 - x1);
    const h = Math.abs(y2 - y1);

    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;

    layer.appendChild(el);
  }

  return layer;
}

function buildFieldElement(field, source) {
  const name = field.fieldName;
  if (!name) return null;

  const savedValue = source.formValues[name];

  if (field.fieldType === 'Tx') {
    const input = field.multiLine ? document.createElement('textarea') : document.createElement('input');
    if (!field.multiLine) input.type = 'text';
    input.className = 'form-field form-field-text';
    input.value = savedValue !== undefined ? savedValue : (field.fieldValue || '');
    input.addEventListener('input', () => {
      source.formValues[name] = input.value;
    });
    return input;
  }

  if (field.fieldType === 'Btn' && field.checkBox) {
    const wrapper = document.createElement('label');
    wrapper.className = 'form-field form-field-checkbox-wrap';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'form-field-checkbox';
    input.checked = savedValue !== undefined ? savedValue : !!field.fieldValue;
    input.addEventListener('change', () => {
      source.formValues[name] = input.checked;
    });
    wrapper.appendChild(input);
    return wrapper;
  }

  if (field.fieldType === 'Btn' && field.radioButton) {
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = name;
    input.className = 'form-field form-field-radio';
    input.checked = savedValue !== undefined
      ? savedValue === field.buttonValue
      : field.fieldValue === field.buttonValue;
    input.addEventListener('change', () => {
      if (input.checked) source.formValues[name] = field.buttonValue;
    });
    return input;
  }

  if (field.fieldType === 'Ch') {
    const select = document.createElement('select');
    select.className = 'form-field form-field-select';
    for (const opt of field.options || []) {
      const optionEl = document.createElement('option');
      const value = typeof opt === 'object' ? opt.exportValue : opt;
      const label = typeof opt === 'object' ? opt.displayValue : opt;
      optionEl.value = value;
      optionEl.textContent = label;
      select.appendChild(optionEl);
    }
    select.value = savedValue !== undefined ? savedValue : (field.fieldValue || '');
    select.addEventListener('change', () => {
      source.formValues[name] = select.value;
    });
    return select;
  }

  // Types non gérés en v1 (signature électronique native du PDF, boutons poussoirs...)
  return null;
}
