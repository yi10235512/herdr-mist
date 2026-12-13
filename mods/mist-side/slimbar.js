// mist: a scroll indicator for the sidebar lists, in place of the stock scrollbar.
// A translucent pill as wide as the stock thumb, with round ends, inset from the card's
// edge; it fades in while the pointer is over the list and for a moment after a scroll,
// and only when the list overflows. It only indicates: the list scrolls with the wheel
// or trackpad as before.
// Rows near an edge with more list beyond it fade out, so a row cut by the edge reads
// as continuing rather than sliced. GPUI has no mask and the card is translucent over a
// gradient, so the fade is each row's own opacity, not an overlay.
import { div } from "gpui-kit";
import { v_flex, ScrollHandle } from "gpui-base";
import { settings } from "herdr";

const INSET = 4;      // gap above and below the pill, px
const MIN_THUMB = 20; // shortest pill, px
const LINGER = 900;   // how long it stays after a scroll, ms
const WIDTH = 6;      // the stock thumb's width, px
const SHOWN = 0.55;   // opacity while shown
const FADE = { duration: 180, easing: "ease-out" }; // native, no redraws from here
const EDGE = 44;      // rows whose middle is this close to a clipped edge fade, px
const FAINTEST = 0.12; // opacity of a row whose middle sits on the edge

export class SlimBar {
  constructor() {
    this.handle = ScrollHandle.new();
    this.hovered = false;
    this.until = 0;
    this.hide = null;
    this.heights = [];
  }

  // Scroll from code so row `index` is in view and clear of the faded edges, then render again
  // once it has run: the rows' fades are worked out from the last layout's offset, and nothing
  // else would redraw. scroll_to_item can only bring a whole row to an edge, so a row near an
  // edge brings its neighbour (the one above, or its group header, or the one below) instead,
  // which leaves it a row in. A row already well inside stays put.
  reveal(index, cx) {
    const h = this.handle;
    const view = h.viewport_size().height, y = h.offset().y, last = this.heights.length - 1;
    let top = 0;
    for (let i = 0; i < index; i++) top += this.heights[i] ?? 0;
    const bottom = top + (this.heights[index] ?? 0);
    let target = index;
    if (top < y + EDGE) target = Math.max(0, index - 1);
    else if (bottom > y + view - EDGE) target = Math.min(last, index + 1);
    else return;
    h.scroll_to_item(target);
    cx.timer.after(16, cx => cx.notify());
    cx.timer.after(120, cx => cx.notify());
  }

  // The offset a wheel event moves shows after the next layout: render again then,
  // and once more when the pill should fade.
  scrolled(cx) {
    this.until = Date.now() + LINGER;
    cx.notify();
    cx.timer.after(16, cx => cx.notify());
    this.hide?.cancel();
    this.hide = cx.timer.after(LINGER + 20, cx => { this.hide = null; cx.notify(); });
  }

  thumb(t) {
    const h = this.handle;
    const view = h.viewport_size().height, content = h.content_size().height;
    if (!(content > view + 1) || view <= 2 * INSET) return null;
    const track = view - 2 * INSET;
    const length = Math.max(MIN_THUMB, Math.min(track, track * view / content));
    const at = Math.min(1, Math.max(0, h.offset().y / (content - view)));
    const shown = this.hovered || Date.now() < this.until;
    // Always drawn while the list overflows, so the opacity change can transition.
    return div().id(`${this.id}-thumb`).absolute().right(3).top(INSET + (track - length) * at)
      .w(WIDTH).h(length).rounded(WIDTH / 2).bg(t.dim)
      .opacity(shown ? SHOWN : 0).transition("opacity", FADE);
  }

  // Each row in a box that knows its height and fades by where it sits in the viewport.
  // The boxes are the list's direct children, one per row, so scroll_to_item indexes hold.
  fadeRows(id, children) {
    const h = this.handle;
    const view = h.viewport_size().height, content = h.content_size().height;
    // A list that fits can still move a pixel or two under a trackpad scroll: only a
    // list that overflows fades, and only by where it can actually be.
    const room = content - view;
    const overflow = room > 1;
    const y = Math.min(Math.max(h.offset().y, 0), Math.max(room, 0));
    const above = overflow && y > 0.5, below = overflow && y < room - 0.5;
    const zoom = settings()?.zoom || 1;
    let top = 0;
    return children.map((child, i) => {
      const height = this.heights[i];
      let opacity = 1;
      if (height && (above || below)) {
        const middle = top - y + height / 2;
        if (above) opacity = Math.min(opacity, middle / EDGE);
        if (below) opacity = Math.min(opacity, (view - middle) / EDGE);
        opacity = Math.max(FAINTEST, Math.min(1, opacity));
      }
      top += height ?? 0;
      return v_flex().id(`${id}-row-${i}`).flex_none()
        .on_size_change(({ height }, cx) => {
          const px = height / zoom; // size events are window px, offsets logical
          if (Math.abs((this.heights[i] ?? -1) - px) < 0.5) return;
          this.heights[i] = px;
          cx.notify();
        })
        .opacity(opacity).child(child);
    });
  }

  // `area` is the list itself (with its id); this makes it scroll, fades its `rows` at
  // the clipped edges and lays the pill over it.
  wrap(t, id, area, rows) {
    this.id = id;
    this.heights.length = rows.length;
    const pill = this.thumb(t);
    return div().id(`${id}-slim`).relative().flex_1().min_h(0)
      // Sizes are known only after layout: render again then, or a list that loads
      // overflowing has no pill until something else redraws it.
      .on_size_change((_size, cx) => cx.notify())
      .on_hover((over, cx) => { this.hovered = over; cx.notify(); })
      .on_scroll_wheel((_e, cx) => this.scrolled(cx))
      .child(area.size_full().overflow_y_scroll().track_scroll(this.handle).children(this.fadeRows(id, rows)))
      .when(Boolean(pill), el => el.child(pill));
  }
}
