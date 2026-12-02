// js/generators/randomGraph.js

import { mulberry32, pick, randFloat, shuffle } from '../util/random.js';
import { CANVAS } from '../config.js';
import { fmt } from '../util/format.js';
import { Graph } from '../core/graph.js';
import { GraphSet } from '../core/graphSet.js';

const CONDITION_TEMPLATES = [
  () => '1',
  rng => `t > ${fmt(randFloat(rng, 1, 7), 1)}`,
  rng => `t < ${fmt(randFloat(rng, 2, 8), 1)}`,
  rng => `t^{2} - ${fmt(randFloat(rng, 1, 16), 1)} > 0`,
  rng => `\\sin(t - ${fmt(randFloat(rng, 0, 3), 1)}) > 0`,
  rng => {
    const a = fmt(randFloat(rng, 1, 4), 1);
    const b = fmt(randFloat(rng, 5, 9), 1);
    return `(t - ${a})(t - ${b}) < 0`;
  },
  rng => fmt(randFloat(rng, 0.5, 3), 1),
  rng => `\\lvert t - ${fmt(randFloat(rng, 2, 7), 1)} \\rvert > 1`,
];

function randomCondition(rng) {
  return pick(rng, CONDITION_TEMPLATES)(rng);
}

/**
 * Build the shared label pool:
 *   A, B, ..., Z, N27, N28, ..., N(size)
 */
function buildNamePool(size) {
  const clamped = Math.max(2, Math.floor(size));
  const pool = [];

  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (let i = 0; i < Math.min(26, clamped); i++) {
    pool.push(letters[i]);
  }
  for (let i = 27; pool.length < clamped; i++) {
    pool.push(`N${i}`);
  }
  return pool;
}

/**
 * Draw `count` distinct labels from the pool. Extends with N-names if the
 * pool is too small.
 */
function sampleLabels(rng, count, pool) {
  const shuffled = shuffle(rng, pool);
  const used = new Set();
  const out = [];

  for (const label of shuffled) {
    if (out.length >= count) break;
    if (!used.has(label)) { used.add(label); out.push(label); }
  }

  const poolEnd = 27 + Math.max(0, pool.length - 26);
  let nextN = poolEnd;
  while (out.length < count) {
    const label = `N${nextN++}`;
    if (!used.has(label)) { used.add(label); out.push(label); }
  }
  return out;
}

/* ====================================================================== */
/*  Random graph                                                          */
/* ====================================================================== */

export function generateRandomGraph(graph, options = {}) {
  const {
    nodeCount = 10,
    edgeProbability = 0.25,
    seed = 1,
    layout = 'circle',
    conditions = true,
    namePoolSize = 26,
  } = options;

  const rng = mulberry32(seed);
  graph.clear();

  const pool = buildNamePool(namePoolSize);
  const labels = sampleLabels(rng, nodeCount, pool);
  const positions = layoutPositions(layout, nodeCount, rng);
  const nodes = positions.map((p, i) => graph.addNode(p.x, p.y, labels[i]));

  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      if (rng() >= edgeProbability) continue;
      graph.addEdge(nodes[i].id, nodes[j].id, conditions ? randomCondition(rng) : '');
    }
  }
  return graph;
}

function buildRandomGraph(nodeCount, options) {
  const g = new Graph();
  generateRandomGraph(g, { ...options, nodeCount });
  return g;
}

/* ====================================================================== */
/*  Tree graph (single)                                                   */
/* ====================================================================== */

export function generateTreeGraph(options = {}) {
  const {
    nodeCount = 5,
    seed = 1,
    conditions = true,
    namePoolSize = 26,
  } = options;

  const rng = mulberry32(seed);
  const n = Math.max(1, nodeCount);
  const pool = buildNamePool(namePoolSize);
  const labels = sampleLabels(rng, n, pool);

  const g = new Graph();
  const nodes = [];

  const root = g.addNode(0, 0, labels[0]);
  nodes.push(root);

  for (let i = 1; i < n; i++) {
    const parent = nodes[Math.floor(rng() * nodes.length)];
    const child = g.addNode(0, 0, labels[i]);
    nodes.push(child);
    g.addEdge(parent.id, child.id, conditions ? randomCondition(rng) : '');
  }

  layoutTree(g, root.id);
  return g;
}

function layoutTree(graph, rootId) {
  const adj = new Map();
  for (const n of graph.nodes) adj.set(n.id, []);
  for (const e of graph.edges) {
    adj.get(e.from).push(e.to);
    adj.get(e.to).push(e.from);
  }

  const levelOf = new Map();
  const queue = [[rootId, 0]];
  const visited = new Set();
  while (queue.length) {
    const [id, lvl] = queue.shift();
    if (visited.has(id)) continue;
    visited.add(id);
    levelOf.set(id, lvl);
    for (const nb of adj.get(id) || []) {
      if (!visited.has(nb)) queue.push([nb, lvl + 1]);
    }
  }

  const byLevel = new Map();
  for (const [id, lvl] of levelOf) {
    if (!byLevel.has(lvl)) byLevel.set(lvl, []);
    byLevel.get(lvl).push(id);
  }

  const maxLevel = Math.max(0, ...byLevel.keys());
  const levelHeight = 80;
  const nodeGap = 70;
  const cx = CANVAS.width / 2;
  const cy = CANVAS.height / 2;
  const totalH = maxLevel * levelHeight;

  for (const [lvl, ids] of byLevel) {
    const count = ids.length;
    const totalW = (count - 1) * nodeGap;
    ids.forEach((id, i) => {
      const node = graph.node(id);
      node.x = Math.round(cx + i * nodeGap - totalW / 2);
      node.y = Math.round(cy + lvl * levelHeight - totalH / 2);
    });
  }
}

/* ====================================================================== */
/*  Graph set                                                             */
/* ====================================================================== */

export function generateGraphSet(options = {}) {
  const {
    count = 5,
    minNodes = 2,
    maxNodes = 8,
    nodesPerGraph = null,
    edgeProbability = 0.5,
    namePoolSize = 10,
    seed = 1,
    conditions = true,
    types = ['random'],
  } = options;

  const rng = mulberry32(seed);
  const set = new GraphSet();

  const typeList = (types && types.length > 0) ? types : ['random'];

  for (let i = 0; i < count; i++) {
    let nodeCount;
    if (nodesPerGraph != null) {
      nodeCount = nodesPerGraph;
    } else {
      const lo = Math.max(1, minNodes);
      const hi = Math.max(lo, maxNodes);
      nodeCount = lo + Math.floor(rng() * (hi - lo + 1));
    }

    const type = typeList[Math.floor(rng() * typeList.length)];
    const graphSeed = Math.floor(rng() * 1e9);

    let g;
    if (type === 'tree') {
      g = generateTreeGraph({
        nodeCount: Math.max(2, nodeCount),
        seed: graphSeed,
        conditions,
        namePoolSize,
      });
    } else {
      g = buildRandomGraph(nodeCount, {
        seed: graphSeed,
        edgeProbability,
        conditions,
        namePoolSize,
        layout: 'scatter',
      });
    }

    const label = `G${i + 1} · ${type} · ${g.nodes.length}n`;
    set.add(g, label);
  }

  return set;
}

/* ====================================================================== */
/*  Predetermined tree chains — 50 trees → 2 merged trees                 */
/* ====================================================================== */

export function generatePredeterminedTrees(options = {}) {
  const {
    numGroups = 2,
    treesPerGroup = 25,
    leavesPerTree = 2,
    seed = 1,
    conditions = true,
  } = options;

  const rng = mulberry32(seed);
  const set = new GraphSet();

  for (let g = 0; g < numGroups; g++) {
    const spinePrefix = g === 0 ? 'A' : 'B';

    for (let t = 0; t < treesPerGroup; t++) {
      const graph = new Graph();

      const startLabel = `${spinePrefix}${t}`;
      const endLabel = `${spinePrefix}${t + 1}`;

      const startNode = graph.addNode(0, 0, startLabel);
      const endNode = graph.addNode(0, 0, endLabel);
      graph.addEdge(startNode.id, endNode.id, conditions ? randomCondition(rng) : '');

      startNode.x = -45;
      startNode.y = 0;
      endNode.x = 45;
      endNode.y = 0;

      for (let k = 0; k < leavesPerTree; k++) {
        const leafLabel = `L${g}_${t}_${k}`;
        const leafNode = graph.addNode(0, 0, leafLabel);
        const attach = rng() < 0.5 ? startNode : endNode;
        graph.addEdge(attach.id, leafNode.id, conditions ? randomCondition(rng) : '');

        const up = (k % 2 === 0) ? -1 : 1;
        leafNode.x = (rng() - 0.5) * 30;
        leafNode.y = up * (60 + rng() * 20);
      }

      set.add(graph, `T${g + 1}.${t + 1}`);
    }
  }

  return set;
}

/* ====================================================================== */
/*  Predetermined zigzag trees — /\ /\ /\ chains                          */
/* ====================================================================== */

export function generatePredeterminedZigzagTrees(options = {}) {
    const {
    numGroups = 2,
    treesPerGroup = 25,
    minNodes = 3,
    maxNodes = 6,
    seed = 1,
    conditions = true,
  } = options;

  const rng = mulberry32(seed);
  const set = new GraphSet();

  const cond = () => (conditions ? randomCondition(rng) : '');

  const D = 120;   // горизонтальное расстояние in ↔ out

  for (let g = 0; g < numGroups; g++) {
    const prefix = g === 0 ? 'A' : 'B';

    for (let t = 0; t < treesPerGroup; t++) {
      const graph = new Graph();

      const inLabel  = `${prefix}${t}`;
      const outLabel = `${prefix}${t + 1}`;

      const nodeCount = minNodes + Math.floor(rng() * (maxNodes - minNodes + 1));
      const localCount = Math.max(1, nodeCount - 2);

      const inNode  = graph.addNode(-D / 2, 0, inLabel);
      const outNode = graph.addNode(D / 2, 0, outLabel);
      const locals = [];
      for (let k = 0; k < localCount; k++) {
        locals.push(graph.addNode(0, 0, `${prefix}m${t}_${k}`));
      }

      const shapes = ['path', 'star', 'fork', 'zigzag'];
      const shape = shapes[Math.floor(rng() * shapes.length)];

      /* ---- Топология ---- */
      if (shape === 'path' || shape === 'zigzag') {
        graph.addEdge(inNode.id, locals[0].id, cond());
        for (let k = 1; k < localCount; k++) {
          graph.addEdge(locals[k - 1].id, locals[k].id, cond());
        }
        graph.addEdge(locals[localCount - 1].id, outNode.id, cond());
      } else if (shape === 'star') {
        graph.addEdge(inNode.id, locals[0].id, cond());
        graph.addEdge(locals[0].id, outNode.id, cond());
        for (let k = 1; k < localCount; k++) {
          graph.addEdge(locals[0].id, locals[k].id, cond());
        }
      } else { /* fork */
        graph.addEdge(inNode.id, locals[0].id, cond());
        graph.addEdge(locals[0].id, outNode.id, cond());
        for (let k = 1; k < localCount; k++) {
          graph.addEdge(locals[0].id, locals[k].id, cond());
        }
      }

      /* ---- Раскладка (inNode слева, outNode справа) ---- */
      if (shape === 'path') {
        for (let k = 0; k < localCount; k++) {
          const frac = (k + 1) / (localCount + 1);
          locals[k].x = -D / 2 + frac * D + (rng() - 0.5) * 8;
          locals[k].y = (rng() - 0.5) * 20;
        }
      } else if (shape === 'star') {
        locals[0].x = 0;
        locals[0].y = 0;
        const spokes = localCount - 1;
        for (let k = 1; k < localCount; k++) {
          const angle = -Math.PI / 2 + ((k - 1) / Math.max(1, spokes)) * Math.PI * 2;
          const r = 55 + rng() * 15;
          locals[k].x = Math.cos(angle) * r;
          locals[k].y = Math.sin(angle) * r;
        }
      } else if (shape === 'fork') {
        locals[0].x = -10;
        locals[0].y = 0;
        for (let k = 1; k < localCount; k++) {
          const angle = -Math.PI / 2 + (k - 1) * (Math.PI * 2 / Math.max(1, localCount - 1));
          locals[k].x = -10 + Math.cos(angle) * 55;
          locals[k].y = Math.sin(angle) * 55;
        }
      } else { /* zigzag */
        for (let k = 0; k < localCount; k++) {
          const frac = (k + 1) / (localCount + 1);
          locals[k].x = -D / 2 + frac * D;
          locals[k].y = (k % 2 === 0 ? -1 : 1) * (38 + rng() * 10);
        }
      }

      set.add(graph, `${prefix}${t}`);
    }
  }

  return set;
}

/* ====================================================================== */
/*  Layouts                                                               */
/* ====================================================================== */

function layoutPositions(layout, count, rng) {
  const { width, height, margin } = CANVAS;
  const cx = width / 2;
  const cy = height / 2;
  const radiusX = (width - margin * 2) / 2;
  const radiusY = (height - margin * 2) / 2;

  if (layout === 'circle') {
    return Array.from({ length: count }, (_, index) => {
      const angle = (index / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
      return {
        x: cx + Math.cos(angle) * radiusX * 0.86,
        y: cy + Math.sin(angle) * radiusY * 0.86,
      };
    });
  }

  if (layout === 'grid') {
    const columns = Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / columns);
    const stepX = (width - margin * 2) / Math.max(1, columns - 1 || 1);
    const stepY = (height - margin * 2) / Math.max(1, rows - 1 || 1);
    return Array.from({ length: count }, (_, index) => ({
      x: margin + (index % columns) * stepX,
      y: margin + Math.floor(index / columns) * stepY,
    }));
  }

  const placed = [];
  const minDistance = 62;
  let guard = 0;
  while (placed.length < count && guard < count * 400) {
    guard++;
    const candidate = {
      x: margin + rng() * (width - margin * 2),
      y: margin + rng() * (height - margin * 2),
    };
    if (!placed.some(p => Math.hypot(p.x - candidate.x, p.y - candidate.y) < minDistance)) {
      placed.push(candidate);
    }
  }
  return placed;
}