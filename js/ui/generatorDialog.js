// js/ui/generatorDialog.js

import {
  generateGraphSet,
  generatePredeterminedTrees,
  generatePredeterminedZigzagTrees,
} from '../generators/randomGraph.js';

export function createGeneratorDialog(app) {
  const dialog = document.getElementById('generator-dialog');

  const treeMode       = dialog.querySelector('#gen-tree-mode');
  const zigzagMode     = dialog.querySelector('#gen-zigzag-mode');
  const countInput     = dialog.querySelector('#gen-count');
  const countValue     = dialog.querySelector('#gen-count-value');
  const minNodesInput  = dialog.querySelector('#gen-min-nodes');
  const minNodesValue  = dialog.querySelector('#gen-min-nodes-value');
  const maxNodesInput  = dialog.querySelector('#gen-max-nodes');
  const maxNodesValue  = dialog.querySelector('#gen-max-nodes-value');
  const namesInput     = dialog.querySelector('#gen-names');
  const namesValue     = dialog.querySelector('#gen-names-value');
  const densityInput   = dialog.querySelector('#gen-density');
  const densityValue   = dialog.querySelector('#gen-density-value');
  const typeRandom     = dialog.querySelector('#gen-type-random');
  const typeTree       = dialog.querySelector('#gen-type-tree');
  const seedInput      = dialog.querySelector('#gen-seed');
  const conditionsInput = dialog.querySelector('#gen-conditions');

  const bind = (input, out, fmt = v => v) => {
    if (!input || !out) return;
    const upd = () => { out.textContent = fmt(input.value); };
    input.addEventListener('input', upd);
    upd();
  };

  bind(countInput, countValue);
  bind(minNodesInput, minNodesValue);
  bind(maxNodesInput, maxNodesValue);
  bind(namesInput, namesValue);
  bind(densityInput, densityValue, v => Number(v).toFixed(2));

  dialog.querySelector('#gen-confirm').addEventListener('click', ev => {
    ev.preventDefault();

    const seed = Number(seedInput?.value) || 1;
    const conditions = !!conditionsInput?.checked;

    let set;

    if (zigzagMode && zigzagMode.checked) {
      set = generatePredeterminedZigzagTrees({
        numGroups: 2,
        treesPerGroup: 25,
        minNodes: 3,
        maxNodes: 6,
        seed,
        conditions,
      });
    } else if (treeMode && treeMode.checked) {
      set = generatePredeterminedTrees({
        numGroups: 2,
        treesPerGroup: 25,
        leavesPerTree: 2,
        seed,
        conditions,
      });
    } else {
      const types = [];
      if (typeRandom && typeRandom.checked) types.push('random');
      if (typeTree && typeTree.checked) types.push('tree');
      if (types.length === 0) types.push('random');

      set = generateGraphSet({
        count:           Number(countInput.value),
        minNodes:        Number(minNodesInput.value),
        maxNodes:        Number(maxNodesInput.value),
        edgeProbability: Number(densityInput.value),
        namePoolSize:    Number(namesInput.value),
        seed,
        conditions,
        types,
      });
    }

    app.setGraphSet(set);
    dialog.close();
  });

  document.getElementById('btn-generate')
    .addEventListener('click', () => dialog.showModal());
}