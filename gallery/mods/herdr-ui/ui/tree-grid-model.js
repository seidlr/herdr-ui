/**
 * Pure-JS TreeGrid data model, sorting, recursive filtering, flattening,
 * compact-column resolution, and keyboard navigation.
 * Zero GPUI or Herdr host imports — runs directly in `node --test` and Herdr mods.
 */
import { plainState } from "./ui-state-model.js";

const MAX_TREE_DEPTH = 32;

/**
 * Formats a duration in seconds for duration-typed tree cells.
 */
export function formatTreeDuration(seconds) {
  if (!Number.isFinite(seconds)) return "—";
  const rounded = Math.max(0, Math.round(seconds));
  if (rounded >= 3600) {
    const h = Math.floor(rounded / 3600);
    const m = Math.floor((rounded % 3600) / 60);
    return `${h}h ${m}m`;
  }
  return rounded >= 60 ? `${Math.floor(rounded / 60)}m ${rounded % 60}s` : `${rounded}s`;
}

/**
 * Reads a column value from either `node.cells[key]` (schema format)
 * or directly from `node[key]` (flat object format).
 */
export function getCellValue(node, key) {
  if (!node || typeof node !== "object") return undefined;
  if (node.cells && typeof node.cells === "object" && Object.prototype.hasOwnProperty.call(node.cells, key)) {
    return node.cells[key];
  }
  return node[key];
}

/**
 * Returns a node's display label for accessibility and fallback copy.
 */
export function getNodeLabel(node, primaryKey = "name") {
  if (!node || typeof node !== "object") return "";
  const primary = getCellValue(node, primaryKey);
  if (primary != null && primary !== "") return String(primary);
  return String(node.label ?? node.name ?? node.title ?? node.id ?? "");
}

/**
 * Normalizes a column descriptor array into consistent objects.
 */
export function normalizeTreeColumns(columns = []) {
  return (Array.isArray(columns) ? columns : []).map((col, index) => {
    if (typeof col === "string") {
      return {
        key: col,
        label: col.charAt(0).toUpperCase() + col.slice(1),
        type: "text",
        width: index === 0 ? 180 : 100,
        sortable: true,
        compact: index <= 1,
      };
    }
    return {
      ...col,
      key: String(col?.key ?? `col_${index}`),
      label: String(col?.label ?? col?.key ?? `Column ${index + 1}`),
      type: col?.type ?? "text",
      width: Number.isFinite(col?.width) ? col.width : (index === 0 ? 180 : 100),
      sortable: col?.sortable !== false,
      compact: col?.compact ?? (index === 0 || col?.priority === "high" || col?.type === "status"),
    };
  });
}

/**
 * Collects IDs of all nodes that initially have `expanded === true` and have children.
 */
export function collectInitialExpanded(nodes = []) {
  const expanded = new Set();
  const seen = new Set();
  function walk(list, depth) {
    if (!Array.isArray(list) || depth > MAX_TREE_DEPTH) return;
    for (const node of list) {
      if (!node || node.id == null || seen.has(node.id)) continue;
      seen.add(node.id);
      const children = Array.isArray(node.children) ? node.children : [];
      if (children.length > 0 && node.expanded) {
        expanded.add(node.id);
      }
      if (children.length > 0) walk(children, depth + 1);
    }
  }
  walk(nodes, 0);
  return expanded;
}

/**
 * Collects IDs of every node in the tree that has at least one child.
 */
export function collectExpandableIds(nodes = []) {
  const ids = new Set();
  const seen = new Set();
  function walk(list, depth) {
    if (!Array.isArray(list) || depth > MAX_TREE_DEPTH) return;
    for (const node of list) {
      if (!node || node.id == null || seen.has(node.id)) continue;
      seen.add(node.id);
      const children = Array.isArray(node.children) ? node.children : [];
      if (children.length > 0) {
        ids.add(node.id);
        walk(children, depth + 1);
      }
    }
  }
  walk(nodes, 0);
  return ids;
}

/**
 * Builds a flat index Map<nodeId, metadata> for parent/child/depth lookups.
 */
export function buildNodeIndex(nodes = []) {
  const index = new Map();
  function walk(list, parentId, depth, path) {
    if (!Array.isArray(list) || depth > MAX_TREE_DEPTH) return;
    for (const node of list) {
      if (!node || node.id == null || index.has(node.id)) continue;
      const children = Array.isArray(node.children) ? node.children : [];
      const nextPath = [...path, node.id];
      index.set(node.id, {
        id: node.id,
        node,
        parentId,
        depth,
        path: nextPath,
        hasChildren: children.length > 0,
        childIds: children.map(c => c?.id).filter(id => id != null),
      });
      if (children.length > 0) walk(children, node.id, depth + 1, nextPath);
    }
  }
  walk(nodes, null, 0, []);
  return index;
}

/**
 * Counts total nodes across all depths.
 */
export function countTreeNodes(nodes = []) {
  return buildNodeIndex(nodes).size;
}

/**
 * Sibling-preserving recursive sort: sorts each sibling list independently
 * while keeping children attached to their parents. Never mutates input nodes.
 */
export function sortTree(nodes = [], columns = [], sort = null) {
  const list = Array.isArray(nodes) ? nodes : [];
  if (!sort?.key) {
    return list.map(node => ({
      ...node,
      children: Array.isArray(node?.children) ? sortTree(node.children, columns, null) : undefined,
    }));
  }

  const cols = normalizeTreeColumns(columns);
  const column = cols.find(c => c.key === sort.key);
  const dir = sort.direction === "desc" ? -1 : 1;
  const numeric = column?.type === "number" || column?.type === "duration";

  function sortSiblings(siblings, depth) {
    if (!Array.isArray(siblings) || depth > MAX_TREE_DEPTH) return [];
    const decorated = siblings.map((node, index) => ({
      node,
      index,
      val: getCellValue(node, sort.key),
    }));

    decorated.sort((a, b) => {
      const left = a.val;
      const right = b.val;
      if (left == null && right != null) return 1;
      if (right == null && left != null) return -1;
      let cmp = 0;
      if (left != null && right != null) {
        if (numeric) {
          const ln = Number(left);
          const rn = Number(right);
          if (!Number.isFinite(ln) && Number.isFinite(rn)) return 1;
          if (Number.isFinite(ln) && !Number.isFinite(rn)) return -1;
          if (Number.isFinite(ln) && Number.isFinite(rn)) cmp = ln - rn;
        } else {
          cmp = String(left).toLowerCase().localeCompare(String(right).toLowerCase());
        }
      }
      return (cmp * dir) || (a.index - b.index);
    });

    return decorated.map(({ node }) => {
      const children = Array.isArray(node?.children) && node.children.length > 0
        ? sortSiblings(node.children, depth + 1)
        : (Array.isArray(node?.children) ? [] : undefined);
      return children !== undefined ? { ...node, children } : { ...node };
    });
  }

  return sortSiblings(list, 0);
}

/**
 * Recursive filtering that retains every matching node AND its full ancestor chain.
 * Returns `{ nodes, matchedIds, ancestorIds, active }`.
 */
export function filterTree(nodes = [], columns = [], query = "", status = "all", statusKey = "status") {
  const list = Array.isArray(nodes) ? nodes : [];
  const cols = normalizeTreeColumns(columns);
  const terms = String(query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hasStatus = status != null && status !== "" && status !== "all";
  const active = terms.length > 0 || hasStatus;

  const matchedIds = new Set();
  const ancestorIds = new Set();

  if (!active) {
    return { nodes: list, matchedIds, ancestorIds, active: false };
  }

  function nodeMatches(node) {
    if (!node || typeof node !== "object") return false;
    if (hasStatus) {
      const st = getCellValue(node, statusKey);
      if (String(st ?? "").toLowerCase() !== String(status).toLowerCase()) return false;
    }
    if (!terms.length) return true;
    const parts = [
      node.id,
      node.label,
      node.badge,
      typeof node.details === "string" ? node.details : "",
      ...cols.map(col => getCellValue(node, col.key)),
    ];
    const haystack = parts.filter(v => v != null).join(" ").toLowerCase();
    return terms.every(term => haystack.includes(term));
  }

  function walk(siblings, depth) {
    if (!Array.isArray(siblings) || depth > MAX_TREE_DEPTH) return [];
    const kept = [];
    for (const node of siblings) {
      if (!node || node.id == null) continue;
      const selfMatch = nodeMatches(node);
      const filteredChildren = Array.isArray(node.children) && node.children.length > 0
        ? walk(node.children, depth + 1)
        : [];
      const descendantMatch = filteredChildren.length > 0;

      if (selfMatch) matchedIds.add(node.id);
      if (descendantMatch) ancestorIds.add(node.id);

      if (selfMatch || descendantMatch) {
        kept.push({
          ...node,
          children: filteredChildren.length > 0
            ? filteredChildren
            : (Array.isArray(node.children) ? [] : undefined),
        });
      }
    }
    return kept;
  }

  return {
    nodes: walk(list, 0),
    matchedIds,
    ancestorIds,
    active: true,
  };
}

/**
 * Flattens visible tree nodes into ordered display rows with indentation guide flags.
 */
export function flattenTree(nodes = [], expandedIds = new Set(), options = {}) {
  const expanded = expandedIds instanceof Set ? expandedIds : new Set(expandedIds ?? []);
  const forceExpand = options.forceExpandIds instanceof Set
    ? options.forceExpandIds
    : new Set(options.forceExpandIds ?? []);
  const matchedIds = options.matchedIds instanceof Set ? options.matchedIds : null;

  const rows = [];
  const seen = new Set();

  function walk(siblings, parentId, depth, ancestorLastFlags) {
    if (!Array.isArray(siblings) || depth > MAX_TREE_DEPTH) return;
    for (let i = 0; i < siblings.length; i++) {
      const node = siblings[i];
      if (!node || node.id == null || seen.has(node.id)) continue;
      seen.add(node.id);
      const children = Array.isArray(node.children) ? node.children : [];
      const hasChildren = children.length > 0;
      const isExpanded = hasChildren && (expanded.has(node.id) || forceExpand.has(node.id));
      const isLastSibling = i === siblings.length - 1;

      rows.push({
        id: node.id,
        node,
        depth,
        parentId,
        hasChildren,
        isExpanded,
        isLastSibling,
        ancestorLastFlags: ancestorLastFlags.slice(),
        childCount: children.length,
        index: rows.length,
        matchedSelf: matchedIds ? matchedIds.has(node.id) : false,
      });

      if (isExpanded) {
        walk(children, node.id, depth + 1, [...ancestorLastFlags, isLastSibling]);
      }
    }
  }

  walk(nodes, null, 0, []);
  return rows;
}

/**
 * Resolves visible vs. collapsed columns based on logical container width.
 * At <= 420px, collapses secondary columns so the hierarchy column remains legible.
 */
export function resolveTreeColumns(columns = [], containerWidth = 600, compactBreakpoint = 420) {
  const cols = normalizeTreeColumns(columns);
  const width = Number.isFinite(containerWidth) ? containerWidth : 600;
  const compact = width <= compactBreakpoint;

  if (!compact || cols.length <= 2) {
    return {
      compact,
      visibleColumns: cols,
      hiddenColumns: [],
    };
  }

  const visibleColumns = [cols[0]];
  const secondary = cols.slice(1);
  // Keep one highest-priority secondary column (prefer explicit compact/high priority or status).
  const preferred =
    secondary.find(c => c.priority === "high") ??
    secondary.find(c => c.type === "status" && c.compact !== false) ??
    secondary.find(c => c.compact === true) ??
    secondary[0];

  if (preferred) visibleColumns.push(preferred);
  const visibleKeys = new Set(visibleColumns.map(c => c.key));
  const hiddenColumns = cols.filter(c => !visibleKeys.has(c.key));

  return {
    compact: true,
    visibleColumns,
    hiddenColumns,
  };
}

/**
 * Maps both GPUI key strings ("down", "right") and DOM KeyboardEvent keys ("ArrowDown", "ArrowRight").
 */
export function normalizeTreeKey(key) {
  const raw = String(key ?? "");
  switch (raw) {
    case "ArrowDown":
    case "down":
      return "down";
    case "ArrowUp":
    case "up":
      return "up";
    case "ArrowRight":
    case "right":
      return "right";
    case "ArrowLeft":
    case "left":
      return "left";
    case "Enter":
    case "enter":
      return "enter";
    case " ":
    case "Space":
    case "space":
      return "space";
    case "Home":
    case "home":
      return "home";
    case "End":
    case "end":
      return "end";
    case "Escape":
    case "escape":
      return "escape";
    default:
      return raw.toLowerCase();
  }
}

/**
 * Pure keyboard navigation reducer for TreeGrid.
 * Handles ArrowDown, ArrowUp, ArrowRight (expand / enter first child),
 * ArrowLeft (collapse / jump to parent), Home, End, Enter, and Space.
 */
export function handleTreeKey(key, state) {
  const k = normalizeTreeKey(key);
  const flatRows = Array.isArray(state?.flatRows) ? state.flatRows : [];
  const expandedIds = new Set(state?.expandedIds ?? []);
  const selectedIds = new Set(state?.selectedIds ?? []);
  const multiSelect = Boolean(state?.multiSelect);
  const selectable = state?.selectable !== false;

  if (flatRows.length === 0) {
    return {
      handled: false,
      action: null,
      activeId: null,
      expandedIds,
      selectedIds,
      activatedId: null,
    };
  }

  let activeIndex = flatRows.findIndex(r => r.id === state?.activeId);
  let activeId = activeIndex >= 0 ? flatRows[activeIndex].id : null;
  let action = null;
  let activatedId = null;

  if (k === "down") {
    const nextIdx = activeIndex < 0 ? 0 : Math.min(flatRows.length - 1, activeIndex + 1);
    activeId = flatRows[nextIdx].id;
    action = "move_down";
  } else if (k === "up") {
    const prevIdx = activeIndex < 0 ? flatRows.length - 1 : Math.max(0, activeIndex - 1);
    activeId = flatRows[prevIdx].id;
    action = "move_up";
  } else if (k === "home") {
    activeId = flatRows[0].id;
    action = "move_home";
  } else if (k === "end") {
    activeId = flatRows[flatRows.length - 1].id;
    action = "move_end";
  } else if (k === "right") {
    if (activeIndex < 0) {
      activeId = flatRows[0].id;
      action = "focus_first";
    } else {
      const row = flatRows[activeIndex];
      if (row.hasChildren && !row.isExpanded) {
        expandedIds.add(row.id);
        action = "expand";
      } else if (row.hasChildren && row.isExpanded) {
        const nextRow = flatRows[activeIndex + 1];
        if (nextRow && nextRow.parentId === row.id) {
          activeId = nextRow.id;
          action = "enter_child";
        } else {
          action = "noop";
        }
      } else {
        action = "noop";
      }
    }
  } else if (k === "left") {
    if (activeIndex < 0) {
      activeId = flatRows[0].id;
      action = "focus_first";
    } else {
      const row = flatRows[activeIndex];
      if (row.hasChildren && row.isExpanded) {
        expandedIds.delete(row.id);
        action = "collapse";
      } else if (row.parentId != null) {
        activeId = row.parentId;
        action = "jump_parent";
      } else {
        action = "noop";
      }
    }
  } else if (k === "enter") {
    if (activeIndex < 0) {
      activeIndex = 0;
      activeId = flatRows[0].id;
    }
    activatedId = activeId;
    if (selectable && activeId != null) {
      if (multiSelect) {
        if (selectedIds.has(activeId)) selectedIds.delete(activeId);
        else selectedIds.add(activeId);
      } else {
        selectedIds.clear();
        selectedIds.add(activeId);
      }
    }
    action = "activate";
  } else if (k === "space") {
    if (activeIndex < 0) {
      activeIndex = 0;
      activeId = flatRows[0].id;
    }
    if (selectable && activeId != null) {
      if (multiSelect) {
        if (selectedIds.has(activeId)) selectedIds.delete(activeId);
        else selectedIds.add(activeId);
      } else if (selectedIds.has(activeId)) {
        selectedIds.delete(activeId);
      } else {
        selectedIds.clear();
        selectedIds.add(activeId);
      }
    }
    action = "toggle_select";
  } else if (k === "escape") {
    selectedIds.clear();
    action = "clear_selection";
  } else {
    return {
      handled: false,
      action: null,
      activeId,
      expandedIds,
      selectedIds,
      activatedId: null,
    };
  }

  return {
    handled: true,
    action,
    activeId,
    expandedIds,
    selectedIds,
    activatedId,
  };
}

/**
 * Stateful pure-JS TreeGrid model used by `TreeGridController` and directly testable in Node.
 */
export class TreeGridModel {
  constructor(options = {}) {
    this.id = options.id ?? "tree-grid";
    this.columns = normalizeTreeColumns(options.columns ?? []);
    this.nodes = Array.isArray(options.nodes) ? options.nodes : [];
    this.statusKey = options.statusKey ?? "status";
    this.selectable = options.selectable !== false;
    this.multiSelect = Boolean(options.multiSelect);
    this.compactBreakpoint = Number.isFinite(options.compactBreakpoint) ? options.compactBreakpoint : 420;
    this.containerWidth = Number.isFinite(options.containerWidth) ? options.containerWidth : 600;

    this.expandedIds = options.expandedIds
      ? new Set(options.expandedIds)
      : collectInitialExpanded(this.nodes);
    this.selectedIds = new Set(options.selectedIds ?? []);
    this.query = String(options.query ?? "");
    this.status = options.status ?? "all";
    this.sort = options.sort ?? null;

    const initialFlat = this.visibleRows();
    this.activeId = options.activeId ?? initialFlat[0]?.id ?? null;
  }

  setNodes(nodes) {
    this.nodes = Array.isArray(nodes) ? nodes : [];
    const index = buildNodeIndex(this.nodes);
    for (const id of [...this.expandedIds]) {
      if (!index.has(id)) this.expandedIds.delete(id);
    }
    for (const id of [...this.selectedIds]) {
      if (!index.has(id)) this.selectedIds.delete(id);
    }
    if (this.activeId != null && !index.has(this.activeId)) {
      this.activeId = this.visibleRows()[0]?.id ?? null;
    }
    return this;
  }

  setColumns(columns) {
    this.columns = normalizeTreeColumns(columns);
    return this;
  }

  setWidth(width) {
    if (Number.isFinite(width) && width > 0) {
      this.containerWidth = width;
    }
    return this;
  }

  expand(id) {
    const idx = buildNodeIndex(this.nodes).get(id);
    if (!idx || !idx.hasChildren) return false;
    this.expandedIds.add(id);
    return true;
  }

  collapse(id) {
    if (!this.expandedIds.has(id)) return false;
    this.expandedIds.delete(id);
    return true;
  }

  toggle(id) {
    if (this.expandedIds.has(id)) {
      this.expandedIds.delete(id);
      return false;
    }
    return this.expand(id);
  }

  expandAll() {
    this.expandedIds = collectExpandableIds(this.nodes);
    return this.expandedIds.size;
  }

  collapseAll() {
    this.expandedIds.clear();
    const flat = this.visibleRows();
    if (this.activeId != null && !flat.some(r => r.id === this.activeId)) {
      this.activeId = flat[0]?.id ?? null;
    }
    return 0;
  }

  setSort(key, direction = "asc") {
    if (!key) {
      this.sort = null;
    } else {
      this.sort = { key, direction: direction === "desc" ? "desc" : "asc" };
    }
    return this.sort;
  }

  toggleSort(key) {
    const col = this.columns.find(c => c.key === key);
    if (col && col.sortable === false) return this.sort;
    const same = this.sort?.key === key;
    const nextDir = same && this.sort.direction === "asc" ? "desc" : "asc";
    this.sort = { key, direction: nextDir };
    return this.sort;
  }

  setQuery(query) {
    this.query = String(query ?? "");
    return this;
  }

  setStatus(status) {
    this.status = status ?? "all";
    return this;
  }

  clearFilters() {
    this.query = "";
    this.status = "all";
    return this;
  }

  setActive(id) {
    this.activeId = id ?? null;
    return this.activeId;
  }

  select(id, selected = true) {
    if (!this.selectable || id == null) return [...this.selectedIds];
    if (selected) {
      if (!this.multiSelect) this.selectedIds.clear();
      this.selectedIds.add(id);
    } else {
      this.selectedIds.delete(id);
    }
    this.activeId = id;
    return [...this.selectedIds];
  }

  toggleSelect(id) {
    if (!this.selectable || id == null) return [...this.selectedIds];
    const currently = this.selectedIds.has(id);
    return this.select(id, !currently);
  }

  clearSelection() {
    this.selectedIds.clear();
    return [];
  }

  processedTree() {
    const filtered = filterTree(this.nodes, this.columns, this.query, this.status, this.statusKey);
    const sorted = this.sort?.key ? sortTree(filtered.nodes, this.columns, this.sort) : filtered.nodes;
    return {
      nodes: sorted,
      matchedIds: filtered.matchedIds,
      ancestorIds: filtered.ancestorIds,
      filterActive: filtered.active,
    };
  }

  visibleRows() {
    const { nodes, matchedIds, ancestorIds, filterActive } = this.processedTree();
    return flattenTree(nodes, this.expandedIds, {
      forceExpandIds: filterActive ? ancestorIds : null,
      matchedIds: filterActive ? matchedIds : null,
    });
  }

  visibleColumns() {
    return resolveTreeColumns(this.columns, this.containerWidth, this.compactBreakpoint);
  }

  handleKey(key) {
    const flatRows = this.visibleRows();
    const res = handleTreeKey(key, {
      flatRows,
      activeId: this.activeId,
      expandedIds: this.expandedIds,
      selectedIds: this.selectedIds,
      multiSelect: this.multiSelect,
      selectable: this.selectable,
    });
    if (res.handled) {
      this.activeId = res.activeId;
      this.expandedIds = res.expandedIds;
      this.selectedIds = res.selectedIds;
    }
    return res;
  }

  snapshot() {
    const flat = this.visibleRows();
    const colInfo = this.visibleColumns();
    return plainState({
      id: this.id,
      query: this.query,
      status: this.status,
      sort: this.sort,
      total_nodes: countTreeNodes(this.nodes),
      visible_count: flat.length,
      visible_row_ids: flat.map(r => r.id),
      expanded_ids: [...this.expandedIds].sort(),
      selected_ids: [...this.selectedIds].sort(),
      active_id: this.activeId,
      compact: colInfo.compact,
      visible_columns: colInfo.visibleColumns.map(c => c.key),
      hidden_columns: colInfo.hiddenColumns.map(c => c.key),
    });
  }
}
