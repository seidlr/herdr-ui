import { View, div } from "gpui-kit";
import { Button, h_flex } from "gpui-base";
import { checking, closeOverlay, layout, props, run, theme } from "herdr";
import config from "./config.js";

function node(tree, id) {
  if (tree?.id === id) return tree;
  for (const child of tree?.children ?? []) { const found = node(child, id); if (found) return found; }
  return null;
}

export default class GalleryLauncher extends View {
  init(_props, cx) {
    if (checking() || props()?.navigation || !config.layout) return;
    const overlay = props()?.overlay;
    cx.spawn(async cx => {
      run("layout.switch", { name: config.layout });
      for (let i = 0; i < 30 && !node(layout(), config.galleryId); i++) await cx.sleep(100);
      if (node(layout(), config.galleryId)) {
        run("layout.select", { stack: config.stackId, child: config.galleryId });
        run("layout.show", { id: config.panelId });
        if (overlay) closeOverlay(overlay);
      }
      cx.notify();
    });
  }
  render() {
    const t = theme();
    if (!config.layout) return div().p(14).text_color(t.foreground).child("Run herdr-ui open from your terminal to finish opening the gallery.");
    if (!props()?.navigation) return div().p(14).text_color(t.muted).child("Opening Herdr UI…");
    const button = (id, label, action) => Button.new(id).h(28).px(8).rounded(6).text_size(12).text_color(t.foreground)
      .hover(el => el.bg(t.hover)).focus(el => el.border_1().border_color(t.accent)).accessibility_label(label).on_click(action).child(label);
    return h_flex().size_full().px(8).gap(4).items_center().bg(t.surface)
      .child(button("gallery-show", "Herdr UI", () => run("layout.select", { stack: config.stackId, child: config.galleryId })))
      .when(Boolean(config.previousChild), row => row.child(button("gallery-back", "Back to panel", () => run("layout.select", { stack: config.stackId, child: config.previousChild }))))
      .child(div().flex_1())
      .child(button("gallery-hide", "Hide", () => run("layout.hide", { id: config.panelId })));
  }
}
