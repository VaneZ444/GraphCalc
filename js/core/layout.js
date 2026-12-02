// js/core/layout.js

export function incrementalRigidLayout(graph, ctx) {
  let nodeRadius = ctx.nodeRadius;
  if (typeof nodeRadius !== 'number' || !isFinite(nodeRadius) || nodeRadius <= 0) {
    nodeRadius = 14;
  }
  let spreadFactor = ctx.spreadStrength;
  if (typeof spreadFactor !== 'number' || !isFinite(spreadFactor) || spreadFactor <= 0) {
    spreadFactor = 1;
  }
  const allowRotation = ctx.allowRotation !== false;

  const { preview, pvBySource, pvToGraphNode, graphSet, appliedLabels } = ctx;
  const N = graphSet.graphs.length;
  if (N === 0) return;

  const pvOrigin = new Map();
  for (const [key, pvId] of pvBySource) {
    const parts = key.split(':');
    pvOrigin.set(pvId, {
      sourceIndex: parseInt(parts[0], 10),
      sourceNodeId: parseInt(parts[1], 10),
    });
  }

  const nodeInfo = new Map();
  for (const [pvId, gNodeId] of pvToGraphNode) {
    const o = pvOrigin.get(pvId);
    if (!o) continue;
    const existing = nodeInfo.get(gNodeId);
    if (!existing || o.sourceIndex < existing.si) {
      nodeInfo.set(gNodeId, { pvId, si: o.sourceIndex });
    }
  }

  let anchorSi = -1, anchorSize = -1;
  for (let si = 0; si < N; si++) {
    const sz = graphSet.graphs[si].graph.nodes.length;
    if (sz > anchorSize) { anchorSize = sz; anchorSi = si; }
  }

  const order = [];
  const visited = new Set();
  if (anchorSi >= 0) {
    visited.add(anchorSi);
    const queue = [anchorSi];
    while (queue.length) {
      const si = queue.shift();
      order.push(si);
      const siLabels = new Set(
        graphSet.graphs[si].graph.nodes.map(n => n.label).filter(l => appliedLabels.has(l))
      );
      if (siLabels.size === 0) continue;
      for (let sj = 0; sj < N; sj++) {
        if (visited.has(sj)) continue;
        if (graphSet.graphs[sj].graph.nodes.length === 0) continue;
        const shares = graphSet.graphs[sj].graph.nodes.some(
          n => appliedLabels.has(n.label) && siLabels.has(n.label)
        );
        if (shares) { visited.add(sj); queue.push(sj); }
      }
    }
  }
  for (let si = 0; si < N; si++) {
    if (!visited.has(si) && graphSet.graphs[si].graph.nodes.length > 0) order.push(si);
  }

  const realAnchor = order[0];
  // minSep scaled by spreadFactor — affects both transform scoring and overlap resolution
  const minSep = (nodeRadius * 2 + 44) * spreadFactor;
  const transforms = {};

  for (const si of order) {
    if (si === realAnchor) {
      transforms[si] = { cos: 1, sin: 0, tx: 0, ty: 0 };
      continue;
    }

    const sg = graphSet.graphs[si].graph;
    const appliedHere = [...new Set(sg.nodes.map(n => n.label))]
      .filter(l => appliedLabels.has(l));

    if (appliedHere.length === 0) {
      transforms[si] = { cos: 1, sin: 0, tx: 0, ty: 0 };
      continue;
    }

    let bestParent = -1;
    let bestShared = [];
    for (const sj of order) {
      if (sj === si) break;
      if (!transforms[sj]) continue;
      const sjLabels = new Set(
        graphSet.graphs[sj].graph.nodes.map(n => n.label).filter(l => appliedLabels.has(l))
      );
      const shared = appliedHere.filter(l => sjLabels.has(l));
      if (shared.length > bestShared.length) {
        bestShared = shared;
        bestParent = sj;
      }
    }

    if (bestParent === -1 || bestShared.length === 0) {
      transforms[si] = { cos: 1, sin: 0, tx: 0, ty: 0 };
      continue;
    }

    const pairs = [];
    for (const label of bestShared) {
      const localNode = sg.nodes.find(n => n.label === label);
      if (!localNode) continue;
      const pvIdL = pvBySource.get(`${si}:${localNode.id}`);
      if (!pvIdL) continue;
      const pvL = preview.node(pvIdL);
      if (!pvL) continue;

      const parentNode = graphSet.graphs[bestParent].graph.nodes.find(n => n.label === label);
      if (!parentNode) continue;
      const pvIdP = pvBySource.get(`${bestParent}:${parentNode.id}`);
      if (!pvIdP) continue;
      const pvP = preview.node(pvIdP);
      if (!pvP) continue;

      const tp = transforms[bestParent];
      const targetPos = {
        x: tp.cos * pvP.x - tp.sin * pvP.y + tp.tx,
        y: tp.sin * pvP.x + tp.cos * pvP.y + tp.ty,
      };
      pairs.push({ lx: pvL.x, ly: pvL.y, tx: targetPos.x, ty: targetPos.y });
    }

    if (pairs.length === 0) {
      transforms[si] = { cos: 1, sin: 0, tx: 0, ty: 0 };
    } else if (!allowRotation) {
      let lcx = 0, lcy = 0, pcx = 0, pcy = 0;
      for (const p of pairs) { lcx += p.lx; lcy += p.ly; pcx += p.tx; pcy += p.ty; }
      lcx /= pairs.length; lcy /= pairs.length;
      pcx /= pairs.length; pcy /= pairs.length;
      transforms[si] = { cos: 1, sin: 0, tx: pcx - lcx, ty: pcy - lcy };
    } else {
      transforms[si] = chooseTransform(
        si, sg, pairs, order, transforms, graphSet, pvBySource, preview, minSep,
      );
    }
  }

  for (const node of graph.nodes) {
    const info = nodeInfo.get(node.id);
    if (!info) continue;
    const pv = preview.node(info.pvId);
    if (!pv) continue;
    const t = transforms[info.si] || { cos: 1, sin: 0, tx: 0, ty: 0 };
    node.x = t.cos * pv.x - t.sin * pv.y + t.tx;
    node.y = t.sin * pv.x + t.cos * pv.y + t.ty;
  }

  for (const node of graph.nodes) {
    if (!isFinite(node.x) || !isFinite(node.y)) {
      const info = nodeInfo.get(node.id);
      const pv = info ? preview.node(info.pvId) : null;
      if (pv && isFinite(pv.x) && isFinite(pv.y)) { node.x = pv.x; node.y = pv.y; }
      else { node.x = 500; node.y = 320; }
    }
  }

  const nodeSourceIndex = new Map();
  for (const [gNodeId, info] of nodeInfo) nodeSourceIndex.set(gNodeId, info.si);
  resolveOverlaps(graph, nodeSourceIndex, realAnchor, minSep, nodeRadius, spreadFactor);
}

/* ===================================================================== */

function chooseTransform(si, sg, pairs, order, transforms, graphSet, pvBySource, preview, minSep) {
  const candidates = [];

  {
    let lcx = 0, lcy = 0, pcx = 0, pcy = 0;
    for (const p of pairs) { lcx += p.lx; lcy += p.ly; pcx += p.tx; pcy += p.ty; }
    lcx /= pairs.length; lcy /= pairs.length;
    pcx /= pairs.length; pcy /= pairs.length;
    candidates.push({ cos: 1, sin: 0, tx: pcx - lcx, ty: pcy - lcy, angleDeg: 0 });
  }

  if (pairs.length === 1) {
    const p = pairs[0];
    for (const deg of [30, -30, 60, -60, 90, -90, 120, -120, 150, -150, 180]) {
      const angle = deg * Math.PI / 180;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const tx = p.tx - (cos * p.lx - sin * p.ly);
      const ty = p.ty - (sin * p.lx + cos * p.ly);
      candidates.push({ cos, sin, tx, ty, angleDeg: deg });
    }
  } else {
    const k = kabsch(pairs);
    const baseDeg = Math.atan2(k.sin, k.cos) * 180 / Math.PI;
    candidates.push({ ...k, angleDeg: baseDeg });

    for (const delta of [15, -15, 30, -30, 45, -45, 60, -60]) {
      const deg = baseDeg + delta;
      const angle = deg * Math.PI / 180;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      let lcx = 0, lcy = 0, pcx = 0, pcy = 0;
      for (const p of pairs) { lcx += p.lx; lcy += p.ly; pcx += p.tx; pcy += p.ty; }
      lcx /= pairs.length; lcy /= pairs.length;
      pcx /= pairs.length; pcy /= pairs.length;
      const tx = pcx - (cos * lcx - sin * lcy);
      const ty = pcy - (sin * lcx + cos * lcy);
      candidates.push({ cos, sin, tx, ty, angleDeg: deg });
    }
  }

  let best = candidates[0], bestScore = Infinity;
  for (const c of candidates) {
    let pairError = 0;
    for (const p of pairs) {
      const gx = c.cos * p.lx - c.sin * p.ly + c.tx;
      const gy = c.sin * p.lx + c.cos * p.ly + c.ty;
      pairError += Math.hypot(gx - p.tx, gy - p.ty);
    }
    const intersections = countIntersections(
      si, sg, c, order, transforms, graphSet, pvBySource, preview, minSep,
    );
    const score = intersections * 50 + pairError + Math.abs(c.angleDeg) * 0.3;
    if (score < bestScore) { bestScore = score; best = c; }
  }
  return { cos: best.cos, sin: best.sin, tx: best.tx, ty: best.ty };
}

function countIntersections(si, sg, c, order, transforms, graphSet, pvBySource, preview, minSep) {
  const localNodes = [];
  for (const node of sg.nodes) {
    const pvId = pvBySource.get(`${si}:${node.id}`);
    if (!pvId) continue;
    const pv = preview.node(pvId);
    if (!pv) continue;
    localNodes.push({
      id: node.id,
      x: c.cos * pv.x - c.sin * pv.y + c.tx,
      y: c.sin * pv.x + c.cos * pv.y + c.ty,
    });
  }
  if (localNodes.length === 0) return 0;

  const localEdges = [];
  for (const e of sg.edges) {
    const a = localNodes.find(n => n.id === e.from);
    const b = localNodes.find(n => n.id === e.to);
    if (a && b) localEdges.push({ a, b });
  }

  let lminX = Infinity, lminY = Infinity, lmaxX = -Infinity, lmaxY = -Infinity;
  for (const n of localNodes) {
    if (n.x < lminX) lminX = n.x;
    if (n.y < lminY) lminY = n.y;
    if (n.x > lmaxX) lmaxX = n.x;
    if (n.y > lmaxY) lmaxY = n.y;
  }
  const pad = minSep * 2 + 100;
  const bboxMinX = lminX - pad, bboxMinY = lminY - pad;
  const bboxMaxX = lmaxX + pad, bboxMaxY = lmaxY + pad;

  const placedNodes = [];
  const placedEdges = [];
  for (const sj of order) {
    if (sj === si) break;
    const t = transforms[sj];
    if (!t) continue;
    const sgJ = graphSet.graphs[sj].graph;
    const jNodes = [];
    for (const node of sgJ.nodes) {
      const pvId = pvBySource.get(`${sj}:${node.id}`);
      if (!pvId) continue;
      const pv = preview.node(pvId);
      if (!pv) continue;
      const nx = t.cos * pv.x - t.sin * pv.y + t.tx;
      const ny = t.sin * pv.x + t.cos * pv.y + t.ty;
      if (nx >= bboxMinX && nx <= bboxMaxX && ny >= bboxMinY && ny <= bboxMaxY) {
        const obj = { id: node.id, x: nx, y: ny };
        jNodes.push(obj);
        placedNodes.push(obj);
      }
    }
    for (const e of sgJ.edges) {
      const a = jNodes.find(n => n.id === e.from);
      const b = jNodes.find(n => n.id === e.to);
      if (a && b) placedEdges.push({ a, b });
    }
  }

  if (placedNodes.length === 0) return 0;

  let count = 0;
  const nodeEdgeThresh = minSep * 0.85;

  for (const ln of localNodes) {
    for (const pn of placedNodes) {
      if (Math.hypot(ln.x - pn.x, ln.y - pn.y) < minSep) count++;
    }
  }
  for (const ln of localNodes) {
    for (const pe of placedEdges) {
      const cp = pointSegmentClosest(ln.x, ln.y, pe.a.x, pe.a.y, pe.b.x, pe.b.y);
      if (Math.hypot(ln.x - cp.x, ln.y - cp.y) < nodeEdgeThresh) count++;
    }
  }
  for (const pn of placedNodes) {
    for (const le of localEdges) {
      const cp = pointSegmentClosest(pn.x, pn.y, le.a.x, le.a.y, le.b.x, le.b.y);
      if (Math.hypot(pn.x - cp.x, pn.y - cp.y) < nodeEdgeThresh) count++;
    }
  }
  for (const le of localEdges) {
    for (const pe of placedEdges) {
      const res = segmentSegmentClosest(le.a, le.b, pe.a, pe.b);
      if (res.dist < 20) count++;
    }
  }

  return count;
}

/* ===================================================================== */

function resolveOverlaps(graph, graphOfNode, anchorSi, minNodeSep, nodeRadius, spreadFactor) {
  if (!isFinite(nodeRadius) || nodeRadius <= 0) nodeRadius = 14;
  if (!isFinite(spreadFactor) || spreadFactor <= 0) spreadFactor = 1;
  if (!isFinite(minNodeSep) || minNodeSep <= 0) {
    minNodeSep = (nodeRadius * 2 + 44) * spreadFactor;
  }

  const n = graph.nodes.length;
  if (n < 2) return;

  for (const node of graph.nodes) {
    if (!isFinite(node.x)) node.x = 500;
    if (!isFinite(node.y)) node.y = 320;
  }

  const homeMap = new Map();
  for (const node of graph.nodes) homeMap.set(node.id, { x: node.x, y: node.y });

  const sizes = new Map();
  for (const [, si] of graphOfNode) sizes.set(si, (sizes.get(si) || 0) + 1);
  const massOf = (id) => {
    const si = graphOfNode.get(id);
    if (si === anchorSi) return 1e9;
    return Math.max(1, Math.pow(sizes.get(si) || 1, 2));
  };

  // All separation thresholds scale with spreadFactor.
  const minNodeEdgeGap = (nodeRadius + 32) * spreadFactor;
  const minEdgeEdgeGap = 28 * spreadFactor;
  const enableEdgeEdge = n <= 80 && graph.edges.length <= 120;

  const edgeList = graph.edges.map(e => ({
    a: graph.node(e.from),
    b: graph.node(e.to),
  })).filter(e => e.a && e.b);

  const iterations = 30;
  for (let iter = 0; iter < iterations; iter++) {
    let moved = false;

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = graph.nodes[i], b = graph.nodes[j];
        if (!isFinite(a.x) || !isFinite(a.y) || !isFinite(b.x) || !isFinite(b.y)) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        if (dist >= minNodeSep) continue;
        moved = true;
        let ux, uy;
        if (dist < 0.01) {
          const ang = (i * 2.7 + j * 1.3) % (Math.PI * 2);
          ux = Math.cos(ang); uy = Math.sin(ang);
        } else { ux = dx / dist; uy = dy / dist; }
        const overlap = minNodeSep - dist;
        const mA = massOf(a.id), mB = massOf(b.id);
        const total = mA + mB;
        const f = 0.6;
        a.x -= ux * overlap * (mB / total) * f;
        a.y -= uy * overlap * (mB / total) * f;
        b.x += ux * overlap * (mA / total) * f;
        b.y += uy * overlap * (mA / total) * f;
      }
    }

    for (const node of graph.nodes) {
      if (!isFinite(node.x) || !isFinite(node.y)) continue;
      for (const { a, b } of edgeList) {
        if (a.id === node.id || b.id === node.id) continue;
        if (!isFinite(a.x) || !isFinite(a.y) || !isFinite(b.x) || !isFinite(b.y)) continue;
        const cp = pointSegmentClosest(node.x, node.y, a.x, a.y, b.x, b.y);
        let dx = node.x - cp.x, dy = node.y - cp.y;
        let dist = Math.hypot(dx, dy);
        if (dist >= minNodeEdgeGap) continue;
        moved = true;
        if (dist < 0.01) {
          const ex = b.x - a.x, ey = b.y - a.y;
          const len = Math.hypot(ex, ey) || 1;
          dx = -ey / len; dy = ex / len; dist = 1;
        }
        const overlap = minNodeEdgeGap - dist;
        const mN = massOf(node.id);
        const mE = (massOf(a.id) + massOf(b.id)) / 2;
        const total = mN + mE;
        const f = 0.45;
        const nodeShare = mE / total;
        const edgeShare = (mN / total) * 0.4;
        node.x += (dx / dist) * overlap * nodeShare * f;
        node.y += (dy / dist) * overlap * nodeShare * f;
        a.x -= (dx / dist) * overlap * edgeShare * f;
        a.y -= (dy / dist) * overlap * edgeShare * f;
        b.x -= (dx / dist) * overlap * edgeShare * f;
        b.y -= (dy / dist) * overlap * edgeShare * f;
      }
    }

    if (enableEdgeEdge) {
      for (let i = 0; i < edgeList.length; i++) {
        for (let j = i + 1; j < edgeList.length; j++) {
          const e1 = edgeList[i], e2 = edgeList[j];
          if (e1.a.id === e2.a.id || e1.a.id === e2.b.id ||
              e1.b.id === e2.a.id || e1.b.id === e2.b.id) continue;
          if (!isFinite(e1.a.x) || !isFinite(e1.a.y) || !isFinite(e1.b.x) || !isFinite(e1.b.y)) continue;
          if (!isFinite(e2.a.x) || !isFinite(e2.a.y) || !isFinite(e2.b.x) || !isFinite(e2.b.y)) continue;
          const res = segmentSegmentClosest(e1.a, e1.b, e2.a, e2.b);
          if (res.dist >= minEdgeEdgeGap) continue;
          moved = true;
          let dx = res.p2.x - res.p1.x;
          let dy = res.p2.y - res.p1.y;
          let dist = Math.hypot(dx, dy);
          if (dist < 0.01) {
            const ex = e1.b.x - e1.a.x, ey = e1.b.y - e1.a.y;
            const len = Math.hypot(ex, ey) || 1;
            dx = -ey / len; dy = ex / len; dist = 1;
          }
          const overlap = minEdgeEdgeGap - res.dist;
          const m1 = (massOf(e1.a.id) + massOf(e1.b.id)) / 2;
          const m2 = (massOf(e2.a.id) + massOf(e2.b.id)) / 2;
          const total = m1 + m2;
          const f = 0.35;
          const push1 = overlap * (m2 / total) * f;
          const push2 = overlap * (m1 / total) * f;
          e1.a.x -= (dx / dist) * push1 * 0.5;
          e1.a.y -= (dy / dist) * push1 * 0.5;
          e1.b.x -= (dx / dist) * push1 * 0.5;
          e1.b.y -= (dy / dist) * push1 * 0.5;
          e2.a.x += (dx / dist) * push2 * 0.5;
          e2.a.y += (dy / dist) * push2 * 0.5;
          e2.b.x += (dx / dist) * push2 * 0.5;
          e2.b.y += (dy / dist) * push2 * 0.5;
        }
      }
    }

    if (!moved) break;
  }

  // maxDeviation scales with spread so a big spread can actually resolve overlaps
  const maxDeviation = nodeRadius * 3 * spreadFactor;
  for (const node of graph.nodes) {
    const home = homeMap.get(node.id);
    if (!home) continue;
    const dx = node.x - home.x, dy = node.y - home.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxDeviation) {
      const k = maxDeviation / dist;
      node.x = home.x + dx * k;
      node.y = home.y + dy * k;
    }
  }

  for (let iter = 0; iter < 15; iter++) {
    let moved = false;
    for (const node of graph.nodes) {
      const home = homeMap.get(node.id);
      if (!home) continue;
      const dx = home.x - node.x, dy = home.y - node.y;
      if (Math.hypot(dx, dy) < 1) continue;
      const targetX = node.x + dx * 0.25;
      const targetY = node.y + dy * 0.25;
      let safe = true;
      for (const other of graph.nodes) {
        if (other === node) continue;
        if (Math.hypot(targetX - other.x, targetY - other.y) < minNodeSep - 2) { safe = false; break; }
      }
      if (safe) {
        for (const { a, b } of edgeList) {
          if (a.id === node.id || b.id === node.id) continue;
          const cp = pointSegmentClosest(targetX, targetY, a.x, a.y, b.x, b.y);
          if (Math.hypot(targetX - cp.x, targetY - cp.y) < minNodeEdgeGap - 2) { safe = false; break; }
        }
      }
      if (safe) { node.x = targetX; node.y = targetY; moved = true; }
    }
    if (!moved) break;
  }
}

/* Geometry + Kabsch */

function pointSegmentClosest(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return { x: ax + t * dx, y: ay + t * dy };
}

function segmentSegmentClosest(a1, a2, b1, b2) {
  const d1x = a2.x - a1.x, d1y = a2.y - a1.y;
  const d2x = b2.x - b1.x, d2y = b2.y - b1.y;
  const rx = a1.x - b1.x, ry = a1.y - b1.y;
  const A = d1x * d1x + d1y * d1y;
  const E = d2x * d2x + d2y * d2y;
  const F = d2x * rx + d2y * ry;
  const eps = 1e-9;
  let s, t;
  if (A <= eps && E <= eps) { s = t = 0; }
  else if (A <= eps) { s = 0; t = Math.max(0, Math.min(1, F / E)); }
  else {
    const C = d1x * rx + d1y * ry;
    if (E <= eps) { t = 0; s = Math.max(0, Math.min(1, -C / A)); }
    else {
      const B = d1x * d2x + d1y * d2y;
      const denom = A * E - B * B;
      s = denom !== 0 ? Math.max(0, Math.min(1, (B * F - C * E) / denom)) : 0;
      t = (B * s + F) / E;
      if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -C / A)); }
      else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (B - C) / A)); }
    }
  }
  const p1 = { x: a1.x + s * d1x, y: a1.y + s * d1y };
  const p2 = { x: b1.x + t * d2x, y: b1.y + t * d2y };
  return { dist: Math.hypot(p1.x - p2.x, p1.y - p2.y), p1, p2 };
}

function kabsch(pairs) {
  let lcx = 0, lcy = 0, pcx = 0, pcy = 0;
  for (const p of pairs) { lcx += p.lx; lcy += p.ly; pcx += p.tx; pcy += p.ty; }
  lcx /= pairs.length; lcy /= pairs.length;
  pcx /= pairs.length; pcy /= pairs.length;
  let sxx = 0, sxy = 0, syx = 0, syy = 0;
  for (const p of pairs) {
    const lx = p.lx - lcx, ly = p.ly - lcy;
    const px = p.tx - pcx, py = p.ty - pcy;
    sxx += lx * px; sxy += lx * py;
    syx += ly * px; syy += ly * py;
  }
  const angle = Math.atan2(sxy - syx, sxx + syy);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const tx = pcx - (cos * lcx - sin * lcy);
  const ty = pcy - (sin * lcx + cos * lcy);
  return { cos, sin, tx, ty };
}

export function fitToCanvas(graph, canvas, padding = 40) {
  if (graph.nodes.length === 0) return;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of graph.nodes) {
    minX = Math.min(minX, n.x); minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x); maxY = Math.max(maxY, n.y);
  }
  const w = Math.max(1, maxX - minX), h = Math.max(1, maxY - minY);
  const scale = Math.min((canvas.width - padding * 2) / w, (canvas.height - padding * 2) / h, 1.5);
  const ox = (canvas.width - w * scale) / 2 - minX * scale;
  const oy = (canvas.height - h * scale) / 2 - minY * scale;
  for (const n of graph.nodes) { n.x = n.x * scale + ox; n.y = n.y * scale + oy; }
}

export function forceDirectedLayout() { /* no-op */ }