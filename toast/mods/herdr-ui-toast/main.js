// Herdr UI notification renderer (herdr-ui-toast). The shipped toast mod stays intact.
import { View, div, svg, image } from "gpui-kit";
import { Button, h_flex, v_flex } from "gpui-base";
import { props, closeOverlay, run, theme } from "herdr";
const LEVEL = { info: { color: "ansi4", name: "Info" }, success: { color: "ansi2", name: "Success" }, warning: { color: "ansi3", name: "Warning" }, error: { color: "ansi1", name: "Error" } };
export default class Toast extends View {
  render(cx) {
    const p = props() ?? {}, t = theme(), level = LEVEL[p.level] ? p.level : "info", status = LEVEL[level], color = t[status.color];
    const login = /^([a-z0-9][a-z0-9_.-]{0,31}) needs login; run hc machine login \1$/.exec(p.body ?? "");
    const command = login ? `hc machine login ${login[1]}` : null;
    const dismiss = (_e, cx) => { cx.stop_propagation(); closeOverlay(p.overlay); };
    const content = v_flex().flex_1().min_w(0).gap(5)
      .child(h_flex().gap(7).items_center()
        .child(div().text_size(11).font_semibold().text_color(color).flex_none().child(status.name))
        .child(div().text_size(13).font_semibold().text_color(t.foreground).flex_1().min_w(0).truncate().tooltip(p.title ?? "").child(login ? `${login[1]} needs a login` : p.title ?? "")))
      .when(Boolean(p.body) && !command, el => el.child(div().text_size(12).text_color(t.muted).truncate().tooltip(p.body).child(p.body)))
      .when(Boolean(command), el => el.child(Button.new("toast-login-copy").h(20).px(6).rounded(4).text_size(11).text_color(t.foreground).bg(t.raised).hover(s => s.bg(t.hover)).focus(s => s.border_1().border_color(color))
        .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(command); this.copied = true; cx.notify(); }).tooltip(command).child(this.copied ? "Copied" : "Copy login command")));
    return h_flex().id("herdr-ui-toast").w_full().when(p.fitHeight, el => el.min_h(70).flex_none()).when(!p.fitHeight, el => el.h_full())
      .px(14).py(12).gap(12).items_center().rounded(9).border_1().border_color(color).bg(t.popover)
      .role(level === "error" || level === "warning" ? "alert" : "status").accessibility_label(`${status.name}: ${p.title ?? ""}. ${p.body ?? ""}`)
      .on_key_down((e, cx) => { if (e.key === "escape") dismiss(e, cx); })
      .when(Boolean(p.action?.name), el => el.cursor_pointer().hover(s => s.bg(t.hover)))
      .on_click((_e, cx) => { cx.stop_propagation(); if (p.action?.name) { run(p.action.name, p.action.args ?? {}); closeOverlay(p.overlay); } })
      .child(div().size(30).flex_none().rounded(7).bg(t.raised).flex().items_center().justify_center()
        .child(p.icon ? image(p.icon).size(18) : svg(`mods/herdr-ui-toast/${level}.svg`).size(18).text_color(color)))
      .child(content)
      .child(Button.new("toast-dismiss").size(24).flex_none().rounded(4).text_color(t.muted).hover(s => s.bg(t.hover).text_color(t.foreground)).focus(s => s.border_1().border_color(color))
        .accessibility_label(`Dismiss ${status.name.toLowerCase()} notification`).on_click(dismiss).child(svg("mods/herdr-ui-toast/close.svg").size(13)));
  }
}
