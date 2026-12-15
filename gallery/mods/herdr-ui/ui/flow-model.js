// Pure geometry, graph algorithms, validation, and FlowController state model.
// 100% host-free JS (zero gpui/herdr imports) so tests run directly under `node --test`.
// Visualization is strictly decoupled from workflow execution.

export const FLOW_SCHEMA_VERSION = 1;

export const NODE = Object.freeze({
  width: 180,
  height: 86,
  minWidth: 120,
  minHeight: 56,
  maxWidth: 640,
  maxHeight: 480,
});

export const NODE_TYPES = Object.freeze(["source", "action", "decision", "output"]);
export const NODE_STATUSES = Object.freeze(["idle", "running", "done", "blocked"]);
export const LAYOUT_DIRECTIONS = Object.freeze(["LR", "TB"]);
export const LAYOUT_MODES = Object.freeze(["layered", "hierarchical", "manual"]);
export const HIGHLIGHT_MODES = Object.freeze(["none", "dependencies", "critical-path", "custom"]);

export const GROUP_PADDING = Object.freeze({ x: 24, top: 44, bottom: 20 });
export const COLLAPSED_GROUP_SIZE = Object.freeze({ width: 200, height: 76 });

export const FLOW_LIMITS = Object.freeze({
  maxNodes: 200,
  maxEdges: 400,
  maxGroups: 64,
  maxLabelLength: 200,
  maxDescriptionLength: 2000,
  maxCoord: 100000,
});

const RESERVED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

export function clone(value) {
  if (value === null || value === undefined) return value;
  return JSON.parse(JSON.stringify(value));
}

export function nodeWidth(node) {
  if (Number.isFinite(node?.width) && node.width > 0) {
    return clamp(node.width, NODE.minWidth, NODE.maxWidth);
  }
  return node?.isGroup ? COLLAPSED_GROUP_SIZE.width : NODE.width;
}

export function nodeHeight(node) {
  if (Number.isFinite(node?.height) && node.height > 0) {
    return clamp(node.height, NODE.minHeight, NODE.maxHeight);
  }
  return node?.isGroup ? COLLAPSED_GROUP_SIZE.height : NODE.height;
}

export function nodeRect(node) {
  return {
    x: Number.isFinite(node?.x) ? node.x : 0,
    y: Number.isFinite(node?.y) ? node.y : 0,
    width: nodeWidth(node),
    height: nodeHeight(node),
  };
}

export const screenPoint = (p, v) => ({
  x: p.x * v.zoom + v.x,
  y: p.y * v.zoom + v.y,
});

export const worldPoint = (p, v) => ({
  x: (p.x - v.x) / v.zoom,
  y: (p.y - v.y) / v.zoom,
});

export function zoomAt(v, zoom, point) {
  const anchor = worldPoint(point, v);
  const z = clamp(zoom, 0.25, 2);
  return {
    x: point.x - anchor.x * z,
    y: point.y - anchor.y * z,
    zoom: z,
  };
}

export function graphBounds(nodes) {
  if (!Array.isArray(nodes) || !nodes.length) {
    return { x: 0, y: 0, width: NODE.width, height: NODE.height };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    const r = nodeRect(n);
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x + r.width > maxX) maxX = r.x + r.width;
    if (r.y + r.height > maxY) maxY = r.y + r.height;
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

export function fitGraph(nodes, size, padding = 36) {
  const width = Math.max(1, Number.isFinite(size?.width) ? size.width : 600);
  const height = Math.max(1, Number.isFinite(size?.height) ? size.height : 400);
  const b = graphBounds(nodes);
  const zoom = clamp(
    Math.min(
      Math.max(1, width - padding * 2) / b.width,
      Math.max(1, height - padding * 2) / b.height,
    ),
    0.25,
    1.2,
  );
  return {
    x: (width - b.width * zoom) / 2 - b.x * zoom,
    y: (height - b.height * zoom) / 2 - b.y * zoom,
    zoom,
  };
}

export function port(node, direction, layoutDirection = "LR") {
  const r = nodeRect(node);
  if (layoutDirection === "TB") {
    return {
      x: r.x + r.width / 2,
      y: r.y + (direction === "out" ? r.height : 0),
    };
  }
  return {
    x: r.x + (direction === "out" ? r.width : 0),
    y: r.y + r.height / 2,
  };
}

// Route graph presses through one measured canvas hitbox.
export function flowTarget(nodes, viewport, point, panMode = false, options = {}) {
  if (panMode) return { kind: "pan" };
  const layoutDirection = options.direction === "TB" ? "TB" : "LR";
  const readOnly = Boolean(options.readOnly);
  const list = Array.isArray(nodes) ? nodes : [];

  for (const node of [...list].reverse()) {
    const r = nodeRect(node);
    const p = screenPoint(r, viewport);
    const sw = r.width * viewport.zoom;
    const sh = r.height * viewport.zoom;

    if (!readOnly && !node.isGroup) {
      // Bottom-right resize handle hitbox
      const rx = p.x + sw;
      const ry = p.y + sh;
      if (Math.abs(point.x - rx) <= 11 && Math.abs(point.y - ry) <= 11) {
        return { kind: "resize", id: node.id };
      }

      for (const direction of ["in", "out"]) {
        if ((direction === "in" && node.type === "source") || (direction === "out" && node.type === "output")) {
          continue;
        }
        const hp = screenPoint(port(node, direction, layoutDirection), viewport);
        if (Math.hypot(hp.x - point.x, hp.y - point.y) <= 12) {
          return { kind: "handle", id: node.id, direction };
        }
      }
    }

    if (point.x >= p.x && point.x <= p.x + sw && point.y >= p.y && point.y <= p.y + sh) {
      if (node.isGroup) {
        return { kind: "group-proxy", id: node.id };
      }
      return { kind: "node", id: node.id };
    }
  }
  return null;
}

export function edgeCurve(source, target, viewport, layoutDirection = "LR") {
  const a = screenPoint(port(source, "out", layoutDirection), viewport);
  const b = screenPoint(port(target, "in", layoutDirection), viewport);
  if (layoutDirection === "TB") {
    const dy = b.y - a.y;
    const bend = Math.max(40 * viewport.zoom, Math.abs(dy) * 0.5);
    if (dy < -8) {
      // Back-edge arc slightly offset horizontally so cycles remain readable
      const side = Math.max(54 * viewport.zoom, Math.abs(b.x - a.x) * 0.35);
      return {
        a,
        b,
        c: { x: a.x + side, y: a.y + bend * 0.7 },
        d: { x: b.x + side, y: b.y - bend * 0.7 },
      };
    }
    return {
      a,
      b,
      c: { x: a.x, y: a.y + bend },
      d: { x: b.x, y: b.y - bend },
    };
  }
  const dx = b.x - a.x;
  const bend = Math.max(40 * viewport.zoom, Math.abs(dx) * 0.5);
  if (dx < -8) {
    // Back-edge arc slightly offset vertically so cycles remain readable
    const lift = Math.max(48 * viewport.zoom, Math.abs(b.y - a.y) * 0.35);
    return {
      a,
      b,
      c: { x: a.x + bend * 0.7, y: a.y - lift },
      d: { x: b.x - bend * 0.7, y: b.y - lift },
    };
  }
  return {
    a,
    b,
    c: { x: a.x + bend, y: a.y },
    d: { x: b.x - bend, y: b.y },
  };
}

export function curvePoint(curve, t) {
  const q = 1 - t;
  const { a, b, c, d } = curve;
  return {
    x: q * q * q * a.x + 3 * q * q * t * c.x + 3 * q * t * t * d.x + t * t * t * b.x,
    y: q * q * q * a.y + 3 * q * q * t * c.y + 3 * q * t * t * d.y + t * t * t * b.y,
  };
}

export function hitEdge(nodes, edges, viewport, point, tolerance = 9, layoutDirection = "LR") {
  let closest = null;
  let distance = tolerance;
  const byId = new Map((nodes ?? []).map(n => [n.id, n]));
  for (const edge of edges ?? []) {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (!source || !target) continue;
    const curve = edgeCurve(source, target, viewport, layoutDirection);
    for (let step = 0; step <= 40; step++) {
      const p = curvePoint(curve, step / 40);
      const d = Math.hypot(point.x - p.x, point.y - p.y);
      if (d < distance) {
        closest = edge.id;
        distance = d;
      }
    }
  }
  return closest;
}

export function connectionError(nodes, edges, source, target) {
  const a = nodes.find(n => n.id === source);
  const b = nodes.find(n => n.id === target);
  if (!a || !b) return "Choose an existing source and target.";
  if (source === target) return "A node cannot connect to itself.";
  if (a.type === "output" || b.type === "source") {
    return "Connect an output handle to an input handle.";
  }
  if (edges.some(e => e.source === source && e.target === target)) {
    return "These nodes are already connected.";
  }
  return null;
}

export function moveNode(nodes, id, point, snap = true) {
  const round = n => clamp(snap ? Math.round(n / 20) * 20 : n, -FLOW_LIMITS.maxCoord, FLOW_LIMITS.maxCoord);
  return nodes.map(n => (n.id === id ? { ...n, x: round(point.x), y: round(point.y) } : n));
}

export function moveNodes(nodes, ids, delta, snap = true) {
  const idSet = ids instanceof Set ? ids : new Set(ids ?? []);
  if (!idSet.size) return nodes;
  const dx = Number.isFinite(delta?.x) ? delta.x : 0;
  const dy = Number.isFinite(delta?.y) ? delta.y : 0;
  const round = n => clamp(snap ? Math.round(n / 20) * 20 : n, -FLOW_LIMITS.maxCoord, FLOW_LIMITS.maxCoord);
  return nodes.map(n => (idSet.has(n.id) ? { ...n, x: round(n.x + dx), y: round(n.y + dy) } : n));
}

export function removeSelection(graph, selected) {
  if (!selected) return graph;
  let removedNodeIds = new Set();
  let removedEdgeId = null;

  if (selected instanceof Set || Array.isArray(selected)) {
    removedNodeIds = new Set(selected);
  } else if (selected.kind === "node" && selected.id) {
    removedNodeIds.add(selected.id);
  } else if (selected.kind === "edge" && selected.id) {
    removedEdgeId = selected.id;
  } else if (selected.nodeIds || selected.edgeId) {
    removedNodeIds = new Set(selected.nodeIds ?? []);
    removedEdgeId = selected.edgeId ?? null;
  }

  return {
    ...graph,
    nodes: graph.nodes.filter(n => !removedNodeIds.has(n.id)),
    edges: graph.edges.filter(
      e =>
        e.id !== removedEdgeId &&
        !removedNodeIds.has(e.source) &&
        !removedNodeIds.has(e.target),
    ),
  };
}

// ---- Security & Schema Validation ----

function findReservedKey(value, path = "$", seen = new Set()) {
  if (!value || typeof value !== "object") return null;
  if (seen.has(value)) return null;
  seen.add(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const hit = findReservedKey(value[i], `${path}[${i}]`, seen);
      if (hit) return hit;
    }
    return null;
  }
  for (const key of Object.keys(value)) {
    if (RESERVED_KEYS.has(key)) {
      return `${path}.${key}`;
    }
    if (typeof value[key] === "function") {
      return `${path}.${key} (function not allowed)`;
    }
    const hit = findReservedKey(value[key], `${path}.${key}`, seen);
    if (hit) return hit;
  }
  return null;
}

function hasRawReservedKey(jsonString) {
  return /"(__proto__|constructor|prototype)"\s*:/.test(jsonString);
}

function normalizeParentId(entry) {
  const raw = entry?.parentId ?? entry?.group_id ?? null;
  if (raw === null || raw === undefined || raw === "") return null;
  return typeof raw === "string" ? raw : null;
}

function detectGroupCycles(groups) {
  const byId = new Map(groups.map(g => [g.id, g]));
  const cycles = [];
  for (const g of groups) {
    const visited = new Set([g.id]);
    let cursor = g.parentId;
    while (cursor) {
      if (visited.has(cursor)) {
        cycles.push(g.id);
        break;
      }
      visited.add(cursor);
      cursor = byId.get(cursor)?.parentId ?? null;
    }
  }
  return cycles;
}

/**
 * Validate and normalize a portable Flow JSON string or object.
 * Never throws; returns `{ ok, errors, graph }`.
 */
export function validateGraphJson(jsonOrObj, options = {}) {
  const errors = [];
  let data = jsonOrObj;

  if (typeof jsonOrObj === "string") {
    if (hasRawReservedKey(jsonOrObj)) {
      errors.push({
        code: "RESERVED_KEY",
        path: "$",
        message: "Reserved prototype key is not allowed in graph JSON.",
      });
      return { ok: false, errors, graph: null };
    }
    try {
      data = JSON.parse(jsonOrObj);
    } catch (err) {
      errors.push({
        code: "INVALID_JSON",
        path: "$",
        message: `Malformed JSON: ${err?.message ?? "parse error"}`,
      });
      return { ok: false, errors, graph: null };
    }
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    errors.push({
      code: "INVALID_ROOT",
      path: "$",
      message: "Graph root must be a plain JSON object.",
    });
    return { ok: false, errors, graph: null };
  }

  const reservedPath = findReservedKey(data);
  if (reservedPath) {
    errors.push({
      code: "RESERVED_KEY",
      path: reservedPath,
      message: `Disallowed key or executable value at ${reservedPath}.`,
    });
    return { ok: false, errors, graph: null };
  }

  if (data.schema_version !== undefined && data.schema_version !== FLOW_SCHEMA_VERSION) {
    errors.push({
      code: "UNSUPPORTED_SCHEMA_VERSION",
      path: "$.schema_version",
      message: `Unsupported schema_version "${data.schema_version}". Expected ${FLOW_SCHEMA_VERSION}.`,
    });
  }

  if (data.mode !== undefined && data.mode !== "readonly" && data.mode !== "interactive") {
    errors.push({
      code: "INVALID_FIELD",
      path: "$.mode",
      message: `Invalid mode "${data.mode}". Expected "readonly" or "interactive".`,
    });
  }

  if (data.layout !== undefined && !LAYOUT_MODES.includes(data.layout)) {
    errors.push({
      code: "INVALID_FIELD",
      path: "$.layout",
      message: `Invalid layout "${data.layout}". Expected one of ${LAYOUT_MODES.join(", ")}.`,
    });
  }

  if (data.direction !== undefined && !LAYOUT_DIRECTIONS.includes(data.direction)) {
    errors.push({
      code: "INVALID_FIELD",
      path: "$.direction",
      message: `Invalid direction "${data.direction}". Expected "LR" or "TB".`,
    });
  }

  if (!Array.isArray(data.nodes)) {
    errors.push({
      code: "INVALID_FIELD",
      path: "$.nodes",
      message: "Graph must contain a nodes array.",
    });
  }
  if (!Array.isArray(data.edges)) {
    errors.push({
      code: "INVALID_FIELD",
      path: "$.edges",
      message: "Graph must contain an edges array.",
    });
  }
  if (data.groups !== undefined && !Array.isArray(data.groups)) {
    errors.push({
      code: "INVALID_FIELD",
      path: "$.groups",
      message: "groups must be an array when provided.",
    });
  }

  if (errors.length) return { ok: false, errors, graph: null };

  if (data.nodes.length > FLOW_LIMITS.maxNodes) {
    errors.push({
      code: "SIZE_LIMIT_EXCEEDED",
      path: "$.nodes",
      message: `Node count (${data.nodes.length}) exceeds maximum of ${FLOW_LIMITS.maxNodes}.`,
    });
  }
  if (data.edges.length > FLOW_LIMITS.maxEdges) {
    errors.push({
      code: "SIZE_LIMIT_EXCEEDED",
      path: "$.edges",
      message: `Edge count (${data.edges.length}) exceeds maximum of ${FLOW_LIMITS.maxEdges}.`,
    });
  }
  const rawGroups = data.groups ?? [];
  if (rawGroups.length > FLOW_LIMITS.maxGroups) {
    errors.push({
      code: "SIZE_LIMIT_EXCEEDED",
      path: "$.groups",
      message: `Group count (${rawGroups.length}) exceeds maximum of ${FLOW_LIMITS.maxGroups}.`,
    });
  }

  const groupIds = new Set();
  const groups = [];
  for (let i = 0; i < rawGroups.length; i++) {
    const g = rawGroups[i];
    const gPath = `$.groups[${i}]`;
    if (!g || typeof g !== "object" || Array.isArray(g)) {
      errors.push({ code: "INVALID_GROUP", path: gPath, message: "Group entry must be an object." });
      continue;
    }
    if (typeof g.id !== "string" || !g.id.trim()) {
      errors.push({ code: "INVALID_GROUP", path: `${gPath}.id`, message: "Group requires a non-empty string id." });
      continue;
    }
    if (groupIds.has(g.id)) {
      errors.push({ code: "DUPLICATE_ID", path: `${gPath}.id`, message: `Duplicate group id "${g.id}".` });
      continue;
    }
    groupIds.add(g.id);
    const parentId = normalizeParentId(g);
    if ((g.parentId !== undefined && g.parentId !== null && typeof g.parentId !== "string") ||
        (g.group_id !== undefined && g.group_id !== null && typeof g.group_id !== "string")) {
      errors.push({ code: "INVALID_FIELD", path: `${gPath}.parentId`, message: "Group parentId must be a string or null." });
      continue;
    }
    groups.push({
      id: g.id,
      label: String(g.label ?? g.id).slice(0, FLOW_LIMITS.maxLabelLength),
      parentId,
      collapsed: Boolean(g.collapsed),
      ...(typeof g.description === "string" ? { description: g.description.slice(0, FLOW_LIMITS.maxDescriptionLength) } : {}),
      ...(typeof g.color === "string" ? { color: g.color } : {}),
    });
  }

  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    if (g.parentId !== null && !groupIds.has(g.parentId)) {
      errors.push({
        code: "INVALID_GROUP_REF",
        path: `$.groups[${i}].parentId`,
        message: `Group "${g.id}" references missing parent group "${g.parentId}".`,
      });
    }
  }
  const groupCycles = detectGroupCycles(groups);
  for (const gid of groupCycles) {
    errors.push({
      code: "GROUP_CYCLE",
      path: "$.groups",
      message: `Group "${gid}" participates in a parentId cycle.`,
    });
  }

  const requireManualCoords = data.layout === "manual" || Boolean(options.requireCoords);
  const nodeIds = new Set();
  const nodes = [];
  let missingCoords = false;

  for (let i = 0; i < data.nodes.length; i++) {
    const n = data.nodes[i];
    const nPath = `$.nodes[${i}]`;
    if (!n || typeof n !== "object" || Array.isArray(n)) {
      errors.push({ code: "INVALID_NODE", path: nPath, message: "Node entry must be an object." });
      continue;
    }
    if (typeof n.id !== "string" || !n.id.trim()) {
      errors.push({ code: "INVALID_NODE", path: `${nPath}.id`, message: "Node requires a non-empty string id." });
      continue;
    }
    if (nodeIds.has(n.id) || groupIds.has(n.id)) {
      errors.push({ code: "DUPLICATE_ID", path: `${nPath}.id`, message: `Duplicate node or group id "${n.id}".` });
      continue;
    }
    if (n.type !== undefined && !NODE_TYPES.includes(n.type)) {
      errors.push({
        code: "INVALID_FIELD",
        path: `${nPath}.type`,
        message: `Invalid node type "${n.type}". Expected one of ${NODE_TYPES.join(", ")}.`,
      });
      continue;
    }
    if (n.status !== undefined && !NODE_STATUSES.includes(n.status)) {
      errors.push({
        code: "INVALID_FIELD",
        path: `${nPath}.status`,
        message: `Invalid node status "${n.status}". Expected one of ${NODE_STATUSES.join(", ")}.`,
      });
      continue;
    }
    const hasX = n.x !== undefined && n.x !== null;
    const hasY = n.y !== undefined && n.y !== null;
    if ((hasX && !Number.isFinite(n.x)) || (hasY && !Number.isFinite(n.y))) {
      errors.push({ code: "INVALID_FIELD", path: nPath, message: `Node "${n.id}" has non-finite coordinates.` });
      continue;
    }
    if (!hasX || !hasY) {
      if (requireManualCoords) {
        errors.push({
          code: "INVALID_FIELD",
          path: nPath,
          message: `Node "${n.id}" requires finite x and y in manual layout.`,
        });
        continue;
      }
      missingCoords = true;
    }
    if (n.width !== undefined && (!Number.isFinite(n.width) || n.width <= 0)) {
      errors.push({ code: "INVALID_FIELD", path: `${nPath}.width`, message: `Node "${n.id}" width must be a positive finite number.` });
      continue;
    }
    if (n.height !== undefined && (!Number.isFinite(n.height) || n.height <= 0)) {
      errors.push({ code: "INVALID_FIELD", path: `${nPath}.height`, message: `Node "${n.id}" height must be a positive finite number.` });
      continue;
    }
    if (n.duration !== undefined && (!Number.isFinite(n.duration) || n.duration < 0)) {
      errors.push({ code: "INVALID_FIELD", path: `${nPath}.duration`, message: `Node "${n.id}" duration must be a non-negative finite number.` });
      continue;
    }
    if (n.weight !== undefined && (!Number.isFinite(n.weight) || n.weight < 0)) {
      errors.push({ code: "INVALID_FIELD", path: `${nPath}.weight`, message: `Node "${n.id}" weight must be a non-negative finite number.` });
      continue;
    }
    const parentId = normalizeParentId(n);
    if ((n.parentId !== undefined && n.parentId !== null && typeof n.parentId !== "string") ||
        (n.group_id !== undefined && n.group_id !== null && typeof n.group_id !== "string")) {
      errors.push({ code: "INVALID_FIELD", path: `${nPath}.parentId`, message: `Node "${n.id}" parentId must be a string or null.` });
      continue;
    }
    if (parentId !== null && !groupIds.has(parentId)) {
      errors.push({
        code: "INVALID_GROUP_REF",
        path: `${nPath}.parentId`,
        message: `Node "${n.id}" references missing group "${parentId}".`,
      });
      continue;
    }

    nodeIds.add(n.id);
    const normalized = {
      id: n.id,
      label: String(n.label ?? n.id).slice(0, FLOW_LIMITS.maxLabelLength),
      type: n.type ?? "action",
      status: n.status ?? "idle",
      description: String(n.description ?? "").slice(0, FLOW_LIMITS.maxDescriptionLength),
      x: hasX ? clamp(n.x, -FLOW_LIMITS.maxCoord, FLOW_LIMITS.maxCoord) : 0,
      y: hasY ? clamp(n.y, -FLOW_LIMITS.maxCoord, FLOW_LIMITS.maxCoord) : 0,
      width: n.width !== undefined ? clamp(n.width, NODE.minWidth, NODE.maxWidth) : NODE.width,
      height: n.height !== undefined ? clamp(n.height, NODE.minHeight, NODE.maxHeight) : NODE.height,
      parentId,
    };
    if (n.duration !== undefined) normalized.duration = n.duration;
    if (n.weight !== undefined) normalized.weight = n.weight;
    if (n.data !== undefined && n.data !== null && typeof n.data === "object") {
      normalized.data = clone(n.data);
    }
    nodes.push(normalized);
  }

  const edgeIds = new Set();
  const edges = [];
  for (let i = 0; i < data.edges.length; i++) {
    const e = data.edges[i];
    const ePath = `$.edges[${i}]`;
    if (!e || typeof e !== "object" || Array.isArray(e)) {
      errors.push({ code: "INVALID_EDGE", path: ePath, message: "Edge entry must be an object." });
      continue;
    }
    if (typeof e.id !== "string" || !e.id.trim()) {
      errors.push({ code: "INVALID_EDGE", path: `${ePath}.id`, message: "Edge requires a non-empty string id." });
      continue;
    }
    if (edgeIds.has(e.id)) {
      errors.push({ code: "DUPLICATE_ID", path: `${ePath}.id`, message: `Duplicate edge id "${e.id}".` });
      continue;
    }
    if (e.weight !== undefined && (!Number.isFinite(e.weight) || e.weight < 0)) {
      errors.push({ code: "INVALID_FIELD", path: `${ePath}.weight`, message: `Edge "${e.id}" weight must be non-negative.` });
      continue;
    }
    const connErr = connectionError(nodes, edges, e.source, e.target);
    if (connErr) {
      errors.push({ code: "INVALID_EDGE", path: ePath, message: `Edge "${e.id}": ${connErr}` });
      continue;
    }
    edgeIds.add(e.id);
    const normalizedEdge = {
      id: e.id,
      source: e.source,
      target: e.target,
      label: String(e.label ?? "").slice(0, FLOW_LIMITS.maxLabelLength),
    };
    if (e.weight !== undefined) normalizedEdge.weight = e.weight;
    edges.push(normalizedEdge);
  }

  if (data.highlight_path !== undefined) {
    if (!Array.isArray(data.highlight_path) || data.highlight_path.some(id => typeof id !== "string")) {
      errors.push({
        code: "INVALID_FIELD",
        path: "$.highlight_path",
        message: "highlight_path must be an array of node ID strings.",
      });
    }
  }

  if (errors.length) {
    return { ok: false, errors, graph: null };
  }

  const direction =
    data.direction ?? (data.layout === "hierarchical" ? "TB" : "LR");
  const layout =
    data.layout ?? (missingCoords ? "layered" : "manual");

  return {
    ok: true,
    errors: [],
    needsLayout: missingCoords || layout === "layered" || layout === "hierarchical",
    graph: {
      schema_version: FLOW_SCHEMA_VERSION,
      id: typeof data.id === "string" && data.id.trim() ? data.id : undefined,
      title: typeof data.title === "string" ? data.title.slice(0, FLOW_LIMITS.maxLabelLength) : undefined,
      mode: data.mode,
      layout,
      direction,
      nodes,
      edges,
      groups,
      highlight_path: Array.isArray(data.highlight_path) ? [...data.highlight_path] : [],
    },
  };
}

/** Backwards-compatible gallery helper; returns `{ nodes, edges, groups }` or `null`. */
export function restoreFlow(value) {
  const res = validateGraphJson(value, { requireCoords: true });
  if (!res.ok || !res.graph) return null;
  return {
    nodes: res.graph.nodes,
    edges: res.graph.edges,
    groups: res.graph.groups,
  };
}

// ---- Cycle Breaking (Deterministic DFS Feedback Arc Detection) ----

function breakCycles(nodes, edges) {
  const nodeIds = nodes.map(n => n.id);
  const nodeSet = new Set(nodeIds);
  const outAdj = new Map(nodeIds.map(id => [id, []]));
  const inDegree = new Map(nodeIds.map(id => [id, 0]));

  for (const e of edges) {
    if (!nodeSet.has(e.source) || !nodeSet.has(e.target) || e.source === e.target) continue;
    outAdj.get(e.source).push(e);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }

  // Visit zero-in-degree roots first (and source nodes before others) for deterministic layering
  const roots = [
    ...nodes.filter(n => inDegree.get(n.id) === 0 && n.type === "source"),
    ...nodes.filter(n => inDegree.get(n.id) === 0 && n.type !== "source"),
    ...nodes.filter(n => inDegree.get(n.id) > 0),
  ];

  const state = new Map(); // 0/undefined = unvisited, 1 = on stack, 2 = done
  const backEdgeIds = new Set();

  function dfs(u) {
    state.set(u, 1);
    for (const edge of outAdj.get(u) ?? []) {
      const v = edge.target;
      const st = state.get(v) ?? 0;
      if (st === 1) {
        backEdgeIds.add(edge.id);
      } else if (st === 0) {
        dfs(v);
      }
    }
    state.set(u, 2);
  }

  for (const n of roots) {
    if ((state.get(n.id) ?? 0) === 0) dfs(n.id);
  }

  const dagEdges = edges.filter(
    e => nodeSet.has(e.source) && nodeSet.has(e.target) && e.source !== e.target && !backEdgeIds.has(e.id),
  );

  return { dagEdges, backEdgeIds, hasCycles: backEdgeIds.size > 0 };
}

// ---- 1. Automatic Hierarchical & Layered Layout ----

/**
 * Sugiyama-style layered auto-layout in pure JS.
 * Supports `"LR"` and `"TB"`, handles cycles cleanly via feedback-arc breaking,
 * minimizes edge crossings via multi-pass barycenter ordering, and guarantees
 * non-overlapping coordinates respecting per-node `width` / `height`.
 */
export function computeAutoLayout(nodes, edges, options = {}) {
  const list = Array.isArray(nodes) ? nodes : [];
  if (!list.length) {
    return { nodes: [], layers: [], hasCycles: false, direction: options.direction === "TB" ? "TB" : "LR" };
  }

  const direction = options.direction === "TB" ? "TB" : "LR";
  const nodeSpacing = Math.max(12, Number.isFinite(options.nodeSpacing) ? options.nodeSpacing : 48);
  const rankSpacing = Math.max(24, Number.isFinite(options.rankSpacing) ? options.rankSpacing : 96);
  const padding = Math.max(0, Number.isFinite(options.padding) ? options.padding : 40);

  const indexMap = new Map(list.map((n, idx) => [n.id, idx]));
  const byId = new Map(list.map(n => [n.id, n]));
  const { dagEdges, hasCycles } = breakCycles(list, edges ?? []);

  // Topological sort (Kahn) + longest-path rank assignment
  const inDeg = new Map(list.map(n => [n.id, 0]));
  const outNeighbors = new Map(list.map(n => [n.id, []]));
  const inNeighbors = new Map(list.map(n => [n.id, []]));

  for (const e of dagEdges) {
    outNeighbors.get(e.source).push(e.target);
    inNeighbors.get(e.target).push(e.source);
    inDeg.set(e.target, (inDeg.get(e.target) ?? 0) + 1);
  }

  const queue = list.filter(n => inDeg.get(n.id) === 0).map(n => n.id);
  const rank = new Map(list.map(n => [n.id, 0]));
  const topo = [];

  for (let head = 0; head < queue.length; head++) {
    const u = queue[head];
    topo.push(u);
    const r = rank.get(u) ?? 0;
    for (const v of outNeighbors.get(u)) {
      if ((rank.get(v) ?? 0) < r + 1) {
        rank.set(v, r + 1);
      }
      const nextDeg = inDeg.get(v) - 1;
      inDeg.set(v, nextDeg);
      if (nextDeg === 0) queue.push(v);
    }
  }

  // Fallback for any node not reached (should not happen after breakCycles)
  for (const n of list) {
    if (!topo.includes(n.id)) topo.push(n.id);
  }

  const maxRank = Math.max(0, ...rank.values());
  const layers = Array.from({ length: maxRank + 1 }, () => []);
  for (const n of list) {
    layers[rank.get(n.id) ?? 0].push(n.id);
  }

  // Barycenter crossing minimization (alternating forward & backward sweeps)
  const sortLayerByNeighbors = (layerIdx, neighborMap, prevLayerIdx) => {
    const refPos = new Map();
    layers[prevLayerIdx].forEach((id, i) => refPos.set(id, i));
    const currentPos = new Map();
    layers[layerIdx].forEach((id, i) => currentPos.set(id, i));

    const scored = layers[layerIdx].map(id => {
      const neighbors = (neighborMap.get(id) ?? []).filter(nid => refPos.has(nid));
      const bary = neighbors.length
        ? neighbors.reduce((sum, nid) => sum + refPos.get(nid), 0) / neighbors.length
        : currentPos.get(id);
      const groupKey = byId.get(id)?.parentId ?? "";
      return { id, bary, groupKey, orig: indexMap.get(id) ?? 0 };
    });

    scored.sort((a, b) => {
      if (Math.abs(a.bary - b.bary) > 1e-6) return a.bary - b.bary;
      if (a.groupKey !== b.groupKey) return a.groupKey.localeCompare(b.groupKey);
      return a.orig - b.orig;
    });

    layers[layerIdx] = scored.map(s => s.id);
  };

  for (let pass = 0; pass < 4; pass++) {
    for (let l = 1; l < layers.length; l++) {
      sortLayerByNeighbors(l, inNeighbors, l - 1);
    }
    for (let l = layers.length - 2; l >= 0; l--) {
      sortLayerByNeighbors(l, outNeighbors, l + 1);
    }
  }

  // Coordinate assignment
  const positions = new Map();
  if (direction === "LR") {
    const colWidths = layers.map(layer =>
      layer.length ? Math.max(...layer.map(id => nodeWidth(byId.get(id)))) : NODE.width,
    );
    const colHeights = layers.map(layer =>
      layer.reduce((sum, id, i) => sum + nodeHeight(byId.get(id)) + (i > 0 ? nodeSpacing : 0), 0),
    );
    const maxColHeight = Math.max(0, ...colHeights);

    let xCursor = padding;
    for (let l = 0; l < layers.length; l++) {
      const layer = layers[l];
      const colW = colWidths[l];
      let yCursor = padding + (maxColHeight - colHeights[l]) / 2;
      for (const id of layer) {
        const n = byId.get(id);
        const w = nodeWidth(n);
        const h = nodeHeight(n);
        positions.set(id, {
          x: Math.round(xCursor + (colW - w) / 2),
          y: Math.round(yCursor),
        });
        yCursor += h + nodeSpacing;
      }
      xCursor += colW + rankSpacing;
    }
  } else {
    // TB: top-to-bottom ranks
    const rowHeights = layers.map(layer =>
      layer.length ? Math.max(...layer.map(id => nodeHeight(byId.get(id)))) : NODE.height,
    );
    const rowWidths = layers.map(layer =>
      layer.reduce((sum, id, i) => sum + nodeWidth(byId.get(id)) + (i > 0 ? nodeSpacing : 0), 0),
    );
    const maxRowWidth = Math.max(0, ...rowWidths);

    let yCursor = padding;
    for (let l = 0; l < layers.length; l++) {
      const layer = layers[l];
      const rowH = rowHeights[l];
      let xCursor = padding + (maxRowWidth - rowWidths[l]) / 2;
      for (const id of layer) {
        const n = byId.get(id);
        const w = nodeWidth(n);
        const h = nodeHeight(n);
        positions.set(id, {
          x: Math.round(xCursor),
          y: Math.round(yCursor + (rowH - h) / 2),
        });
        xCursor += w + nodeSpacing;
      }
      yCursor += rowH + rankSpacing;
    }
  }

  const laidOut = list.map(n => {
    const pos = positions.get(n.id);
    return pos ? { ...n, x: pos.x, y: pos.y } : { ...n };
  });

  return { nodes: laidOut, layers, hasCycles, direction };
}

// ---- 2. Collapsible Groups & Nested Subgraphs ----

function aggregateGroupStatus(nodes) {
  if (!nodes.length) return "idle";
  if (nodes.some(n => n.status === "blocked")) return "blocked";
  if (nodes.some(n => n.status === "running")) return "running";
  if (nodes.every(n => n.status === "done")) return "done";
  return "idle";
}

function groupAncestorChain(groupId, groupById) {
  const chain = [];
  const seen = new Set();
  let cur = groupId;
  while (cur && !seen.has(cur)) {
    const g = groupById.get(cur);
    if (!g) break;
    seen.add(cur);
    chain.push(g);
    cur = g.parentId;
  }
  return chain; // nearest -> outermost
}

/**
 * Compute visible nodes, visible expanded group containers, collapsed group proxy nodes,
 * and visible edges (including summarized proxy edges to/from collapsed groups).
 */
export function computeVisibleGraph(nodes, edges, groups = []) {
  const allNodes = Array.isArray(nodes) ? nodes : [];
  const allEdges = Array.isArray(edges) ? edges : [];
  const allGroups = Array.isArray(groups) ? groups : [];
  const groupById = new Map(allGroups.map(g => [g.id, g]));

  // Map each groupId to its outermost collapsed ancestor group (including itself if collapsed)
  const outermostCollapsed = new Map();
  for (const g of allGroups) {
    const chain = groupAncestorChain(g.id, groupById);
    let collapsedRoot = null;
    for (const anc of chain) {
      if (anc.collapsed) collapsedRoot = anc.id;
    }
    outermostCollapsed.set(g.id, collapsedRoot);
  }

  // Group descendants per group (for proxy node sizing/positioning & child counts)
  const descendantsByGroup = new Map(allGroups.map(g => [g.id, []]));
  for (const n of allNodes) {
    if (!n.parentId || !groupById.has(n.parentId)) continue;
    for (const anc of groupAncestorChain(n.parentId, groupById)) {
      descendantsByGroup.get(anc.id).push(n);
    }
  }

  const visibleNodes = [];
  const hiddenNodeIds = new Set();
  const collapsedGroupIds = new Set();

  for (const n of allNodes) {
    const collapsedAnc = n.parentId ? outermostCollapsed.get(n.parentId) ?? null : null;
    if (collapsedAnc) {
      hiddenNodeIds.add(n.id);
    } else {
      visibleNodes.push(n);
    }
  }

  // Add proxy nodes for collapsed groups whose own ancestors are NOT collapsed
  const proxyNodesByGroupId = new Map();
  for (const g of allGroups) {
    if (!g.collapsed) continue;
    const parentCollapsed = g.parentId ? outermostCollapsed.get(g.parentId) ?? null : null;
    if (parentCollapsed) continue; // swallowed by an outer collapsed ancestor
    collapsedGroupIds.add(g.id);
    const members = descendantsByGroup.get(g.id) ?? [];
    const bounds = members.length
      ? graphBounds(members)
      : { x: 0, y: 0, width: COLLAPSED_GROUP_SIZE.width, height: COLLAPSED_GROUP_SIZE.height };
    const proxy = {
      id: g.id,
      groupId: g.id,
      label: g.label,
      type: "group",
      status: aggregateGroupStatus(members),
      description: g.description ?? `Collapsed group (${members.length} ${members.length === 1 ? "node" : "nodes"})`,
      isGroup: true,
      collapsed: true,
      parentId: g.parentId ?? null,
      childCount: members.length,
      descendantIds: members.map(m => m.id),
      x: Math.round(bounds.x + Math.max(0, (bounds.width - COLLAPSED_GROUP_SIZE.width) / 2)),
      y: Math.round(bounds.y + Math.max(0, (bounds.height - COLLAPSED_GROUP_SIZE.height) / 2)),
      width: COLLAPSED_GROUP_SIZE.width,
      height: COLLAPSED_GROUP_SIZE.height,
      ...(g.color ? { color: g.color } : {}),
    };
    visibleNodes.push(proxy);
    proxyNodesByGroupId.set(g.id, proxy);
  }

  // Compute bounding boxes for visible expanded groups (inner-to-outer so parents wrap children)
  const depthOf = g => groupAncestorChain(g.id, groupById).length - 1;
  const expandedGroups = allGroups
    .filter(g => !g.collapsed && !(g.parentId && outermostCollapsed.get(g.parentId)))
    .map(g => ({ ...g, depth: depthOf(g) }));

  // Compute boxes from deepest to shallowest
  const boxByGroup = new Map();
  const byDepthDesc = [...expandedGroups].sort((a, b) => b.depth - a.depth);
  for (const g of byDepthDesc) {
    const rects = [];
    for (const n of visibleNodes) {
      if (n.parentId === g.id) rects.push(nodeRect(n));
    }
    for (const childGroup of expandedGroups) {
      if (childGroup.parentId === g.id && boxByGroup.has(childGroup.id)) {
        rects.push(boxByGroup.get(childGroup.id));
      }
    }
    if (!rects.length) {
      boxByGroup.set(g.id, {
        x: 0,
        y: 0,
        width: COLLAPSED_GROUP_SIZE.width + GROUP_PADDING.x * 2,
        height: COLLAPSED_GROUP_SIZE.height + GROUP_PADDING.top + GROUP_PADDING.bottom,
      });
    } else {
      const minX = Math.min(...rects.map(r => r.x)) - GROUP_PADDING.x;
      const minY = Math.min(...rects.map(r => r.y)) - GROUP_PADDING.top;
      const maxX = Math.max(...rects.map(r => r.x + r.width)) + GROUP_PADDING.x;
      const maxY = Math.max(...rects.map(r => r.y + r.height)) + GROUP_PADDING.bottom;
      boxByGroup.set(g.id, {
        x: minX,
        y: minY,
        width: maxX - minX,
        height: maxY - minY,
      });
    }
  }

  // Render outer-to-inner (depth ascending)
  const visibleGroups = [...expandedGroups]
    .sort((a, b) => a.depth - b.depth)
    .map(g => ({
      ...g,
      ...boxByGroup.get(g.id),
      childCount: (descendantsByGroup.get(g.id) ?? []).length,
    }));

  // Resolve visible & proxy edges
  const nodeById = new Map(allNodes.map(n => [n.id, n]));
  const effectiveEndpoint = nodeId => {
    const node = nodeById.get(nodeId);
    if (!node) return null;
    if (node.parentId) {
      const collapsedAnc = outermostCollapsed.get(node.parentId);
      if (collapsedAnc) return collapsedAnc;
    }
    return nodeId;
  };

  const visibleEdges = [];
  const proxyEdgesByKey = new Map();

  for (const edge of allEdges) {
    const effSource = effectiveEndpoint(edge.source);
    const effTarget = effectiveEndpoint(edge.target);
    if (!effSource || !effTarget) continue;
    if (effSource === effTarget) continue; // internal to a single collapsed group

    if (effSource === edge.source && effTarget === edge.target) {
      visibleEdges.push({ ...edge, isProxy: false, originalEdgeIds: [edge.id], count: 1 });
    } else {
      const key = `${effSource}->${effTarget}`;
      let proxy = proxyEdgesByKey.get(key);
      if (!proxy) {
        proxy = {
          id: `proxy:${effSource}->${effTarget}`,
          source: effSource,
          target: effTarget,
          label: edge.label ?? "",
          isProxy: true,
          originalEdgeIds: [edge.id],
          count: 1,
        };
        proxyEdgesByKey.set(key, proxy);
        visibleEdges.push(proxy);
      } else {
        proxy.originalEdgeIds.push(edge.id);
        proxy.count += 1;
        proxy.label = `${proxy.count} edges`;
      }
    }
  }

  return {
    nodes: visibleNodes,
    edges: visibleEdges,
    groups: visibleGroups,
    collapsedGroupIds,
    hiddenNodeIds,
    proxyNodesByGroupId,
  };
}

// ---- 5. Search ----

export function searchGraphNodes(nodes, query, groups = []) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return [];
  const groupLabels = new Map((groups ?? []).map(g => [g.id, String(g.label ?? "").toLowerCase()]));

  const scored = [];
  for (const n of nodes ?? []) {
    const id = String(n.id ?? "").toLowerCase();
    const label = String(n.label ?? "").toLowerCase();
    const desc = String(n.description ?? "").toLowerCase();
    const type = String(n.type ?? "").toLowerCase();
    const status = String(n.status ?? "").toLowerCase();
    const parent = String(n.parentId ?? "").toLowerCase();
    const groupLabel = n.parentId ? groupLabels.get(n.parentId) ?? "" : "";

    let score = 0;
    if (id === q || label === q) score = 100;
    else if (label.startsWith(q) || id.startsWith(q)) score = 80;
    else if (label.includes(q) || id.includes(q)) score = 60;
    else if (desc.includes(q)) score = 40;
    else if (groupLabel.includes(q) || parent.includes(q)) score = 30;
    else if (type.includes(q) || status.includes(q)) score = 20;

    if (score > 0) scored.push({ node: n, score });
  }

  scored.sort((a, b) => b.score - a.score || a.node.label.localeCompare(b.node.label));
  return scored.map(s => s.node);
}

// ---- 7. Dependencies & Critical Path ----

/**
 * Compute upstream and downstream dependency sets (nodes + edges) for a node.
 * Cycle-safe via visited tracking.
 */
export function computeDependencies(nodes, edges, nodeId) {
  const empty = {
    nodeId: nodeId ?? null,
    upstreamNodeIds: new Set(),
    downstreamNodeIds: new Set(),
    upstreamEdgeIds: new Set(),
    downstreamEdgeIds: new Set(),
    relatedNodeIds: new Set(),
    relatedEdgeIds: new Set(),
  };
  const nodeSet = new Set((nodes ?? []).map(n => n.id));
  if (!nodeId || !nodeSet.has(nodeId)) return empty;

  const incoming = new Map();
  const outgoing = new Map();
  for (const id of nodeSet) {
    incoming.set(id, []);
    outgoing.set(id, []);
  }
  for (const e of edges ?? []) {
    if (!nodeSet.has(e.source) || !nodeSet.has(e.target)) continue;
    outgoing.get(e.source).push(e);
    incoming.get(e.target).push(e);
  }

  // Upstream BFS
  const upNodes = new Set();
  const upEdges = new Set();
  const upVisited = new Set([nodeId]);
  const upQueue = [nodeId];
  for (let i = 0; i < upQueue.length; i++) {
    const cur = upQueue[i];
    for (const e of incoming.get(cur) ?? []) {
      upEdges.add(e.id);
      if (e.source !== nodeId) upNodes.add(e.source);
      if (!upVisited.has(e.source)) {
        upVisited.add(e.source);
        upQueue.push(e.source);
      }
    }
  }

  // Downstream BFS
  const downNodes = new Set();
  const downEdges = new Set();
  const downVisited = new Set([nodeId]);
  const downQueue = [nodeId];
  for (let i = 0; i < downQueue.length; i++) {
    const cur = downQueue[i];
    for (const e of outgoing.get(cur) ?? []) {
      downEdges.add(e.id);
      if (e.target !== nodeId) downNodes.add(e.target);
      if (!downVisited.has(e.target)) {
        downVisited.add(e.target);
        downQueue.push(e.target);
      }
    }
  }

  const relatedNodeIds = new Set([nodeId, ...upNodes, ...downNodes]);
  const relatedEdgeIds = new Set([...upEdges, ...downEdges]);

  return {
    nodeId,
    upstreamNodeIds: upNodes,
    downstreamNodeIds: downNodes,
    upstreamEdgeIds: upEdges,
    downstreamEdgeIds: downEdges,
    relatedNodeIds,
    relatedEdgeIds,
  };
}

/**
 * Identify the longest / critical path using node `duration`, node `weight`, or hop count.
 * Cycle-safe: breaks back-edges deterministically and reports `hasCycles`.
 */
export function computeCriticalPath(nodes, edges) {
  const list = Array.isArray(nodes) ? nodes : [];
  if (!list.length) {
    return {
      nodeIds: [],
      edgeIds: [],
      nodeSet: new Set(),
      edgeSet: new Set(),
      totalWeight: 0,
      metric: "hops",
      hasCycles: false,
    };
  }

  const hasDuration = list.some(n => Number.isFinite(n.duration));
  const hasWeight = !hasDuration && list.some(n => Number.isFinite(n.weight));
  const metric = hasDuration ? "duration" : hasWeight ? "weight" : "hops";

  const nodeCost = n => {
    if (metric === "duration") return Number.isFinite(n.duration) ? n.duration : Number.isFinite(n.weight) ? n.weight : 0;
    if (metric === "weight") return Number.isFinite(n.weight) ? n.weight : 0;
    return 1;
  };
  const edgeCost = e => (metric === "hops" ? 0 : Number.isFinite(e.weight) ? e.weight : 0);

  const byId = new Map(list.map(n => [n.id, n]));
  const { dagEdges, hasCycles } = breakCycles(list, edges ?? []);

  const inDeg = new Map(list.map(n => [n.id, 0]));
  const outEdges = new Map(list.map(n => [n.id, []]));
  const inEdges = new Map(list.map(n => [n.id, []]));

  for (const e of dagEdges) {
    outEdges.get(e.source).push(e);
    inEdges.get(e.target).push(e);
    inDeg.set(e.target, (inDeg.get(e.target) ?? 0) + 1);
  }

  const queue = list.filter(n => inDeg.get(n.id) === 0).map(n => n.id);
  const topo = [];
  for (let i = 0; i < queue.length; i++) {
    const u = queue[i];
    topo.push(u);
    for (const e of outEdges.get(u)) {
      const next = inDeg.get(e.target) - 1;
      inDeg.set(e.target, next);
      if (next === 0) queue.push(e.target);
    }
  }
  for (const n of list) {
    if (!topo.includes(n.id)) topo.push(n.id);
  }

  const dist = new Map();
  const hops = new Map();
  const prevNode = new Map();
  const prevEdge = new Map();

  for (const id of topo) {
    const base = nodeCost(byId.get(id));
    let bestPredDist = 0;
    let bestPredHops = 0;
    let bestPred = null;
    let bestEdge = null;

    for (const e of inEdges.get(id)) {
      const candDist = (dist.get(e.source) ?? 0) + edgeCost(e);
      const candHops = hops.get(e.source) ?? 0;
      if (
        bestPred === null ||
        candDist > bestPredDist ||
        (candDist === bestPredDist && candHops > bestPredHops)
      ) {
        bestPredDist = candDist;
        bestPredHops = candHops;
        bestPred = e.source;
        bestEdge = e.id;
      }
    }

    dist.set(id, base + bestPredDist);
    hops.set(id, 1 + bestPredHops);
    if (bestPred !== null) {
      prevNode.set(id, bestPred);
      prevEdge.set(id, bestEdge);
    }
  }

  let endId = topo[0];
  for (const id of topo) {
    const d = dist.get(id) ?? 0;
    const bestD = dist.get(endId) ?? 0;
    if (d > bestD || (d === bestD && (hops.get(id) ?? 0) > (hops.get(endId) ?? 0))) {
      endId = id;
    }
  }

  const nodeIds = [];
  const edgeIds = [];
  let cursor = endId;
  const guard = new Set();
  while (cursor && !guard.has(cursor)) {
    guard.add(cursor);
    nodeIds.push(cursor);
    const pe = prevEdge.get(cursor);
    if (pe) edgeIds.push(pe);
    cursor = prevNode.get(cursor) ?? null;
  }
  nodeIds.reverse();
  edgeIds.reverse();

  return {
    nodeIds,
    edgeIds,
    nodeSet: new Set(nodeIds),
    edgeSet: new Set(edgeIds),
    totalWeight: dist.get(endId) ?? 0,
    metric,
    hasCycles,
  };
}

// ---- Sample Graph ----

export function sampleFlow() {
  return {
    schema_version: FLOW_SCHEMA_VERSION,
    title: "Request Pipeline",
    direction: "LR",
    groups: [
      { id: "grp-core", label: "Core Pipeline", parentId: null, collapsed: false },
      { id: "grp-enrich", label: "Enrichment Stage", parentId: "grp-core", collapsed: false },
    ],
    nodes: [
      {
        id: "ingress",
        label: "Edge Gateway",
        type: "source",
        description: "Incoming traffic entrypoint. Visualization only — never executes commands.",
        status: "done",
        duration: 12,
        x: 40,
        y: 120,
        width: 180,
        height: 86,
        parentId: null,
      },
      {
        id: "auth",
        label: "Token Verify",
        type: "action",
        description: "Validates JWT and tenant claims.",
        status: "done",
        duration: 18,
        x: 316,
        y: 120,
        width: 180,
        height: 86,
        parentId: "grp-core",
      },
      {
        id: "router",
        label: "Route Decision",
        type: "decision",
        description: "Routes cached vs. enriched requests.",
        status: "running",
        duration: 8,
        x: 592,
        y: 120,
        width: 180,
        height: 86,
        parentId: "grp-core",
      },
      {
        id: "indexer",
        label: "Search Indexer",
        type: "action",
        description: "Queries vector and lexical shards.",
        status: "blocked",
        duration: 95,
        x: 868,
        y: 40,
        width: 196,
        height: 86,
        parentId: "grp-enrich",
      },
      {
        id: "cache",
        label: "Edge Cache",
        type: "action",
        description: "Fast-path read-through cache.",
        status: "done",
        duration: 6,
        x: 868,
        y: 200,
        width: 180,
        height: 86,
        parentId: "grp-core",
      },
      {
        id: "respond",
        label: "Response Output",
        type: "output",
        description: "Streams final serialized response.",
        status: "idle",
        duration: 10,
        x: 1160,
        y: 120,
        width: 180,
        height: 86,
        parentId: null,
      },
    ],
    edges: [
      { id: "e-ingress-auth", source: "ingress", target: "auth", label: "HTTPS" },
      { id: "e-auth-router", source: "auth", target: "router", label: "Claims" },
      { id: "e-router-indexer", source: "router", target: "indexer", label: "Miss (95ms)" },
      { id: "e-router-cache", source: "router", target: "cache", label: "Hit (6ms)" },
      { id: "e-indexer-respond", source: "indexer", target: "respond", label: "Ranked" },
      { id: "e-cache-respond", source: "cache", target: "respond", label: "Cached" },
    ],
  };
}

// ---- Pure-JS FlowController ----

export class FlowController {
  constructor(options = {}) {
    this.id = options.id ?? "flow";
    this.title = options.title ?? "Flow graph";
    this.readOnly = Boolean(options.readOnly ?? options.mode === "readonly");
    this.direction =
      options.direction ?? (options.layout === "hierarchical" ? "TB" : "LR");
    this.layoutMode =
      options.layout && LAYOUT_MODES.includes(options.layout) ? options.layout : "manual";
    this.snap = options.snap !== false;
    this.viewport = {
      x: Number.isFinite(options.viewport?.x) ? options.viewport.x : 30,
      y: Number.isFinite(options.viewport?.y) ? options.viewport.y : 30,
      zoom: clamp(Number.isFinite(options.viewport?.zoom) ? options.viewport.zoom : 1, 0.25, 2),
    };
    this.size = {
      width: Number.isFinite(options.width) ? options.width : 600,
      height: Number.isFinite(options.height) ? options.height : 400,
    };

    this.selectedNodeIds = new Set();
    this.selectedEdgeId = null;
    this.history = [];
    this.redoStack = [];
    this.maxHistory = Number.isFinite(options.maxHistory) ? options.maxHistory : 30;
    this.sequence = 1;

    this.searchQuery = "";
    this.searchMatchIds = [];
    this.searchCursor = -1;

    const initialHighlightPath = Array.isArray(options.highlightPath ?? options.highlight_path)
      ? [...(options.highlightPath ?? options.highlight_path)]
      : [];
    this.customHighlightPath = initialHighlightPath;
    this.highlightMode =
      options.highlightMode && HIGHLIGHT_MODES.includes(options.highlightMode)
        ? options.highlightMode
        : initialHighlightPath.length
          ? "custom"
          : "none";

    this.notice = this.readOnly
      ? "Read-only graph. Pan, zoom, search, or select nodes to inspect."
      : "Drag nodes, resize corners, or connect output handles to input handles.";

    this.graph = { nodes: [], edges: [], groups: [] };

    const rawGraph = options.graph ?? {
      nodes: options.nodes ?? [],
      edges: options.edges ?? [],
      groups: options.groups ?? [],
      layout: options.layout,
      direction: this.direction,
      mode: this.readOnly ? "readonly" : "interactive",
      highlight_path: initialHighlightPath,
    };

    const res = validateGraphJson(rawGraph);
    if (res.ok && res.graph) {
      this.graph = {
        nodes: res.graph.nodes,
        edges: res.graph.edges,
        groups: res.graph.groups,
      };
      this.direction = res.graph.direction;
      this.layoutMode = res.graph.layout;
      if (res.needsLayout && this.graph.nodes.length) {
        this._applyLayoutInternal({
          direction: this.direction,
          nodeSpacing: options.nodeSpacing,
          rankSpacing: options.rankSpacing,
        });
      }
    } else {
      this.notice = res.errors[0]?.message ?? "Invalid initial graph.";
    }
    this.initialGraph = clone(this.graph);
  }

  // ---- Accessors ----

  get nodes() {
    return this.graph.nodes;
  }

  get edges() {
    return this.graph.edges;
  }

  get groups() {
    return this.graph.groups;
  }

  get selected() {
    if (this.selectedEdgeId) return { kind: "edge", id: this.selectedEdgeId };
    const first = [...this.selectedNodeIds][0];
    if (first) return { kind: "node", id: first };
    return null;
  }

  getNode(id) {
    return this.graph.nodes.find(n => n.id === id) ?? null;
  }

  getEdge(id) {
    return this.graph.edges.find(e => e.id === id) ?? null;
  }

  getGroup(id) {
    return this.graph.groups.find(g => g.id === id) ?? null;
  }

  selectedNodes() {
    const visible = this.getVisibleGraph();
    const byId = new Map(visible.nodes.map(n => [n.id, n]));
    return [...this.selectedNodeIds]
      .map(id => this.getNode(id) ?? byId.get(id))
      .filter(Boolean);
  }

  selectedItem() {
    if (this.selectedEdgeId) return this.getEdge(this.selectedEdgeId);
    const first = [...this.selectedNodeIds][0];
    if (!first) return null;
    return this.getNode(first) ?? this.getVisibleGraph().nodes.find(n => n.id === first) ?? null;
  }

  // ---- Read-only mode ----

  setReadOnly(flag) {
    this.readOnly = Boolean(flag);
    this.notice = this.readOnly
      ? "Read-only mode enabled. Editing actions are locked."
      : "Interactive mode enabled.";
    return this.readOnly;
  }

  _guardWritable(actionName = "edit") {
    if (!this.readOnly) return true;
    this.notice = `Cannot ${actionName}: graph is in read-only mode.`;
    return false;
  }

  // ---- Undo / Redo ----

  checkpoint(snapshotGraph = this.graph) {
    this.history.push(clone(snapshotGraph));
    if (this.history.length > this.maxHistory) this.history.shift();
    this.redoStack = [];
  }

  undo() {
    if (!this._guardWritable("undo")) return false;
    const previous = this.history.pop();
    if (!previous) return false;
    this.redoStack.push(clone(this.graph));
    this.graph = previous;
    this._pruneSelection();
    this.notice = "Last graph edit undone.";
    return true;
  }

  redo() {
    if (!this._guardWritable("redo")) return false;
    const next = this.redoStack.pop();
    if (!next) return false;
    this.history.push(clone(this.graph));
    this.graph = next;
    this._pruneSelection();
    this.notice = "Graph edit redone.";
    return true;
  }

  _pruneSelection() {
    const validIds = new Set([
      ...this.graph.nodes.map(n => n.id),
      ...this.graph.groups.map(g => g.id),
    ]);
    for (const id of [...this.selectedNodeIds]) {
      if (!validIds.has(id)) this.selectedNodeIds.delete(id);
    }
    if (this.selectedEdgeId && !this.graph.edges.some(e => e.id === this.selectedEdgeId)) {
      this.selectedEdgeId = null;
    }
  }

  // ---- 1. Auto-Layout ----

  _applyLayoutInternal(options = {}) {
    const direction = options.direction === "TB" ? "TB" : options.direction === "LR" ? "LR" : this.direction;
    const res = computeAutoLayout(this.graph.nodes, this.graph.edges, {
      direction,
      nodeSpacing: options.nodeSpacing,
      rankSpacing: options.rankSpacing,
      padding: options.padding,
    });
    this.direction = res.direction;
    this.graph.nodes = res.nodes;
    return res;
  }

  autoLayout(options = {}) {
    if (this.readOnly && !options.force) {
      this._guardWritable("auto-layout");
      return { ok: false, error: "Graph is read-only.", nodes: this.graph.nodes, layers: [], hasCycles: false };
    }
    if (!this.readOnly) this.checkpoint();
    const res = this._applyLayoutInternal(options);
    this.layoutMode = res.direction === "TB" ? "hierarchical" : "layered";
    this.notice = `Auto-layout applied (${res.direction}${res.hasCycles ? ", cycles handled" : ""}).`;
    return { ok: true, ...res };
  }

  // ---- 2. Collapsible Groups & Nested Subgraphs ----

  toggleGroup(groupId) {
    const group = this.getGroup(groupId);
    if (!group) return false;
    group.collapsed = !group.collapsed;
    this.notice = group.collapsed
      ? `Collapsed group "${group.label}".`
      : `Expanded group "${group.label}".`;
    return true;
  }

  expandGroup(groupId) {
    const group = this.getGroup(groupId);
    if (!group) return false;
    if (!group.collapsed) return true;
    group.collapsed = false;
    this.notice = `Expanded group "${group.label}".`;
    return true;
  }

  collapseGroup(groupId) {
    const group = this.getGroup(groupId);
    if (!group) return false;
    if (group.collapsed) return true;
    group.collapsed = true;
    this.notice = `Collapsed group "${group.label}".`;
    return true;
  }

  expandAncestors(nodeId) {
    const node = this.getNode(nodeId);
    if (!node || !node.parentId) return [];
    const groupById = new Map(this.graph.groups.map(g => [g.id, g]));
    const expanded = [];
    for (const anc of groupAncestorChain(node.parentId, groupById)) {
      if (anc.collapsed) {
        anc.collapsed = false;
        expanded.push(anc.id);
      }
    }
    return expanded;
  }

  getGroupDescendants(groupId) {
    const groupById = new Map(this.graph.groups.map(g => [g.id, g]));
    const groupIds = new Set();
    const nodeIds = new Set();
    if (!groupById.has(groupId)) return { nodeIds, groupIds };

    for (const g of this.graph.groups) {
      if (g.id === groupId) continue;
      const chain = groupAncestorChain(g.id, groupById);
      if (chain.some(anc => anc.id === groupId)) groupIds.add(g.id);
    }
    for (const n of this.graph.nodes) {
      if (!n.parentId) continue;
      const chain = groupAncestorChain(n.parentId, groupById);
      if (chain.some(anc => anc.id === groupId)) nodeIds.add(n.id);
    }
    return { nodeIds, groupIds };
  }

  getVisibleGraph() {
    return computeVisibleGraph(this.graph.nodes, this.graph.edges, this.graph.groups);
  }

  // ---- 4. Multi-Node Selection & Node Resizing ----

  selectNode(id, { additive = false, toggle = false } = {}) {
    const exists =
      this.graph.nodes.some(n => n.id === id) ||
      this.graph.groups.some(g => g.id === id);
    if (!exists) return [...this.selectedNodeIds];

    this.selectedEdgeId = null;
    if (!additive) {
      this.selectedNodeIds.clear();
      this.selectedNodeIds.add(id);
    } else if (toggle && this.selectedNodeIds.has(id)) {
      this.selectedNodeIds.delete(id);
    } else {
      this.selectedNodeIds.add(id);
    }
    return [...this.selectedNodeIds];
  }

  selectNodes(ids) {
    const validIds = new Set([
      ...this.graph.nodes.map(n => n.id),
      ...this.graph.groups.map(g => g.id),
    ]);
    this.selectedEdgeId = null;
    this.selectedNodeIds = new Set(
      (Array.isArray(ids) || ids instanceof Set ? [...ids] : []).filter(id => validIds.has(id)),
    );
    return [...this.selectedNodeIds];
  }

  selectEdge(id) {
    if (!id || !this.graph.edges.some(e => e.id === id)) {
      this.selectedEdgeId = null;
      return null;
    }
    this.selectedNodeIds.clear();
    this.selectedEdgeId = id;
    return id;
  }

  selectInRect(rect, { additive = false } = {}) {
    if (!rect || typeof rect !== "object") return [...this.selectedNodeIds];
    let left;
    let top;
    let right;
    let bottom;

    if (Number.isFinite(rect.x1) && Number.isFinite(rect.y1) && Number.isFinite(rect.x2) && Number.isFinite(rect.y2)) {
      left = Math.min(rect.x1, rect.x2);
      right = Math.max(rect.x1, rect.x2);
      top = Math.min(rect.y1, rect.y2);
      bottom = Math.max(rect.y1, rect.y2);
    } else if (
      Number.isFinite(rect.x) &&
      Number.isFinite(rect.y) &&
      Number.isFinite(rect.width) &&
      Number.isFinite(rect.height)
    ) {
      left = rect.width < 0 ? rect.x + rect.width : rect.x;
      top = rect.height < 0 ? rect.y + rect.height : rect.y;
      right = left + Math.abs(rect.width);
      bottom = top + Math.abs(rect.height);
    } else {
      return [...this.selectedNodeIds];
    }

    const visible = this.getVisibleGraph();
    const matched = [];
    for (const n of visible.nodes) {
      const r = nodeRect(n);
      if (r.x <= right && r.x + r.width >= left && r.y <= bottom && r.y + r.height >= top) {
        matched.push(n.id);
      }
    }

    this.selectedEdgeId = null;
    if (!additive) this.selectedNodeIds.clear();
    for (const id of matched) this.selectedNodeIds.add(id);
    return [...this.selectedNodeIds];
  }

  clearSelection() {
    this.selectedNodeIds.clear();
    this.selectedEdgeId = null;
  }

  resizeNode(id, dimensions = {}, options = {}) {
    if (!this._guardWritable("resize node")) return null;
    const node = this.getNode(id);
    if (!node) return null;

    const nextWidth =
      dimensions.width !== undefined && Number.isFinite(dimensions.width)
        ? clamp(Math.round(dimensions.width), NODE.minWidth, NODE.maxWidth)
        : nodeWidth(node);
    const nextHeight =
      dimensions.height !== undefined && Number.isFinite(dimensions.height)
        ? clamp(Math.round(dimensions.height), NODE.minHeight, NODE.maxHeight)
        : nodeHeight(node);

    if (nextWidth === nodeWidth(node) && nextHeight === nodeHeight(node)) {
      return { width: nextWidth, height: nextHeight };
    }
    if (!options.skipCheckpoint) this.checkpoint();
    node.width = nextWidth;
    node.height = nextHeight;
    this.notice = `Resized "${node.label}" to ${nextWidth}×${nextHeight}.`;
    return { width: nextWidth, height: nextHeight };
  }

  // ---- Graph Mutations (Read-Only Guarded) ----

  addNode(spec = {}) {
    if (!this._guardWritable("add node")) return null;
    if (this.graph.nodes.length >= FLOW_LIMITS.maxNodes) {
      this.notice = `Maximum node limit (${FLOW_LIMITS.maxNodes}) reached.`;
      return null;
    }
    this.checkpoint();
    const type = NODE_TYPES.includes(spec.type) ? spec.type : "action";
    let id = typeof spec.id === "string" && spec.id.trim() ? spec.id.trim() : null;
    const existingIds = new Set([
      ...this.graph.nodes.map(n => n.id),
      ...this.graph.groups.map(g => g.id),
    ]);
    if (!id || existingIds.has(id)) {
      do {
        id = `node-${this.sequence++}`;
      } while (existingIds.has(id));
    }
    const center = worldPoint(
      { x: this.size.width / 2, y: this.size.height / 2 },
      this.viewport,
    );
    const width = Number.isFinite(spec.width)
      ? clamp(spec.width, NODE.minWidth, NODE.maxWidth)
      : NODE.width;
    const height = Number.isFinite(spec.height)
      ? clamp(spec.height, NODE.minHeight, NODE.maxHeight)
      : NODE.height;
    const round = v => clamp(this.snap ? Math.round(v / 20) * 20 : v, -FLOW_LIMITS.maxCoord, FLOW_LIMITS.maxCoord);
    const x = Number.isFinite(spec.x) ? round(spec.x) : round(center.x - width / 2);
    const y = Number.isFinite(spec.y) ? round(spec.y) : round(center.y - height / 2);
    const parentId = normalizeParentId(spec);
    const validParent = parentId && this.getGroup(parentId) ? parentId : null;

    const node = {
      id,
      label: String(spec.label ?? `New ${type}`).slice(0, FLOW_LIMITS.maxLabelLength),
      type,
      status: NODE_STATUSES.includes(spec.status) ? spec.status : "idle",
      description: String(spec.description ?? "").slice(0, FLOW_LIMITS.maxDescriptionLength),
      x,
      y,
      width,
      height,
      parentId: validParent,
      ...(Number.isFinite(spec.duration) && spec.duration >= 0 ? { duration: spec.duration } : {}),
      ...(Number.isFinite(spec.weight) && spec.weight >= 0 ? { weight: spec.weight } : {}),
      ...(spec.data && typeof spec.data === "object" ? { data: clone(spec.data) } : {}),
    };
    this.graph.nodes.push(node);
    this.selectNode(id);
    this.notice = `Added "${node.label}".`;
    return node;
  }

  moveNode(id, point, options = {}) {
    if (!this._guardWritable("move node")) return false;
    if (!this.getNode(id)) return false;
    if (!options.skipCheckpoint) this.checkpoint();
    const useSnap = options.snap !== undefined ? options.snap : this.snap;
    this.graph.nodes = moveNode(this.graph.nodes, id, point, useSnap);
    return true;
  }

  moveSelectedNodes(dx, dy, options = {}) {
    if (!this._guardWritable("move nodes")) return false;
    const movableIds = [...this.selectedNodeIds].filter(id => this.getNode(id));
    if (!movableIds.length) return false;
    if (!options.skipCheckpoint) this.checkpoint();
    const useSnap = options.snap !== undefined ? options.snap : this.snap;
    this.graph.nodes = moveNodes(this.graph.nodes, movableIds, { x: dx, y: dy }, useSnap);
    return true;
  }

  updateNode(id, patch = {}) {
    if (!this._guardWritable("update node")) return null;
    const node = this.getNode(id);
    if (!node) return null;
    this.checkpoint();
    if (patch.label !== undefined) {
      const next = String(patch.label).trim().slice(0, FLOW_LIMITS.maxLabelLength);
      if (next) node.label = next;
    }
    if (patch.description !== undefined) {
      node.description = String(patch.description).slice(0, FLOW_LIMITS.maxDescriptionLength);
    }
    if (patch.status !== undefined && NODE_STATUSES.includes(patch.status)) {
      node.status = patch.status;
    }
    if (patch.type !== undefined && NODE_TYPES.includes(patch.type)) {
      node.type = patch.type;
    }
    if (patch.width !== undefined && Number.isFinite(patch.width)) {
      node.width = clamp(Math.round(patch.width), NODE.minWidth, NODE.maxWidth);
    }
    if (patch.height !== undefined && Number.isFinite(patch.height)) {
      node.height = clamp(Math.round(patch.height), NODE.minHeight, NODE.maxHeight);
    }
    if (patch.duration !== undefined && Number.isFinite(patch.duration) && patch.duration >= 0) {
      node.duration = patch.duration;
    }
    if (patch.weight !== undefined && Number.isFinite(patch.weight) && patch.weight >= 0) {
      node.weight = patch.weight;
    }
    this.notice = `Updated "${node.label}".`;
    return node;
  }

  removeNode(id) {
    if (!this._guardWritable("delete node")) return false;
    if (!this.getNode(id)) return false;
    this.checkpoint();
    this.graph = removeSelection(this.graph, { kind: "node", id });
    this._pruneSelection();
    this.notice = "Node deleted.";
    return true;
  }

  addEdge(source, target, options = {}) {
    if (!this._guardWritable("add connection")) return { ok: false, error: "Graph is read-only.", edge: null };
    if (this.graph.edges.length >= FLOW_LIMITS.maxEdges) {
      const err = `Maximum edge limit (${FLOW_LIMITS.maxEdges}) reached.`;
      this.notice = err;
      return { ok: false, error: err, edge: null };
    }
    const err = connectionError(this.graph.nodes, this.graph.edges, source, target);
    if (err) {
      this.notice = err;
      return { ok: false, error: err, edge: null };
    }
    this.checkpoint();
    let id = typeof options.id === "string" && options.id.trim() ? options.id.trim() : null;
    const existingIds = new Set(this.graph.edges.map(e => e.id));
    if (!id || existingIds.has(id)) {
      do {
        id = `edge-${this.sequence++}`;
      } while (existingIds.has(id));
    }
    const edge = {
      id,
      source,
      target,
      label: String(options.label ?? "").slice(0, FLOW_LIMITS.maxLabelLength),
      ...(Number.isFinite(options.weight) && options.weight >= 0 ? { weight: options.weight } : {}),
    };
    this.graph.edges.push(edge);
    this.selectEdge(id);
    this.notice = "Connection added.";
    return { ok: true, error: null, edge };
  }

  updateEdge(id, patch = {}) {
    if (!this._guardWritable("update connection")) return null;
    const edge = this.getEdge(id);
    if (!edge) return null;
    this.checkpoint();
    if (patch.label !== undefined) {
      edge.label = String(patch.label).trim().slice(0, FLOW_LIMITS.maxLabelLength);
    }
    if (patch.weight !== undefined && Number.isFinite(patch.weight) && patch.weight >= 0) {
      edge.weight = patch.weight;
    }
    this.notice = "Connection updated.";
    return edge;
  }

  removeEdge(id) {
    if (!this._guardWritable("delete connection")) return false;
    if (!this.getEdge(id)) return false;
    this.checkpoint();
    this.graph = removeSelection(this.graph, { kind: "edge", id });
    this._pruneSelection();
    this.notice = "Connection deleted.";
    return true;
  }

  deleteSelection() {
    if (!this._guardWritable("delete selection")) return false;
    const nodeIds = [...this.selectedNodeIds].filter(id => this.getNode(id));
    if (!nodeIds.length && !this.selectedEdgeId) return false;
    this.checkpoint();
    this.graph = removeSelection(this.graph, {
      nodeIds,
      edgeId: this.selectedEdgeId,
    });
    this.clearSelection();
    this.notice = "Selection deleted. Undo restores it.";
    return true;
  }

  // ---- Viewport (Allowed in Read-Only Mode) ----

  setSize(size) {
    if (Number.isFinite(size?.width) && size.width > 0 && Number.isFinite(size?.height) && size.height > 0) {
      this.size = { width: size.width, height: size.height };
    }
    return this.size;
  }

  fit(padding = 36) {
    const visible = this.getVisibleGraph();
    this.viewport = fitGraph(visible.nodes, this.size, padding);
    return { ...this.viewport };
  }

  panBy(dx, dy) {
    this.viewport = {
      ...this.viewport,
      x: this.viewport.x + (Number.isFinite(dx) ? dx : 0),
      y: this.viewport.y + (Number.isFinite(dy) ? dy : 0),
    };
    return { ...this.viewport };
  }

  zoom(factor, anchor = { x: this.size.width / 2, y: this.size.height / 2 }) {
    this.viewport = zoomAt(this.viewport, this.viewport.zoom * factor, anchor);
    return { ...this.viewport };
  }

  // ---- 5. Search & Focus-on-Node ----

  searchNodes(query) {
    this.searchQuery = String(query ?? "");
    const matches = searchGraphNodes(this.graph.nodes, this.searchQuery, this.graph.groups);
    this.searchMatchIds = matches.map(n => n.id);
    this.searchCursor = matches.length ? 0 : -1;
    return matches;
  }

  focusNode(id, viewport = null) {
    // Expand collapsed ancestor groups so target node is visible
    const node = this.getNode(id);
    if (!node) {
      // Allow focusing a collapsed group proxy node directly
      const visible = this.getVisibleGraph();
      const proxy = visible.nodes.find(n => n.id === id);
      if (!proxy) return null;
      return this._focusRect(nodeRect(proxy), viewport);
    }
    this.expandAncestors(id);
    const nextViewport = this._focusRect(nodeRect(node), viewport);
    this.selectNode(id);
    this.notice = `Focused "${node.label}".`;
    return nextViewport;
  }

  _focusRect(rect, viewport) {
    const width = Number.isFinite(viewport?.width) && viewport.width > 0 ? viewport.width : this.size.width;
    const height = Number.isFinite(viewport?.height) && viewport.height > 0 ? viewport.height : this.size.height;
    const currentZoom = Number.isFinite(viewport?.zoom) ? viewport.zoom : this.viewport.zoom;
    const targetZoom = Number.isFinite(viewport?.targetZoom)
      ? clamp(viewport.targetZoom, 0.25, 2)
      : clamp(Math.max(currentZoom, 0.9), 0.5, 1.5);

    const centerX = rect.x + rect.width / 2;
    const centerY = rect.y + rect.height / 2;
    this.viewport = {
      x: width / 2 - centerX * targetZoom,
      y: height / 2 - centerY * targetZoom,
      zoom: targetZoom,
    };
    return { ...this.viewport };
  }

  nextSearchMatch(viewport = null) {
    if (!this.searchMatchIds.length) return null;
    this.searchCursor = (this.searchCursor + 1) % this.searchMatchIds.length;
    const targetId = this.searchMatchIds[this.searchCursor];
    this.focusNode(targetId, viewport);
    return targetId;
  }

  prevSearchMatch(viewport = null) {
    if (!this.searchMatchIds.length) return null;
    this.searchCursor =
      (this.searchCursor - 1 + this.searchMatchIds.length) % this.searchMatchIds.length;
    const targetId = this.searchMatchIds[this.searchCursor];
    this.focusNode(targetId, viewport);
    return targetId;
  }

  // ---- 6. Portable JSON Graph Import / Export ----

  exportGraph() {
    const payload = {
      schema_version: FLOW_SCHEMA_VERSION,
      type: "flow",
      id: this.id,
      title: this.title,
      mode: this.readOnly ? "readonly" : "interactive",
      layout: this.layoutMode,
      direction: this.direction,
      nodes: this.graph.nodes.map(n => {
        const out = {
          id: n.id,
          label: n.label,
          type: n.type,
          status: n.status,
          description: n.description,
          x: n.x,
          y: n.y,
          width: nodeWidth(n),
          height: nodeHeight(n),
        };
        if (n.parentId) {
          out.parentId = n.parentId;
          out.group_id = n.parentId;
        }
        if (Number.isFinite(n.duration)) out.duration = n.duration;
        if (Number.isFinite(n.weight)) out.weight = n.weight;
        if (n.data !== undefined) out.data = clone(n.data);
        return out;
      }),
      edges: this.graph.edges.map(e => {
        const out = {
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.label ?? "",
        };
        if (Number.isFinite(e.weight)) out.weight = e.weight;
        return out;
      }),
      groups: this.graph.groups.map(g => ({
        id: g.id,
        label: g.label,
        parentId: g.parentId ?? null,
        collapsed: Boolean(g.collapsed),
        ...(g.description ? { description: g.description } : {}),
        ...(g.color ? { color: g.color } : {}),
      })),
    };
    if (this.customHighlightPath.length) {
      payload.highlight_path = [...this.customHighlightPath];
    }
    return payload;
  }

  exportGraphJson(options = {}) {
    const indent = options.pretty === false ? 0 : 2;
    return JSON.stringify(this.exportGraph(), null, indent);
  }

  importGraphJson(jsonOrObj, options = {}) {
    const res = validateGraphJson(jsonOrObj, options);
    if (!res.ok || !res.graph) {
      this.notice = res.errors[0]?.message ?? "Import failed: invalid graph JSON.";
      return { ok: false, errors: res.errors, graph: null };
    }
    if (!this.readOnly && options.checkpoint !== false) {
      this.checkpoint();
    }
    const g = res.graph;
    this.graph = {
      nodes: g.nodes,
      edges: g.edges,
      groups: g.groups,
    };
    if (g.title) this.title = g.title;
    if (g.mode) this.readOnly = g.mode === "readonly";
    this.direction = g.direction;
    this.layoutMode = g.layout;
    this.customHighlightPath = [...(g.highlight_path ?? [])];
    if (this.customHighlightPath.length && this.highlightMode === "none") {
      this.highlightMode = "custom";
    }
    this.clearSelection();
    this.searchQuery = "";
    this.searchMatchIds = [];
    this.searchCursor = -1;

    if (res.needsLayout && this.graph.nodes.length) {
      this._applyLayoutInternal({ direction: this.direction });
    }
    this.notice = `Imported ${this.graph.nodes.length} nodes and ${this.graph.edges.length} edges.`;
    return { ok: true, errors: [], graph: clone(this.graph) };
  }

  // ---- 7. Dependency & Critical-Path Highlighting ----

  getDependencies(nodeId) {
    return computeDependencies(this.graph.nodes, this.graph.edges, nodeId);
  }

  computeCriticalPath() {
    return computeCriticalPath(this.graph.nodes, this.graph.edges);
  }

  setHighlightMode(mode) {
    if (!HIGHLIGHT_MODES.includes(mode)) return this.highlightMode;
    this.highlightMode = mode;
    return this.highlightMode;
  }

  toggleCriticalPath() {
    this.highlightMode = this.highlightMode === "critical-path" ? "none" : "critical-path";
    this.notice =
      this.highlightMode === "critical-path"
        ? "Critical-path highlighting enabled."
        : "Highlight mode cleared.";
    return this.highlightMode;
  }

  toggleDependencyHighlight() {
    this.highlightMode = this.highlightMode === "dependencies" ? "none" : "dependencies";
    this.notice =
      this.highlightMode === "dependencies"
        ? "Dependency highlighting enabled. Select a node to inspect upstream and downstream paths."
        : "Highlight mode cleared.";
    return this.highlightMode;
  }

  getHighlightState() {
    const activeNodeIds = new Set();
    const activeEdgeIds = new Set();
    let upstreamNodeIds = new Set();
    let downstreamNodeIds = new Set();
    let criticalNodeIds = new Set();
    let criticalEdgeIds = new Set();
    let totalWeight = 0;
    let metric = "hops";

    if (this.highlightMode === "critical-path") {
      const cp = this.computeCriticalPath();
      criticalNodeIds = cp.nodeSet;
      criticalEdgeIds = cp.edgeSet;
      totalWeight = cp.totalWeight;
      metric = cp.metric;
      for (const id of cp.nodeIds) activeNodeIds.add(id);
      for (const id of cp.edgeIds) activeEdgeIds.add(id);
    } else if (this.highlightMode === "dependencies") {
      const targetId = [...this.selectedNodeIds][0] ?? null;
      if (targetId && this.getNode(targetId)) {
        const deps = this.getDependencies(targetId);
        upstreamNodeIds = deps.upstreamNodeIds;
        downstreamNodeIds = deps.downstreamNodeIds;
        for (const id of deps.relatedNodeIds) activeNodeIds.add(id);
        for (const id of deps.relatedEdgeIds) activeEdgeIds.add(id);
      }
    } else if (this.highlightMode === "custom" && this.customHighlightPath.length) {
      for (const id of this.customHighlightPath) activeNodeIds.add(id);
      for (let i = 0; i < this.customHighlightPath.length - 1; i++) {
        const u = this.customHighlightPath[i];
        const v = this.customHighlightPath[i + 1];
        const e = this.graph.edges.find(edge => edge.source === u && edge.target === v);
        if (e) activeEdgeIds.add(e.id);
      }
    }

    return {
      mode: this.highlightMode,
      active: activeNodeIds.size > 0 || activeEdgeIds.size > 0,
      activeNodeIds,
      activeEdgeIds,
      upstreamNodeIds,
      downstreamNodeIds,
      criticalNodeIds,
      criticalEdgeIds,
      totalWeight,
      metric,
    };
  }

  // ---- Deterministic Snapshot for scopeUI / Widget API ----

  snapshot() {
    const visible = this.getVisibleGraph();
    const highlight = this.getHighlightState();
    return {
      id: this.id,
      title: this.title,
      read_only: this.readOnly,
      direction: this.direction,
      layout: this.layoutMode,
      node_count: this.graph.nodes.length,
      edge_count: this.graph.edges.length,
      group_count: this.graph.groups.length,
      visible_node_count: visible.nodes.length,
      visible_edge_count: visible.edges.length,
      collapsed_group_ids: [...visible.collapsedGroupIds].sort(),
      selected_node_ids: [...this.selectedNodeIds].sort(),
      selected_edge_id: this.selectedEdgeId,
      search_query: this.searchQuery,
      search_match_ids: [...this.searchMatchIds],
      highlight_mode: highlight.mode,
      critical_path_weight: highlight.mode === "critical-path" ? highlight.totalWeight : null,
      viewport: { ...this.viewport },
      canvas: { ...this.size },
      snap_to_grid: this.snap,
      undo_count: this.history.length,
      redo_count: this.redoStack.length,
      notice: this.notice,
    };
  }
}
