// js/ui/toolbar.js

import { h } from '../util/dom.js';

const TOOLS = [
  { id: 'select', label: 'Select' },
  { id: 'node', label: 'Add node' },
  { id: 'edge', label: 'Add link' },
  { id: 'erase', label: 'Erase' },
];

const HINTS = {
  select: 'Drag nodes to reposition. Shift-click a node to make it the start node.',
  node: 'Click empty space to create a node.',
  edge: 'Click two nodes in sequence to connect them.',
  erase: 'Click a node or a link to delete it.',
};

export function createToolbar(app, host) {
  const buttons = TOOLS.map(tool =>
    h('button', {
      class: 'tool',
      'data-tool': tool.id,
      onclick: () => app.setTool(tool.id),
    }, tool.label));

  const hint = h('p', { class: 'hint' }, HINTS[app.tool]);

  const sync = () => {
    for (const button of buttons) {
      button.classList.toggle('is-active', button.dataset.tool === app.tool);
    }
    hint.textContent = HINTS[app.tool];
  };

  app.on('tool', sync);
  sync();

  /* --- Node radius ---------------------------------------------- */

  const radiusValue  = h('span', { class: 'field-value' }, String(app.nodeRadius));
  const radiusLabel  = h('label', { class: 'field-label' }, 'Node radius ', radiusValue);
  const radiusSlider = h('input', {
    type: 'range',
    min: 4,
    max: 32,
    step: 1,
    value: app.nodeRadius,
    oninput: event => {
      const v = parseInt(event.target.value, 10);
      radiusValue.textContent = String(v);
      app.setNodeRadius(v);
    },
  });

  /* --- Spread --------------------------------------------------- */

  const spreadValue  = h('span', { class: 'field-value' }, app.spreadStrength.toFixed(1));
  const spreadLabel  = h('label', { class: 'field-label' }, 'Spread ', spreadValue);

  let spreadTimer = null;
  const spreadSlider = h('input', {
    type: 'range',
    min: 0.5,
    max: 8,
    step: 0.1,
    value: app.spreadStrength,
    oninput: event => {
      const v = parseFloat(event.target.value);
      spreadValue.textContent = v.toFixed(1);
      if (spreadTimer) clearTimeout(spreadTimer);
      spreadTimer = setTimeout(() => {
        spreadTimer = null;
        app.setSpreadStrength(v);
      }, 120);
    },
  });

  /* --- Allow rotation ------------------------------------------- */

  const rotateCheck = h('input', {
    type: 'checkbox',
    onchange: event => app.setAllowRotation(event.target.checked),
  });
  rotateCheck.checked = !!app.allowRotation;

  /* --- Mount ---------------------------------------------------- */

  host.append(
    h('div', { class: 'tool-group' }, ...buttons),
    hint,
    h('div', { class: 'stack', style: { marginTop: '14px' } },
      radiusLabel,
      radiusSlider,
    ),
    h('div', { class: 'stack', style: { marginTop: '12px' } },
      spreadLabel,
      spreadSlider,
      h('p', { class: 'hint', style: { marginTop: '4px' } },
        'Scales the minimum separation between overlapping nodes. ' +
        'Has no effect on the initial layout (step 0). ' +
        'Increase when a merged graph is dense.'),
    ),
    h('div', { class: 'stack', style: { marginTop: '12px' } },
      h('label', { class: 'checkbox', style: { marginTop: 0 } },
        rotateCheck,
        h('span', {}, 'Allow rotation when joining'),
      ),
      h('p', { class: 'hint', style: { marginTop: '4px' } },
        'When enabled, subgraphs may rotate to avoid crossing edges. ' +
        'Disable for strictly translation-only joins.'),
    ),
  );

  return host;
}