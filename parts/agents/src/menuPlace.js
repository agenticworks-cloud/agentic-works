'use strict';
// Where a list (a menu) opens, and where the list beside one of its rows goes (notes 212 and 221): the numbers alone,
// with no page in them. The page's script runs these two functions as they are written here (webview.js puts their
// source in it, with MENU), so each reads MENU and its own arguments, and nothing else of this file.

/**
 * 8 kept from the view's edges; 4 between a row and the list beside it; 190, the least such a list is made (the CSS's
 * min-width).
 */
const MENU = { edge: 8, gap: 4, least: 190 };

/**
 * The left edge of a list `width` wide that opens at `anchor` (its pill's left edge) in a view `view` wide: at its
 * anchor, kept inside the view. With `sub`, a list some of whose rows open one beside it (›): where neither side would
 * have room for one of the least width, it opens left of its anchor, by just what gives that room at its right (Sean,
 * 2026-12-22: "when the model chooser does not have enough space to the right, it does not show up the effort level").
 * Not in a view too narrow for the two side by side (the sidebar): there its rows open theirs in its place.
 */
function listLeft({ anchor, width, view, sub }) {
  const { edge, gap, least } = MENU;
  const at = Math.max(edge, Math.min(anchor, view - width - edge));
  if (!sub) return at;
  if (view - edge - (at + width + gap) >= least || at - gap - edge >= least) return at;
  const to = view - edge - least - gap - width;
  return to >= edge ? to : at;
}

/**
 * Where the list a row opens goes: beside the row, which is from `left` to `right` in a view `view` wide, the list
 * `width` wide as it draws itself. At the row's right, else at its left, at that width ({ left, width: null }). Where
 * it fits at neither, at the side with more room and as wide as the room, when that is the least width or more
 * ({ left, width }). Null where neither side has that: the page draws it in the list's place, or not at all for a
 * mouse passing over.
 *
 * With `away` ('left' or 'right'), a row of a list that itself opened beside another, at that side of it: there or null,
 * as at the other side it would cover that other list, whose rows are to stay in the pointer's reach.
 */
function besideRow({ left, right, width, view, away }) {
  const { edge, gap, least } = MENU;
  const room = { right: view - edge - (right + gap), left: left - gap - edge };
  const side = away || (room.right >= Math.min(width, room.left) ? 'right' : 'left');
  if (room[side] < Math.min(width, least)) return null;
  const w = Math.min(width, room[side]);
  return { left: side === 'right' ? right + gap : left - gap - w, width: w < width ? w : null };
}

module.exports = { MENU, listLeft, besideRow };
