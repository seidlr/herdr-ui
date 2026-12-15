import { View, div, PathBuilder } from "gpui-kit";
import { Button as NativeButton, Input, InputState, h_flex, v_flex } from "gpui-base";
import { checking, settings, theme } from "herdr";
import { Badge, Button, EmptyState, Icon, IconButton, text } from "./core.js";
import { scopeUI } from "./lifecycle.js";
import {
  FLOW_SCHEMA_VERSION,
  NODE,
  NODE_TYPES,
  NODE_STATUSES,
  FlowController,
  clamp,
  clone,
  nodeWidth,
  nodeHeight,
  nodeRect,
  screenPoint,
  worldPoint,
  zoomAt,
  graphBounds,
  fitGraph,
  port,
  flowTarget,
  edgeCurve,
  curvePoint,
  hitEdge,
  connectionError,
  moveNode,
  moveNodes,
  removeSelection,
  restoreFlow,
  validateGraphJson,
  computeAutoLayout,
  computeVisibleGraph,
  computeDependencies,
  computeCriticalPath,
  searchGraphNodes,
  sampleFlow,
} from "./flow-model.js";

export {
  FLOW_SCHEMA_VERSION,
  NODE,
  NODE_TYPES,
  NODE_STATUSES,
  FlowController,
  clamp,
  clone,
  nodeWidth,
  nodeHeight,
  nodeRect,
  screenPoint,
  worldPoint,
  zoomAt,
  graphBounds,
  fitGraph,
  port,
  flowTarget,
  edgeCurve,
  curvePoint,
  hitEdge,
  connectionError,
  moveNode,
  moveNodes,
  removeSelection,
  restoreFlow,
  validateGraphJson,
  computeAutoLayout,
  computeVisibleGraph,
  computeDependencies,
  computeCriticalPath,
  searchGraphNodes,
  sampleFlow,
};

const TYPE_TONES = Object.freeze({
  source: "ansi6",
  action: "ansi4",
  decision: "ansi3",
  output: "ansi2",
  group: "ansi5",
});

const STATUS_BADGE_VARIANT = Object.freeze({
  done: "done",
  running: "working",
  blocked: "blocked",
  idle: "neutral",
});

const titleCase = value => (value ? value[0].toUpperCase() + value.slice(1) : "");
const equalJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function chipButton(id, label, onClick, t, { selected = false, disabled = false, tone = null, icon = null } = {}) {
  const activeColor = tone ? t[tone] ?? t.accent : t.accent;
  return NativeButton.new(id)
    .h(26)
    .flex_none()
    .px(8)
    .rounded(5)
    .flex()
    .items_center()
    .gap(5)
    .text_size(11)
    .font_medium()
    .bg(selected ? t.selected : t.raised)
    .text_color(selected ? t.foreground : t.muted)
    .border_1()
    .border_color(selected ? activeColor : t.border)
    .disabled(disabled)
    .selected(selected)
    .when(disabled, el => el.opacity(0.45))
    .when(!disabled, el =>
      el.cursor_pointer().hover(s => s.bg(t.hover).text_color(t.foreground)),
    )
    .focus(s => s.border_1().border_color(t.accent))
    .accessibility_label(label)
    .on_click((e, cx) => {
      if (!disabled) onClick?.(e, cx);
    })
    .when(Boolean(icon), el => el.child(Icon(icon, 11, selected ? activeColor : t.muted)))
    .child(div().whitespace_nowrap().child(label));
}

function arrowHeadPath(curve, size = 7) {
  // Compute end tangent from control point d -> endpoint b (fallback to a -> b)
  let dx = curve.b.x - curve.d.x;
  let dy = curve.b.y - curve.d.y;
  let len = Math.hypot(dx, dy);
  if (len < 0.001) {
    dx = curve.b.x - curve.a.x;
    dy = curve.b.y - curve.a.y;
    len = Math.hypot(dx, dy) || 1;
  }
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const tipX = curve.b.x;
  const tipY = curve.b.y;
  const backX = tipX - ux * size;
  const backY = tipY - uy * size;
  const half = size * 0.58;
  return PathBuilder.stroke(1.6)
    .move_to(backX + px * half, backY + py * half)
    .line_to(tipX, tipY)
    .line_to(backX - px * half, backY - py * half)
    .build();
}

/**
 * Native GPUI Flow / Graph controller wrapping the pure-JS `FlowController`.
 * Strictly decoupled from workflow execution: supports auto-layout, nested collapsible
 * groups, read-only artifact embedding, multi-select + resize, search + focus,
 * JSON import/export, dependency & critical-path highlighting, keyboard navigation,
 * responsive 340–900 px layout, and opt-in `scopeUI` snapshots.
 */
export class FlowGraphController {
  init(props = {}, cx) {
    this.id = props.id ?? "flow";
    this.expose = Boolean(props.expose);
    this.scope = props.scope ?? null;
    this.persistKey = props.persistKey ?? null;
    this.onChange = typeof props.onChange === "function" ? props.onChange : null;
    this.onSelect = typeof props.onSelect === "function" ? props.onSelect : null;
    this.renderNode = typeof props.renderNode === "function" ? props.renderNode : null;
    this.canvasHeight = clamp(Number.isFinite(props.height) ? props.height : 380, 200, 640);
    this.showInspector = props.showInspector !== false;
    this.showToolbar = props.showToolbar !== false;
    this.minimapPreference = props.show_minimap ?? props.showMinimap ?? null;
    this.minimap = this.minimapPreference !== null ? Boolean(this.minimapPreference) : true;

    this.model =
      props.controller instanceof FlowController
        ? props.controller
        : new FlowController({
            id: this.id,
            title: props.title ?? "Flow graph",
            nodes: props.nodes ?? [],
            edges: props.edges ?? [],
            groups: props.groups ?? [],
            graph: props.graph,
            readOnly: props.readOnly,
            mode: props.mode,
            layout: props.layout,
            direction: props.direction,
            nodeSpacing: props.nodeSpacing,
            rankSpacing: props.rankSpacing,
            snap: props.snap,
            highlightMode: props.highlightMode,
            highlightPath: props.highlightPath ?? props.highlight_path,
            width: 600,
            height: this.canvasHeight,
          });

    this.panMode = false;
    this.connecting = null;
    this.drag = null;
    this.fitted = false;
    this.visible = false;
    this.containerWidth = 600;

    if (!checking() && this.persistKey && !this.model.readOnly) {
      try {
        const saved = localStorage.getItem(this.persistKey);
        if (saved) {
          const imported = this.model.importGraphJson(saved, { checkpoint: false });
          if (!imported.ok) {
            this.model.notice = "Saved graph is invalid; showing initial graph.";
          }
        }
      } catch {
        this.model.notice = "Saved graph could not be read; changes stay in memory.";
      }
    }

    this.focus = cx?.focus_handle ? cx.focus_handle() : null;
    this.searchInput = InputState.new({ placeholder: "Search nodes (id, label, status)..." });
    this.searchInput.on("change", (_e, eventCx) => {
      const q = this.searchInput.value();
      this.model.searchNodes(q);
      this.changed(eventCx);
    });
    this.searchInput.on("submit", (_e, eventCx) => {
      this.focusNextMatch(eventCx);
    });

    this.labelInput = InputState.new({ placeholder: "Label" });
    this.labelInput.on("change", (_e, eventCx) => {
      this.publish();
      eventCx.notify();
    });
    this.labelInput.on("submit", (_e, eventCx) => this.saveLabel(eventCx));
  }

  snapshot() {
    const base = this.model.snapshot();
    return {
      mounted: true,
      visible: this.visible,
      ...base,
      connecting_from: this.connecting,
      interaction: this.drag?.kind ?? null,
      tool: this.panMode ? "pan" : "select",
      minimap_visible: this._isMinimapVisible(),
      label_draft:
        !this.model.readOnly && this.model.selected ? this.labelInput?.value() ?? null : null,
    };
  }

  publish() {
    scopeUI(`flow.${this.id}`, this.snapshot(), {
      expose: this.expose,
      scope: this.scope,
    });
  }

  changed(cx, persist = false) {
    if (persist && !checking()) {
      if (this.persistKey && !this.model.readOnly) {
        try {
          localStorage.setItem(this.persistKey, this.model.exportGraphJson({ pretty: false }));
        } catch {
          this.model.notice = "Changes are in memory; local storage unavailable.";
        }
      }
      this.onChange?.(this.model.exportGraph());
    }
    this.publish();
    cx?.notify();
  }

  _syncLabelDraft() {
    const item = this.model.selectedItem();
    this.labelInput?.set_value(item?.label ?? "");
  }

  _emitSelect() {
    if (!this.onSelect) return;
    this.onSelect({
      nodeIds: [...this.model.selectedNodeIds],
      edgeId: this.model.selectedEdgeId,
      primary: this.model.selectedItem(),
    });
  }

  _isMinimapVisible() {
    if (!this.model.nodes.length) return false;
    if (this.minimapPreference !== null) return this.minimap;
    return this.minimap && this.containerWidth >= 420;
  }

  // ---- View Actions ----

  fit(cx) {
    this.model.fit();
    this.fitted = true;
    this.changed(cx);
  }

  zoom(factor, cx, anchor) {
    this.model.zoom(factor, anchor);
    this.changed(cx);
  }

  applyAutoLayout(direction, cx) {
    const res = this.model.autoLayout({ direction });
    if (res.ok) {
      this.model.fit();
      this.fitted = true;
      this.changed(cx, true);
    } else {
      this.changed(cx);
    }
  }

  addNode(type, cx) {
    const added = this.model.addNode({ type });
    if (added) {
      this._syncLabelDraft();
      this._emitSelect();
      this.changed(cx, true);
    } else {
      this.changed(cx);
    }
  }

  deleteSelection(cx) {
    if (this.model.deleteSelection()) {
      this.connecting = null;
      this.drag = null;
      this._syncLabelDraft();
      this._emitSelect();
      this.changed(cx, true);
    } else {
      this.changed(cx);
    }
  }

  undo(cx) {
    if (this.model.undo()) {
      this.drag = null;
      this.connecting = null;
      this._syncLabelDraft();
      this._emitSelect();
      this.changed(cx, true);
    } else {
      this.changed(cx);
    }
  }

  redo(cx) {
    if (this.model.redo()) {
      this.drag = null;
      this.connecting = null;
      this._syncLabelDraft();
      this._emitSelect();
      this.changed(cx, true);
    } else {
      this.changed(cx);
    }
  }

  saveLabel(cx) {
    if (this.model.readOnly) {
      this.model.notice = "Cannot edit label: graph is in read-only mode.";
      this.changed(cx);
      return;
    }
    const label = (this.labelInput?.value() ?? "").trim().slice(0, 200);
    if (!label) {
      this.model.notice = "Enter a label before saving.";
      this.changed(cx);
      return;
    }
    if (this.model.selectedEdgeId) {
      this.model.updateEdge(this.model.selectedEdgeId, { label });
      this.changed(cx, true);
      return;
    }
    const primaryId = [...this.model.selectedNodeIds][0];
    if (primaryId && this.model.getNode(primaryId)) {
      this.model.updateNode(primaryId, { label });
      this.changed(cx, true);
    }
  }

  connectTo(targetId, cx) {
    if (!this.connecting) return;
    const res = this.model.addEdge(this.connecting, targetId);
    if (res.ok) {
      this.connecting = null;
      this.drag = null;
      this._syncLabelDraft();
      this._emitSelect();
      this.changed(cx, true);
    } else {
      this.changed(cx);
    }
  }

  toggleGroup(groupId, cx) {
    if (this.model.toggleGroup(groupId)) {
      this.changed(cx);
    }
  }

  focusNode(nodeId, cx) {
    if (this.model.focusNode(nodeId, this.model.size)) {
      this._syncLabelDraft();
      this._emitSelect();
      this.changed(cx);
    }
  }

  focusNextMatch(cx) {
    const id = this.model.nextSearchMatch(this.model.size);
    if (id) {
      this._syncLabelDraft();
      this._emitSelect();
    }
    this.changed(cx);
  }

  focusPrevMatch(cx) {
    const id = this.model.prevSearchMatch(this.model.size);
    if (id) {
      this._syncLabelDraft();
      this._emitSelect();
    }
    this.changed(cx);
  }

  clearSearch(cx) {
    this.searchInput?.set_value("");
    this.model.searchNodes("");
    this.changed(cx);
  }

  // ---- Pointer & Drag Handlers ----

  startPan(event, cx) {
    this.drag = {
      kind: "pan",
      origin: event.position,
      viewport: { ...this.model.viewport },
      moved: false,
    };
    this.changed(cx);
  }

  canvasDown(event, cx) {
    if (!event.local_position) return;
    this.focus?.focus();
    cx.stop_propagation();

    const z = settings().zoom;
    const point = { x: event.local_position.x / z, y: event.local_position.y / z };
    const visible = this.model.getVisibleGraph();
    const target = flowTarget(visible.nodes, this.model.viewport, point, this.panMode, {
      direction: this.model.direction,
      readOnly: this.model.readOnly,
    });

    if (target?.kind === "resize" && !this.model.readOnly) {
      const node = this.model.getNode(target.id);
      if (node) {
        this.model.selectNode(node.id);
        this._syncLabelDraft();
        this.drag = {
          kind: "resize",
          id: node.id,
          origin: event.position,
          width: nodeWidth(node),
          height: nodeHeight(node),
          graph: clone(this.model.graph),
          moved: false,
        };
        this.changed(cx);
        return;
      }
    }

    if (target?.kind === "handle" && !this.model.readOnly) {
      const node = this.model.getNode(target.id);
      if (!node) return;
      if (target.direction === "in") {
        if (this.connecting) this.connectTo(node.id, cx);
        else {
          this.model.notice = "Choose an output handle first.";
          this.changed(cx);
        }
        return;
      }
      this.connecting = node.id;
      this.drag = {
        kind: "connection",
        origin: event.position,
        point: screenPoint(port(node, "out", this.model.direction), this.model.viewport),
        moved: false,
      };
      this.model.notice = "Drag to an input handle or click an input handle. Escape cancels.";
      this.changed(cx);
      return;
    }

    if (target?.kind === "group-proxy") {
      this.model.selectNode(target.id, { additive: Boolean(event.modifiers?.shift), toggle: true });
      this._syncLabelDraft();
      this._emitSelect();
      this.changed(cx);
      return;
    }

    if (target?.kind === "node") {
      const shift = Boolean(event.modifiers?.shift);
      if (shift) {
        this.model.selectNode(target.id, { additive: true, toggle: true });
      } else if (!this.model.selectedNodeIds.has(target.id)) {
        this.model.selectNode(target.id);
      }
      this._syncLabelDraft();
      this._emitSelect();

      if (!this.model.readOnly && !this.panMode) {
        const origins = new Map();
        for (const nid of this.model.selectedNodeIds) {
          const n = this.model.getNode(nid);
          if (n) origins.set(nid, { x: n.x, y: n.y });
        }
        this.drag = {
          kind: "node",
          id: target.id,
          origin: event.position,
          origins,
          graph: clone(this.model.graph),
          moved: false,
        };
      }
      this.changed(cx);
      return;
    }

    if (!this.panMode) {
      const edgeId = hitEdge(
        visible.nodes,
        visible.edges,
        this.model.viewport,
        point,
        9,
        this.model.direction,
      );
      if (edgeId) {
        const edge = visible.edges.find(e => e.id === edgeId);
        if (edge && !edge.isProxy) {
          this.model.selectEdge(edge.id);
          this._syncLabelDraft();
          this._emitSelect();
          this.changed(cx);
          return;
        }
      }
    }

    // Shift+drag on empty canvas initiates marquee multi-selection
    if (event.modifiers?.shift && !this.panMode) {
      this.drag = {
        kind: "marquee",
        origin: event.position,
        startLocal: point,
        currentLocal: point,
        additive: true,
        moved: false,
      };
      this.changed(cx);
      return;
    }

    this.model.clearSelection();
    this._syncLabelDraft();
    this._emitSelect();
    this.startPan(event, cx);
  }

  dragMove(event, cx) {
    const d = this.drag;
    if (!d) return;
    const z = settings().zoom;
    const dx = (event.position.x - d.origin.x) / z;
    const dy = (event.position.y - d.origin.y) / z;
    if (Math.hypot(dx, dy) < 3 && !d.moved) return;
    d.moved = true;

    if (d.kind === "node" && !this.model.readOnly) {
      const worldDx = dx / this.model.viewport.zoom;
      const worldDy = dy / this.model.viewport.zoom;
      const round = n =>
        clamp(this.model.snap ? Math.round(n / 20) * 20 : n, -100000, 100000);
      this.model.graph.nodes = this.model.graph.nodes.map(n => {
        const orig = d.origins.get(n.id);
        return orig ? { ...n, x: round(orig.x + worldDx), y: round(orig.y + worldDy) } : n;
      });
    } else if (d.kind === "resize" && !this.model.readOnly) {
      const nextW = d.width + dx / this.model.viewport.zoom;
      const nextH = d.height + dy / this.model.viewport.zoom;
      this.model.resizeNode(d.id, { width: nextW, height: nextH }, { skipCheckpoint: true });
    } else if (d.kind === "pan") {
      this.model.viewport = {
        ...d.viewport,
        x: d.viewport.x + dx,
        y: d.viewport.y + dy,
      };
    } else if (d.kind === "marquee" && event.local_position) {
      d.currentLocal = { x: event.local_position.x / z, y: event.local_position.y / z };
    } else if (d.kind === "connection" && event.local_position) {
      d.point = { x: event.local_position.x / z, y: event.local_position.y / z };
    }
    this.changed(cx);
  }

  dragEnd(event, cx) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;

    if ((d.kind === "node" || d.kind === "resize") && d.moved && !equalJson(d.graph, this.model.graph)) {
      this.model.checkpoint(d.graph);
      this.model.notice = d.kind === "resize" ? "Node resized." : "Selection moved.";
      this.changed(cx, true);
      return;
    }

    if (d.kind === "marquee" && d.moved) {
      const a = worldPoint(d.startLocal, this.model.viewport);
      const b = worldPoint(d.currentLocal, this.model.viewport);
      this.model.selectInRect({ x1: a.x, y1: a.y, x2: b.x, y2: b.y }, { additive: false });
      this._syncLabelDraft();
      this._emitSelect();
      this.changed(cx);
      return;
    }

    if (d.kind === "connection" && d.moved && event.local_position && !this.model.readOnly) {
      const p = {
        x: event.local_position.x / settings().zoom,
        y: event.local_position.y / settings().zoom,
      };
      const visible = this.model.getVisibleGraph();
      const target = visible.nodes.find(
        n =>
          !n.isGroup &&
          n.type !== "source" &&
          Math.hypot(
            screenPoint(port(n, "in", this.model.direction), this.model.viewport).x - p.x,
            screenPoint(port(n, "in", this.model.direction), this.model.viewport).y - p.y,
          ) <= 18,
      );
      if (target) {
        this.connectTo(target.id, cx);
        return;
      }
      this.connecting = null;
      this.model.notice = "Connection cancelled.";
    }

    this.changed(cx);
  }

  cancel(cx) {
    if (this.drag?.kind === "node" || this.drag?.kind === "resize") {
      this.model.graph = this.drag.graph;
    }
    if (this.drag?.kind === "pan") {
      this.model.viewport = this.drag.viewport;
    }
    this.drag = null;
    this.connecting = null;
    this.model.notice = "Interaction cancelled.";
    this.changed(cx);
  }

  // ---- Keyboard Navigation ----

  key(event, cx) {
    if (event.key === "escape") {
      if (this.drag || this.connecting) this.cancel(cx);
      else if (this.model.searchQuery) this.clearSearch(cx);
      else {
        this.model.clearSelection();
        this._syncLabelDraft();
        this._emitSelect();
        this.changed(cx);
      }
    } else if (event.keystroke === "cmd-z" || event.keystroke === "ctrl-z") {
      this.undo(cx);
    } else if (event.keystroke === "cmd-shift-z" || event.keystroke === "cmd-y" || event.keystroke === "ctrl-y") {
      this.redo(cx);
    } else if (event.keystroke === "cmd-a" || event.keystroke === "ctrl-a") {
      const visible = this.model.getVisibleGraph();
      this.model.selectNodes(visible.nodes.map(n => n.id));
      this._emitSelect();
      this.changed(cx);
    } else if (event.key === "/" || event.keystroke === "cmd-f" || event.keystroke === "ctrl-f") {
      this.searchInput?.focus();
    } else if (["backspace", "delete"].includes(event.key)) {
      this.deleteSelection(cx);
    } else if (event.key === "f") {
      this.fit(cx);
    } else if (event.key === "+" || event.key === "=") {
      this.zoom(1.2, cx);
    } else if (event.key === "-") {
      this.zoom(1 / 1.2, cx);
    } else if (event.key === "c") {
      this.model.toggleCriticalPath();
      this.changed(cx);
    } else if (event.key === "d") {
      this.model.toggleDependencyHighlight();
      this.changed(cx);
    } else if (event.key === "l" && !this.model.readOnly) {
      this.applyAutoLayout(this.model.direction, cx);
    } else if (event.key === "n" && !this.model.readOnly) {
      this.addNode("action", cx);
    } else if (event.key === "]" || event.key === "[") {
      const visible = this.model.getVisibleGraph().nodes;
      if (visible.length) {
        const cur = [...this.model.selectedNodeIds][0];
        const idx = visible.findIndex(n => n.id === cur);
        const step = event.key === "]" ? 1 : -1;
        const next = visible[(idx + step + visible.length) % visible.length];
        if (next) this.focusNode(next.id, cx);
      }
    } else if (event.key === "enter" || event.key === "space") {
      const primary = this.model.selectedItem();
      if (primary?.isGroup && primary.groupId) {
        this.toggleGroup(primary.groupId, cx);
      } else {
        return;
      }
    } else if (["left", "right", "up", "down"].includes(event.key)) {
      const step = event.modifiers?.shift ? 100 : 20;
      const dx = event.key === "left" ? -step : event.key === "right" ? step : 0;
      const dy = event.key === "up" ? -step : event.key === "down" ? step : 0;
      if (!this.model.readOnly && this.model.selectedNodeIds.size > 0) {
        this.model.moveSelectedNodes(dx, dy);
        this.changed(cx, true);
      } else {
        this.model.panBy(dx * 2, dy * 2);
        this.changed(cx);
      }
    } else {
      return;
    }
    cx.stop_propagation();
  }

  update(props = {}) {
    if (props.readOnly !== undefined) {
      this.model.setReadOnly(props.readOnly);
    } else if (props.mode !== undefined) {
      this.model.setReadOnly(props.mode === "readonly");
    }
    if (props.nodes) {
      this.model.importGraphJson(
        {
          nodes: props.nodes,
          edges: props.edges ?? [],
          groups: props.groups ?? [],
          layout: props.layout,
          direction: props.direction,
          mode: props.mode,
          highlight_path: props.highlight_path ?? props.highlightPath,
        },
        { checkpoint: false },
      );
      this.fitted = false;
      this.connecting = null;
      this.drag = null;
    }
    if (props.action === "fit") this.fit();
    if (props.action === "zoom-in") this.zoom(1.2);
    if (props.action === "zoom-out") this.zoom(1 / 1.2);
    if (props.action === "auto-layout") this.applyAutoLayout(props.direction ?? this.model.direction);
    if (props.action === "toggle-critical-path") {
      this.model.toggleCriticalPath();
      this.publish();
    }
    if (props.action === "blur") {
      if (this.drag || this.connecting) this.cancel();
      this.visible = false;
      this.publish();
    }
  }

  // ---- Element Builders ----

  _nodeHighlightRole(node, highlight) {
    if (!highlight.active) return null;
    const ids = node.isGroup ? [node.id, ...(node.descendantIds ?? [])] : [node.id];
    if (highlight.mode === "critical-path") {
      return ids.some(id => highlight.criticalNodeIds.has(id)) ? "critical" : "dim";
    }
    if (highlight.mode === "dependencies") {
      if (this.model.selectedNodeIds.has(node.id)) return "selected";
      if (ids.some(id => highlight.upstreamNodeIds.has(id))) return "upstream";
      if (ids.some(id => highlight.downstreamNodeIds.has(id))) return "downstream";
      return "dim";
    }
    if (highlight.mode === "custom") {
      return ids.some(id => highlight.activeNodeIds.has(id)) ? "critical" : "dim";
    }
    return null;
  }

  _edgeHighlightRole(edge, highlight) {
    if (!highlight.active) return null;
    const origIds = edge.originalEdgeIds ?? [edge.id];
    if (highlight.mode === "critical-path") {
      return origIds.some(id => highlight.criticalEdgeIds.has(id)) ? "critical" : "dim";
    }
    if (highlight.mode === "dependencies") {
      const targetId = [...this.model.selectedNodeIds][0];
      if (!targetId) return null;
      const deps = this.model.getDependencies(targetId);
      if (origIds.some(id => deps.upstreamEdgeIds.has(id))) return "upstream";
      if (origIds.some(id => deps.downstreamEdgeIds.has(id))) return "downstream";
      return "dim";
    }
    if (highlight.mode === "custom") {
      return origIds.some(id => highlight.activeEdgeIds.has(id)) ? "critical" : "dim";
    }
    return null;
  }

  groupContainerElement(group, t) {
    const p = screenPoint(group, this.model.viewport);
    const z = this.model.viewport.zoom;
    const w = Math.max(80, group.width * z);
    const h = Math.max(60, group.height * z);
    const groupTone = group.color && t[group.color] ? t[group.color] : t.ansi5;

    return v_flex()
      .id(`${this.id}-group-${group.id}`)
      .absolute()
      .left(p.x)
      .top(p.y)
      .w(w)
      .h(h)
      .rounded(10)
      .border_1()
      .border_color(t.border)
      .bg(t.raised)
      .opacity(0.65)
      .overflow_hidden()
      .child(
        h_flex()
          .w_full()
          .min_w(0)
          .items_center()
          .justify_between()
          .gap(6)
          .px(Math.max(6, 10 * z))
          .py(Math.max(3, 6 * z))
          .border_b(1)
          .border_color(t.border)
          .bg(t.surface)
          .child(
            h_flex()
              .min_w(0)
              .items_center()
              .gap(5)
              .child(div().size(Math.max(5, 7 * z)).rounded(4).bg(groupTone).flex_none())
              .child(
                text(group.label, t.foreground, Math.max(9, 11 * z))
                  .font_semibold()
                  .truncate(),
              )
              .child(
                text(`(${group.childCount})`, t.dim, Math.max(8, 10 * z)).flex_none(),
              ),
          )
          .child(
            NativeButton.new(`${this.id}-group-collapse-${group.id}`)
              .size(Math.max(18, 22 * z))
              .flex_none()
              .rounded(4)
              .flex()
              .items_center()
              .justify_center()
              .cursor_pointer()
              .hover(s => s.bg(t.hover))
              .accessibility_label(`Collapse group ${group.label}`)
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_click((_e, cx) => this.toggleGroup(group.id, cx))
              .child(Icon("chevron-down", Math.max(10, 12 * z), t.muted)),
          ),
      );
  }

  nodeElement(node, t, highlight, searchSet) {
    const r = nodeRect(node);
    const p = screenPoint(r, this.model.viewport);
    const z = this.model.viewport.zoom;
    const sw = r.width * z;
    const sh = r.height * z;

    const selected = this.model.selectedNodeIds.has(node.id);
    const isSearchMatch = searchSet.has(node.id);
    const role = this._nodeHighlightRole(node, highlight);
    const toneKey = node.isGroup ? "group" : TYPE_TONES[node.type] ?? "ansi4";
    const tone = t[toneKey] ?? t.accent;

    let borderColor = t.border;
    if (selected) borderColor = t.accent;
    else if (role === "critical") borderColor = t.ansi3;
    else if (role === "upstream") borderColor = t.ansi6;
    else if (role === "downstream") borderColor = t.ansi4;
    else if (isSearchMatch) borderColor = t.ansi5;

    const isTB = this.model.direction === "TB";
    const handle = direction => {
      let hEl = div()
        .id(`${this.id}-${node.id}-${direction}`)
        .absolute()
        .size(18)
        .rounded(9)
        .cursor_pointer()
        .flex()
        .items_center()
        .justify_center()
        .accessibility_label(
          `${node.label}: ${direction === "in" ? "input" : "output"} connection handle`,
        )
        .child(
          div()
            .size(9)
            .rounded(5)
            .border_1()
            .border_color(tone)
            .bg(this.connecting === node.id && direction === "out" ? tone : t.background),
        );
      if (isTB) {
        hEl = hEl.left(sw / 2 - 9);
        hEl = direction === "in" ? hEl.top(-9) : hEl.bottom(-9);
      } else {
        hEl = hEl.top(sh / 2 - 9);
        hEl = direction === "in" ? hEl.left(-9) : hEl.right(-9);
      }
      return hEl;
    };

    const cueLabel =
      role === "critical"
        ? "Critical"
        : role === "upstream"
          ? "Upstream"
          : role === "downstream"
            ? "Downstream"
            : isSearchMatch
              ? "Match"
              : null;

    const metricLabel = Number.isFinite(node.duration)
      ? `${node.duration}ms`
      : Number.isFinite(node.weight)
        ? `w:${node.weight}`
        : null;

    const statusColor =
      node.status === "blocked"
        ? t.blocked ?? t.ansi1
        : node.status === "running"
          ? t.working ?? t.ansi4
          : node.status === "done"
            ? t.done ?? t.ansi2
            : t.muted;

    return v_flex()
      .id(`${this.id}-node-${node.id}`)
      .absolute()
      .left(p.x)
      .top(p.y)
      .w(sw)
      .h(sh)
      .rounded(8)
      .border_1()
      .border_color(borderColor)
      .bg(selected ? t.selected : t.background)
      .when(role === "dim", el => el.opacity(0.32))
      .when(!this.model.readOnly && !node.isGroup, el => el.cursor_move())
      .when(this.model.readOnly || node.isGroup, el => el.cursor_pointer())
      .accessibility_label(
        node.isGroup
          ? `Collapsed group ${node.label}, ${node.childCount} nodes.`
          : `${node.label}, ${node.type}, ${node.status}.`,
      )
      .child(
        this.renderNode && !node.isGroup
          ? this.renderNode(node, { selected, zoom: z, theme: t, highlightRole: role })
          : v_flex()
              .size_full()
              .min_w(0)
              .p(Math.max(6, 10 * z))
              .gap(Math.max(3, 5 * z))
              .justify_between()
              .child(
                h_flex()
                  .w_full()
                  .min_w(0)
                  .items_center()
                  .justify_between()
                  .gap(4)
                  .child(
                    h_flex()
                      .min_w(0)
                      .items_center()
                      .gap(Math.max(4, 5 * z))
                      .child(
                        node.isGroup
                          ? Icon("layers", Math.max(9, 11 * z), tone)
                          : div().size(Math.max(4, 6 * z)).rounded(3).bg(tone).flex_none(),
                      )
                      .child(
                        text(
                          node.isGroup ? `Group · ${node.childCount}` : titleCase(node.type),
                          tone,
                          Math.max(8, 10 * z),
                        ).truncate(),
                      ),
                  )
                  .when(Boolean(cueLabel), el =>
                    el.child(
                      text(
                        cueLabel,
                        role === "critical"
                          ? t.ansi3
                          : role === "upstream"
                            ? t.ansi6
                            : role === "downstream"
                              ? t.ansi4
                              : t.ansi5,
                        Math.max(8, 9.5 * z),
                      )
                        .font_semibold()
                        .flex_none(),
                    ),
                  )
                  .when(node.isGroup, el =>
                    el.child(
                      NativeButton.new(`${this.id}-group-expand-${node.groupId}`)
                        .size(Math.max(18, 20 * z))
                        .flex_none()
                        .rounded(4)
                        .flex()
                        .items_center()
                        .justify_center()
                        .cursor_pointer()
                        .hover(s => s.bg(t.hover))
                        .accessibility_label(`Expand group ${node.label}`)
                        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                        .on_click((_e, cx) => this.toggleGroup(node.groupId, cx))
                        .child(Icon("chevron-right", Math.max(9, 11 * z), t.foreground)),
                    ),
                  ),
              )
              .child(
                text(node.label, t.foreground, Math.max(9, 12.5 * z))
                  .font_semibold()
                  .truncate(),
              )
              .child(
                h_flex()
                  .w_full()
                  .min_w(0)
                  .items_center()
                  .justify_between()
                  .gap(6)
                  .child(
                    h_flex()
                      .min_w(0)
                      .items_center()
                      .gap(4)
                      .child(div().size(Math.max(4, 5 * z)).rounded(3).bg(statusColor).flex_none())
                      .child(text(titleCase(node.status), statusColor, Math.max(8, 9.5 * z)).truncate()),
                  )
                  .when(Boolean(metricLabel), el =>
                    el.child(text(metricLabel, t.dim, Math.max(8, 9.5 * z)).flex_none()),
                  ),
              ),
      )
      .when(!this.model.readOnly && !node.isGroup && node.type !== "source", el =>
        el.child(handle("in")),
      )
      .when(!this.model.readOnly && !node.isGroup && node.type !== "output", el =>
        el.child(handle("out")),
      )
      .when(!this.model.readOnly && !node.isGroup, el =>
        el.child(
          div()
            .id(`${this.id}-resize-${node.id}`)
            .absolute()
            .right(2)
            .bottom(2)
            .size(10)
            .rounded(2)
            .border_r(2)
            .border_b(2)
            .border_color(selected ? t.accent : t.dim)
            .opacity(selected ? 0.9 : 0.45),
        ),
      );
  }

  miniMap(visible, t) {
    const compact = this.containerWidth < 520;
    const mapW = compact ? 116 : 148;
    const mapH = compact ? 64 : 80;
    const pad = 8;
    const b = graphBounds(visible.nodes);
    const w = Math.max(1, b.width);
    const h = Math.max(1, b.height);
    const scale = Math.min((mapW - pad * 2) / w, (mapH - pad * 2) / h);
    const ox = (mapW - w * scale) / 2;
    const oy = (mapH - h * scale) / 2;
    const v = worldPoint({ x: 0, y: 0 }, this.model.viewport);

    return div()
      .id(`${this.id}-minimap`)
      .absolute()
      .right(10)
      .bottom(10)
      .w(mapW)
      .h(mapH)
      .rounded(6)
      .border_1()
      .border_color(t.border)
      .bg(t.background)
      .overflow_hidden()
      .cursor_pointer()
      .accessibility_label("Flow minimap. Click to center the viewport.")
      .on_mouse_down("left", (e, cx) => {
        cx.stop_propagation();
        if (!e.local_position) return;
        const z = settings().zoom;
        const x = (e.local_position.x / z - ox) / scale + b.x;
        const y = (e.local_position.y / z - oy) / scale + b.y;
        this.model.viewport.x = this.model.size.width / 2 - x * this.model.viewport.zoom;
        this.model.viewport.y = this.model.size.height / 2 - y * this.model.viewport.zoom;
        this.changed(cx);
      })
      .children(
        visible.nodes.map(n => {
          const r = nodeRect(n);
          const tone = t[TYPE_TONES[n.type] ?? "ansi4"] ?? t.accent;
          return div()
            .absolute()
            .left(ox + (r.x - b.x) * scale)
            .top(oy + (r.y - b.y) * scale)
            .w(Math.max(3, r.width * scale))
            .h(Math.max(3, r.height * scale))
            .rounded(2)
            .bg(tone)
            .opacity(this.model.selectedNodeIds.has(n.id) ? 1 : 0.65);
        }),
      )
      .child(
        div()
          .absolute()
          .left(ox + (v.x - b.x) * scale)
          .top(oy + (v.y - b.y) * scale)
          .w((this.model.size.width / this.model.viewport.zoom) * scale)
          .h((this.model.size.height / this.model.viewport.zoom) * scale)
          .border_1()
          .border_color(t.accent),
      );
  }

  inspector(t) {
    const readOnly = this.model.readOnly;
    const selectedCount = this.model.selectedNodeIds.size;
    const item = this.model.selectedItem();
    const isEdge = Boolean(this.model.selectedEdgeId);
    const isGroupProxy = Boolean(item?.isGroup);
    const isSingleNode = Boolean(item && !isEdge && !isGroupProxy && selectedCount === 1);
    const deps = isSingleNode ? this.model.getDependencies(item.id) : null;

    const heading =
      selectedCount > 1
        ? `${selectedCount} nodes selected`
        : !item
          ? "Inspect a node or edge"
          : isEdge
            ? "Connection details"
            : isGroupProxy
              ? `Collapsed group: ${item.label}`
              : "Node details";

    return v_flex()
      .w_full()
      .min_w(0)
      .gap(8)
      .pt(10)
      .border_t(1)
      .border_color(t.border)
      .child(
        h_flex()
          .w_full()
          .min_w(0)
          .flex_wrap()
          .items_center()
          .gap(6)
          .child(text(heading, t.foreground, 12.5).font_semibold().truncate())
          .child(div().flex_1())
          .when(selectedCount > 1, el =>
            el.child(
              chipButton(`${this.id}-clear-sel`, "Clear selection", (_e, cx) => {
                this.model.clearSelection();
                this._emitSelect();
                this.changed(cx);
              }, t),
            ),
          )
          .when(Boolean(item) && !readOnly && !isGroupProxy, el =>
            el.child(
              Button(`${this.id}-delete`, {
                label: selectedCount > 1 ? `Delete (${selectedCount})` : "Delete",
                variant: "danger",
                size: "sm",
                onClick: (_e, cx) => this.deleteSelection(cx),
              }),
            ),
          ),
      )
      .when(Boolean(item) && isGroupProxy, el =>
        el.child(
          h_flex()
            .flex_wrap()
            .items_center()
            .gap(8)
            .child(Badge(`${item.childCount} nodes`, { variant: "info" }))
            .child(Badge(titleCase(item.status), { variant: STATUS_BADGE_VARIANT[item.status] ?? "neutral", dot: true }))
            .child(
              Button(`${this.id}-inspector-expand`, {
                label: "Expand group",
                variant: "secondary",
                size: "sm",
                icon: "chevron-right",
                onClick: (_e, cx) => this.toggleGroup(item.groupId, cx),
              }),
            ),
        ),
      )
      .when(Boolean(item) && !isGroupProxy && selectedCount <= 1, el =>
        el
          .when(!readOnly, row =>
            row.child(
              h_flex()
                .w_full()
                .min_w(0)
                .gap(8)
                .items_center()
                .child(
                  Input.new(this.labelInput)
                    .flex_1()
                    .min_w(0)
                    .h(30)
                    .px(8)
                    .rounded(5)
                    .border_1()
                    .border_color(t.input)
                    .bg(t.background)
                    .text_color(t.foreground)
                    .text_size(12),
                )
                .child(
                  Button(`${this.id}-label-save`, {
                    label: "Save",
                    variant: "secondary",
                    size: "sm",
                    disabled:
                      !(this.labelInput?.value() ?? "").trim() ||
                      (this.labelInput?.value() ?? "").trim() === item.label,
                    onClick: (_e, cx) => this.saveLabel(cx),
                  }),
                ),
            ),
          )
          .when(readOnly, row =>
            row.child(
              h_flex()
                .flex_wrap()
                .items_center()
                .gap(6)
                .child(text(item.label, t.foreground, 13).font_semibold())
                .when(isSingleNode, inner =>
                  inner
                    .child(Badge(titleCase(item.type), { variant: "info" }))
                    .child(
                      Badge(titleCase(item.status), {
                        variant: STATUS_BADGE_VARIANT[item.status] ?? "neutral",
                        dot: true,
                      }),
                    ),
                ),
            ),
          )
          .when(isSingleNode, row =>
            row
              .child(text(item.description || "No description supplied.", t.muted, 11.5))
              .child(
                h_flex()
                  .flex_wrap()
                  .items_center()
                  .gap(6)
                  .child(
                    text(
                      `Pos ${Math.round(item.x)}, ${Math.round(item.y)} · Size ${nodeWidth(item)}×${nodeHeight(item)}`,
                      t.dim,
                      11,
                    ),
                  )
                  .when(Number.isFinite(item.duration), inner =>
                    inner.child(Badge(`${item.duration} ms`, { variant: "neutral" })),
                  )
                  .when(!readOnly, inner =>
                    inner
                      .child(
                        chipButton(
                          `${this.id}-status`,
                          `Status: ${item.status}`,
                          (_e, cx) => {
                            const next =
                              NODE_STATUSES[
                                (NODE_STATUSES.indexOf(item.status) + 1) % NODE_STATUSES.length
                              ];
                            this.model.updateNode(item.id, { status: next });
                            this.changed(cx, true);
                          },
                          t,
                        ),
                      )
                      .when(item.type !== "output", c =>
                        c.child(
                          chipButton(
                            `${this.id}-connect-from`,
                            "Connect from node",
                            (_e, cx) => {
                              this.connecting = item.id;
                              this.model.notice = "Choose a target below or click its input handle.";
                              this.changed(cx);
                            },
                            t,
                          ),
                        ),
                      ),
                  ),
              )
              .when(Boolean(deps && (deps.upstreamNodeIds.size || deps.downstreamNodeIds.size)), depRow =>
                depRow.child(
                  h_flex()
                    .flex_wrap()
                    .items_center()
                    .gap(5)
                    .child(
                      text(
                        `Dependencies: ${deps.upstreamNodeIds.size} upstream · ${deps.downstreamNodeIds.size} downstream`,
                        t.muted,
                        11,
                      ),
                    )
                    .children(
                      [...deps.upstreamNodeIds].slice(0, 4).map(uid => {
                        const n = this.model.getNode(uid);
                        return chipButton(
                          `${this.id}-dep-up-${uid}`,
                          `← ${n?.label ?? uid}`,
                          (_e, cx) => this.focusNode(uid, cx),
                          t,
                          { tone: "ansi6" },
                        );
                      }),
                    )
                    .children(
                      [...deps.downstreamNodeIds].slice(0, 4).map(did => {
                        const n = this.model.getNode(did);
                        return chipButton(
                          `${this.id}-dep-down-${did}`,
                          `→ ${n?.label ?? did}`,
                          (_e, cx) => this.focusNode(did, cx),
                          t,
                          { tone: "ansi4" },
                        );
                      }),
                    ),
                ),
              ),
          )
          .when(isEdge, row =>
            row.child(
              text(
                `${this.model.getNode(item.source)?.label ?? item.source} → ${this.model.getNode(item.target)?.label ?? item.target}`,
                t.muted,
                11.5,
              ),
            ),
          ),
      )
      .when(!readOnly && Boolean(this.connecting), el =>
        el.child(
          h_flex()
            .flex_wrap()
            .items_center()
            .gap(4)
            .child(text("Connect to:", t.muted, 11))
            .children(
              this.model.nodes
                .filter(n => !connectionError(this.model.nodes, this.model.edges, this.connecting, n.id))
                .map(n =>
                  chipButton(`${this.id}-target-${n.id}`, n.label, (_e, cx) => this.connectTo(n.id, cx), t),
                ),
            )
            .child(
              chipButton(`${this.id}-connect-cancel`, "Cancel", (_e, cx) => this.cancel(cx), t),
            ),
        ),
      );
  }

  render(cx, visible = true) {
    this.visible = visible;
    this.publish();
    if (!visible) return div();

    const t = theme();
    const readOnly = this.model.readOnly;
    const vis = this.model.getVisibleGraph();
    const highlight = this.model.getHighlightState();
    const searchSet = new Set(this.model.searchMatchIds);
    const paths = [];

    // Background grid
    const grid = PathBuilder.stroke(0.5);
    const step = 20 * this.model.viewport.zoom;
    if (step >= 6) {
      for (let x = ((this.model.viewport.x % step) + step) % step; x < this.model.size.width; x += step) {
        grid.move_to(x, 0).line_to(x, this.model.size.height);
      }
      for (let y = ((this.model.viewport.y % step) + step) % step; y < this.model.size.height; y += step) {
        grid.move_to(0, y).line_to(this.model.size.width, y);
      }
      paths.push(window.paint_path(grid.build(), t.border).absolute().inset_0().opacity(0.35));
    }

    // Edges (regular + collapsed-group proxy edges)
    const visibleById = new Map(vis.nodes.map(n => [n.id, n]));
    for (const edge of vis.edges) {
      const a = visibleById.get(edge.source);
      const b = visibleById.get(edge.target);
      if (!a || !b) continue;

      const c = edgeCurve(a, b, this.model.viewport, this.model.direction);
      const selected = this.model.selectedEdgeId === edge.id;
      const role = this._edgeHighlightRole(edge, highlight);

      let strokeColor = t.muted;
      let strokeWidth = edge.isProxy ? 2 : 1.5;
      let opacity = 1;

      if (selected) {
        strokeColor = t.accent;
        strokeWidth = 2.6;
      } else if (role === "critical") {
        strokeColor = t.ansi3;
        strokeWidth = 2.6;
      } else if (role === "upstream") {
        strokeColor = t.ansi6;
        strokeWidth = 2.2;
      } else if (role === "downstream") {
        strokeColor = t.ansi4;
        strokeWidth = 2.2;
      } else if (role === "dim") {
        opacity = 0.25;
      } else if (edge.isProxy) {
        strokeColor = t.ansi5;
      }

      const builder = PathBuilder.stroke(strokeWidth)
        .move_to(c.a.x, c.a.y)
        .cubic_bezier_to(c.b.x, c.b.y, c.c.x, c.c.y, c.d.x, c.d.y);
      if (edge.isProxy) builder.dash_array([6, 4]);

      paths.push(
        window.paint_path(builder.build(), strokeColor).absolute().inset_0().opacity(opacity),
      );
      paths.push(
        window.paint_path(arrowHeadPath(c), strokeColor).absolute().inset_0().opacity(opacity),
      );

      if (edge.label) {
        const mid = curvePoint(c, 0.5);
        paths.push(
          div()
            .absolute()
            .left(mid.x - 42)
            .top(mid.y - 9)
            .w(84)
            .h(18)
            .px(4)
            .rounded(4)
            .border_1()
            .border_color(edge.isProxy ? t.ansi5 : t.border)
            .bg(t.surface)
            .opacity(opacity)
            .flex()
            .items_center()
            .justify_center()
            .child(text(edge.label, selected ? t.accent : t.muted, 9).truncate()),
        );
      }
    }

    // Active connection preview curve
    if (!readOnly && this.drag?.kind === "connection" && this.connecting) {
      const source = this.model.getNode(this.connecting);
      if (source) {
        const a = screenPoint(port(source, "out", this.model.direction), this.model.viewport);
        const p = this.drag.point;
        const preview = PathBuilder.stroke(2)
          .move_to(a.x, a.y)
          .cubic_bezier_to(
            p.x,
            p.y,
            this.model.direction === "TB" ? a.x : a.x + 50,
            this.model.direction === "TB" ? a.y + 50 : a.y,
            this.model.direction === "TB" ? p.x : p.x - 50,
            this.model.direction === "TB" ? p.y - 50 : p.y,
          )
          .dash_array([5, 4]);
        paths.push(window.paint_path(preview.build(), t.accent).absolute().inset_0());
      }
    }

    // Marquee selection overlay
    let marqueeEl = null;
    if (this.drag?.kind === "marquee" && this.drag.moved) {
      const x = Math.min(this.drag.startLocal.x, this.drag.currentLocal.x);
      const y = Math.min(this.drag.startLocal.y, this.drag.currentLocal.y);
      const w = Math.abs(this.drag.currentLocal.x - this.drag.startLocal.x);
      const h = Math.abs(this.drag.currentLocal.y - this.drag.startLocal.y);
      marqueeEl = div()
        .id(`${this.id}-marquee`)
        .absolute()
        .left(x)
        .top(y)
        .w(w)
        .h(h)
        .rounded(4)
        .border_1()
        .border_color(t.accent)
        .bg(t.selection ?? t.accent)
        .opacity(0.24);
    }

    const canvas = div()
      .id(`${this.id}-canvas`)
      .relative()
      .w_full()
      .h(this.canvasHeight)
      .min_h(200)
      .overflow_hidden()
      .rounded(8)
      .border_1()
      .border_color(t.border)
      .bg(t.surface)
      .when(Boolean(this.focus), el => el.track_focus(this.focus))
      .tab_index(0)
      .focus(s => s.border_color(t.accent))
      .cursor_grab()
      .role("group")
      .accessibility_label(
        readOnly
          ? "Read-only flow graph canvas. Drag to pan, scroll to pan/zoom, click nodes to inspect."
          : "Interactive flow graph canvas. Drag nodes to move, corners to resize, Shift+drag to marquee select, F to fit.",
      )
      .on_size_change((size, eventCx) => {
        const z = settings().zoom;
        const measured = { width: size.width / z, height: size.height / z };
        if (measured.width > 0 && measured.height > 0) {
          this.containerWidth = measured.width;
          if (!equalJson(measured, this.model.size)) {
            this.model.setSize(measured);
            if (!this.fitted && this.model.nodes.length) this.fit(eventCx);
            else this.changed(eventCx);
          }
        }
      })
      .on_mouse_down("left", (e, eventCx) => this.canvasDown(e, eventCx))
      .on_mouse_down("middle", (e, eventCx) => this.startPan(e, eventCx))
      .on_window_mouse_move((e, eventCx) => this.dragMove(e, eventCx))
      .on_window_mouse_up("left", (e, eventCx) => this.dragEnd(e, eventCx))
      .on_window_mouse_up("middle", (e, eventCx) => this.dragEnd(e, eventCx))
      .on_mouse_down_out((_e, eventCx) => {
        if (this.drag) this.cancel(eventCx);
      })
      .on_key_down((e, eventCx) => this.key(e, eventCx))
      .on_scroll_wheel((e, eventCx) => {
        eventCx.stop_propagation();
        const z = settings().zoom;
        if (e.modifiers?.platform || e.modifiers?.control) {
          this.zoom(
            Math.exp(-e.delta.y * 0.003),
            eventCx,
            e.local_position
              ? { x: e.local_position.x / z, y: e.local_position.y / z }
              : undefined,
          );
        } else {
          this.model.panBy(e.delta.x / z, e.delta.y / z);
          this.changed(eventCx);
        }
      })
      .on_pinch((e, eventCx) => {
        eventCx.stop_propagation();
        const z = settings().zoom;
        this.zoom(
          1 + e.delta,
          eventCx,
          e.local_position
            ? { x: e.local_position.x / z, y: e.local_position.y / z }
            : undefined,
        );
      })
      // 1. Expanded group containers behind edges/nodes
      .children(vis.groups.map(g => this.groupContainerElement(g, t)))
      // 2. Grid + edges + connection preview
      .children(paths)
      // 3. Visible nodes & collapsed group proxy nodes
      .children(vis.nodes.map(n => this.nodeElement(n, t, highlight, searchSet)))
      // 4. Marquee overlay
      .when(Boolean(marqueeEl), el => el.child(marqueeEl))
      // 5. Empty state
      .when(!this.model.nodes.length, el =>
        el.child(
          div()
            .absolute()
            .inset_0()
            .p(20)
            .flex()
            .items_center()
            .justify_center()
            .child(
              EmptyState(`${this.id}-empty`, {
                icon: "branch",
                title: "No nodes in graph",
                description: readOnly
                  ? "This read-only graph has no nodes to display."
                  : "Add a node or import a JSON graph to begin.",
              }),
            ),
        ),
      )
      // 6. Minimap
      .when(this._isMinimapVisible(), el => el.child(this.miniMap(vis, t)))
      // 7. Bottom-left zoom & fit controls
      .child(
        h_flex()
          .absolute()
          .left(10)
          .bottom(10)
          .gap(3)
          .p(3)
          .rounded(6)
          .border_1()
          .border_color(t.border)
          .bg(t.background)
          .on_mouse_down("left", (_e, eventCx) => eventCx.stop_propagation())
          .child(chipButton(`${this.id}-zoom-out`, "−", (_e, eventCx) => this.zoom(1 / 1.2, eventCx), t))
          .child(chipButton(`${this.id}-zoom-in`, "+", (_e, eventCx) => this.zoom(1.2, eventCx), t))
          .child(chipButton(`${this.id}-fit`, "Fit", (_e, eventCx) => this.fit(eventCx), t))
          .child(text(`${Math.round(this.model.viewport.zoom * 100)}%`, t.muted, 10).px(4)),
      );

    const searchCount = this.model.searchMatchIds.length;
    const searchPos = searchCount ? `${this.model.searchCursor + 1}/${searchCount}` : "0";

    return v_flex()
      .id(this.id)
      .w_full()
      .min_w(0)
      .gap(10)
      // Header
      .child(
        h_flex()
          .w_full()
          .min_w(0)
          .flex_wrap()
          .items_center()
          .gap(7)
          .child(Icon("branch", 15, t.accent))
          .child(text(this.model.title, t.foreground, 14.5).font_semibold().truncate())
          .when(readOnly, el => el.child(Badge("Read-only", { variant: "neutral" })))
          .when(highlight.mode === "critical-path", el =>
            el.child(
              Badge(
                `Critical: ${highlight.totalWeight}${highlight.metric === "duration" ? "ms" : highlight.metric === "hops" ? " hops" : ""}`,
                { variant: "warning", dot: true },
              ),
            ),
          )
          .child(div().flex_1())
          .child(
            text(
              `${this.model.nodes.length} nodes · ${this.model.edges.length} edges${this.model.groups.length ? ` · ${this.model.groups.length} groups` : ""}`,
              t.muted,
              11,
            ).flex_none(),
          ),
      )
      // Search + View / Highlight Toolbar
      .when(this.showToolbar, el =>
        el
          .child(
            h_flex()
              .w_full()
              .min_w(0)
              .flex_wrap()
              .items_center()
              .gap(6)
              .child(
                h_flex()
                  .flex_1()
                  .min_w(180)
                  .items_center()
                  .gap(5)
                  .px(8)
                  .h(28)
                  .rounded(6)
                  .border_1()
                  .border_color(t.input)
                  .bg(t.background)
                  .child(Icon("search", 12, t.muted))
                  .child(
                    Input.new(this.searchInput)
                      .flex_1()
                      .min_w(0)
                      .bg(t.background)
                      .text_color(t.foreground)
                      .text_size(11.5),
                  )
                  .when(Boolean(this.model.searchQuery), inner =>
                    inner
                      .child(text(searchPos, searchCount ? t.foreground : t.dim, 10.5).flex_none())
                      .child(
                        IconButton(`${this.id}-search-prev`, {
                          icon: "left",
                          label: "Previous match",
                          size: "sm",
                          disabled: !searchCount,
                          onClick: (_e, eventCx) => this.focusPrevMatch(eventCx),
                        }),
                      )
                      .child(
                        IconButton(`${this.id}-search-next`, {
                          icon: "right",
                          label: "Next match",
                          size: "sm",
                          disabled: !searchCount,
                          onClick: (_e, eventCx) => this.focusNextMatch(eventCx),
                        }),
                      )
                      .child(
                        IconButton(`${this.id}-search-clear`, {
                          icon: "close",
                          label: "Clear search",
                          size: "sm",
                          onClick: (_e, eventCx) => this.clearSearch(eventCx),
                        }),
                      ),
                  ),
              )
              .child(
                chipButton(
                  `${this.id}-critical`,
                  "Critical path",
                  (_e, eventCx) => {
                    this.model.toggleCriticalPath();
                    this.changed(eventCx);
                  },
                  t,
                  { selected: highlight.mode === "critical-path", tone: "ansi3", icon: "activity" },
                ),
              )
              .child(
                chipButton(
                  `${this.id}-deps`,
                  "Dependencies",
                  (_e, eventCx) => {
                    this.model.toggleDependencyHighlight();
                    this.changed(eventCx);
                  },
                  t,
                  { selected: highlight.mode === "dependencies", tone: "ansi6", icon: "inspect" },
                ),
              )
              .child(
                chipButton(
                  `${this.id}-map`,
                  "Minimap",
                  (_e, eventCx) => {
                    this.minimapPreference = !this._isMinimapVisible();
                    this.minimap = this.minimapPreference;
                    this.changed(eventCx);
                  },
                  t,
                  { selected: this._isMinimapVisible() },
                ),
              ),
          )
          // Edit Toolbar (hidden in read-only mode)
          .when(!readOnly, editRow =>
            editRow.child(
              h_flex()
                .w_full()
                .min_w(0)
                .flex_wrap()
                .items_center()
                .gap(4)
                .children(
                  NODE_TYPES.map(type =>
                    chipButton(
                      `${this.id}-add-${type}`,
                      `+ ${titleCase(type)}`,
                      (_e, eventCx) => this.addNode(type, eventCx),
                      t,
                    ),
                  ),
                )
                .child(
                  chipButton(
                    `${this.id}-layout-lr`,
                    "Layout LR",
                    (_e, eventCx) => this.applyAutoLayout("LR", eventCx),
                    t,
                    { selected: this.model.direction === "LR" && this.model.layoutMode === "layered" },
                  ),
                )
                .child(
                  chipButton(
                    `${this.id}-layout-tb`,
                    "Layout TB",
                    (_e, eventCx) => this.applyAutoLayout("TB", eventCx),
                    t,
                    { selected: this.model.direction === "TB" && this.model.layoutMode === "hierarchical" },
                  ),
                )
                .child(
                  chipButton(`${this.id}-undo`, "Undo", (_e, eventCx) => this.undo(eventCx), t, {
                    disabled: !this.model.history.length,
                    icon: "undo",
                  }),
                )
                .child(
                  chipButton(`${this.id}-redo`, "Redo", (_e, eventCx) => this.redo(eventCx), t, {
                    disabled: !this.model.redoStack.length,
                  }),
                )
                .child(
                  chipButton(
                    `${this.id}-snap`,
                    "Snap",
                    (_e, eventCx) => {
                      this.model.snap = !this.model.snap;
                      this.changed(eventCx);
                    },
                    t,
                    { selected: this.model.snap },
                  ),
                )
                .child(
                  chipButton(
                    `${this.id}-pan`,
                    this.panMode ? "Panning" : "Pan",
                    (_e, eventCx) => {
                      this.panMode = !this.panMode;
                      this.changed(eventCx);
                    },
                    t,
                    { selected: this.panMode, tone: "ansi3" },
                  ),
                ),
            ),
          )
          // Group collapse/expand strip (when graph has groups)
          .when(this.model.groups.length > 0, grpRow =>
            grpRow.child(
              h_flex()
                .w_full()
                .min_w(0)
                .flex_wrap()
                .items_center()
                .gap(4)
                .child(text("Groups:", t.dim, 11))
                .children(
                  this.model.groups.map(g =>
                    chipButton(
                      `${this.id}-grp-toggle-${g.id}`,
                      `${g.label} (${g.collapsed ? "collapsed" : "open"})`,
                      (_e, eventCx) => this.toggleGroup(g.id, eventCx),
                      t,
                      {
                        selected: !g.collapsed,
                        tone: "ansi5",
                        icon: g.collapsed ? "chevron-right" : "chevron-down",
                      },
                    ),
                  ),
                ),
            ),
          ),
      )
      // Canvas
      .child(canvas)
      // Status notice
      .child(text(this.model.notice, t.muted, 11))
      // Inspector
      .when(this.showInspector, el => el.child(this.inspector(t)));
  }

  close() {
    scopeUI(
      `flow.${this.id}`,
      { mounted: false, visible: false },
      { expose: this.expose, scope: this.scope },
    );
    this.focus?.release();
    this.searchInput?.release();
    this.labelInput?.release();
  }
}

/** Native GPUI View wrapper for `FlowGraphController`. */
export class FlowGraph extends View {
  init(props, cx) {
    this.controller = new FlowGraphController();
    this.controller.init(props, cx);
  }
  update(props) {
    this.controller?.update(props);
  }
  render(cx) {
    return this.controller.render(cx);
  }
  close() {
    this.controller?.close();
  }
}

export default FlowGraph;
