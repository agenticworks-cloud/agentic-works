'use strict';
// Where a list (a menu) opens, and where the list beside one of its rows goes (src/menuPlace.js; notes 212 and 221):
// the numbers alone. The page's part, which lays these out, is in test/page.test.js.
const assert = require('assert');
const { MENU, listLeft, besideRow } = require('../src/menuPlace');

// 8 kept from the view's edges, 4 between a row and the list beside it, and 190, the least a list is wide
assert.deepStrictEqual(MENU, { edge: 8, gap: 4, least: 190 });

// ---- a list with nothing to open beside it: at its anchor, kept inside the view
const plain = (anchor, width, view) => listLeft({ anchor, width, view, sub: false });
assert.strictEqual(plain(128, 340, 605), 128);
assert.strictEqual(plain(400, 340, 605), 257, 'its right edge 8 from the view\'s');
assert.strictEqual(plain(2, 340, 605), 8, 'its left edge 8 from the view\'s');
assert.strictEqual(plain(128, 340, 300), 8, 'wider than the view: from the left');
assert.strictEqual(plain(128, 340, 549), 128);

// ---- a list some of whose rows open one beside it (›)
const left = (anchor, width, view) => listLeft({ anchor, width, view, sub: true });
// room for one of 190 at its right already (a wide tab), or at its left: where it would be anyway
assert.strictEqual(left(128, 340, 1000), 128);
assert.strictEqual(left(128, 340, 670), 128, 'exactly 190 at its right');
assert.strictEqual(left(400, 340, 605), 257, 'at the view\'s right edge: 245 at its left');
assert.strictEqual(left(202, 340, 605), 202, 'exactly 190 at its left');
// room at neither side, in a view wide enough for the two side by side: left of its anchor, by just what gives 190 at
// its right
assert.strictEqual(left(128, 340, 605), 63, 'a tab 605 wide, the pill 128 from its left (Sean, 2026-12-22)');
assert.strictEqual(left(128, 340, 669), 127, 'one short at its right: one to the left');
assert.strictEqual(left(201, 340, 605), 63, 'one short at its left: left all the same, for a list at its right');
assert.strictEqual(left(128, 340, 550), 8, 'the narrowest view for the two: the list at its left edge');
assert.strictEqual(left(165, 350, 653), 101);
// a view too narrow for the two (the sidebar): where it would be anyway; its rows open theirs in its place
assert.strictEqual(left(128, 340, 549), 128);
assert.strictEqual(left(8, 284, 300), 8);
assert.strictEqual(left(128, 340, 300), 8);

// ---- the list a row opens: at the row's right at its own width, else at its left
const beside = (rowLeft, rowRight, width, view) => besideRow({ left: rowLeft, right: rowRight, width, view });
assert.deepStrictEqual(beside(133, 463, 269, 1000), { left: 467, width: null });
assert.deepStrictEqual(beside(133, 463, 269, 744), { left: 467, width: null }, 'exactly its width at the right');
assert.deepStrictEqual(beside(400, 730, 269, 760), { left: 127, width: null }, 'no room at the right: at the left');
assert.deepStrictEqual(beside(285, 615, 269, 896), { left: 619, width: null }, 'room at both: the right');
assert.deepStrictEqual(beside(285, 615, 269, 895), { left: 12, width: null }, 'one short at the right: the left, at its own width, though the right has 268');
assert.deepStrictEqual(beside(0, 0, 0, 1024), { left: 4, width: null }, 'a page with no layout (the page\'s tests): at the right');
assert.deepStrictEqual(beside(133, 463, 100, 605), { left: 467, width: null }, 'narrower than 190 itself: it fits in the 130 there');

// ---- at neither side at its own width: at the side with more room and as wide as the room, when that is 190 or more
assert.deepStrictEqual(beside(68, 398, 269, 605), { left: 402, width: 195 }, 'the tab 605 wide, its list moved: 195 at the right');
assert.deepStrictEqual(beside(262, 592, 269, 605), { left: 8, width: 250 }, 'more room at the left: from the view\'s left edge to the row');
assert.deepStrictEqual(beside(206, 395, 269, 601), { left: 399, width: 194 }, 'the same room at both: the right');
assert.deepStrictEqual(beside(133, 463, 269, 665), { left: 467, width: 190 }, 'exactly 190');

// ---- under 190 at both: none beside it (the page draws it in the list's place, or not at all for a mouse passing over)
assert.strictEqual(beside(133, 463, 269, 664), null, 'one short of 190');
assert.strictEqual(beside(133, 463, 269, 605), null, 'the tab 605 wide, its list at its pill: what it did until 2026-12-22');
assert.strictEqual(beside(8, 250, 269, 258), null, 'the sidebar');
assert.strictEqual(beside(8, 250, 0, 258), null, 'the sidebar, in a page with no layout');

// ---- a row of a list that itself opened beside another (a model's efforts, in the lists of profiles): at the side away
// from that other list, or nowhere: never over it, however much room there is at that side
const second = (away, rowLeft, rowRight, width, view) => besideRow({ left: rowLeft, right: rowRight, width, view, away });
assert.deepStrictEqual(second('right', 289, 629, 269, 910), { left: 633, width: null }, 'exactly its width at the side away');
assert.deepStrictEqual(second('right', 289, 629, 269, 909), { left: 633, width: 268 }, 'one short: as wide as the room there, though all of it fits over the other list');
assert.deepStrictEqual(second('right', 289, 629, 269, 831), { left: 633, width: 190 }, 'exactly 190 there');
assert.strictEqual(second('right', 289, 629, 269, 830), null, 'one short of 190: none, though all of it fits over the other list');
assert.strictEqual(second('right', 262, 592, 269, 605), null);
assert.deepStrictEqual(second('left', 281, 621, 269, 1000), { left: 8, width: null }, 'the other list at the right: the left');
assert.deepStrictEqual(second('left', 245, 585, 269, 840), { left: 8, width: 233 }, 'as wide as the room there, though the right has more');
assert.deepStrictEqual(second('left', 202, 542, 269, 1000), { left: 8, width: 190 });
assert.strictEqual(second('left', 201, 541, 269, 1000), null, 'one short of 190: none, though all of it fits at the right');

// ---- the two together, over many views, anchors and widths: the list stays inside the view and never goes right of
// where it would be; in a view wide enough for it and one of 190 side by side, a row of it has room for the list it
// opens, whatever that list's own width; and a list beside a row is inside the view, clear of the row, and at the side
// away from the other list where there is one
for (let view = 200; view <= 1100; view += 7) {
  for (const width of [200, 262, 340, 350]) {
    for (let anchor = 0; anchor <= view; anchor += 23) {
      const where = `anchor ${anchor}, width ${width}, view ${view}`;
      const base = plain(anchor, width, view), at = left(anchor, width, view), both = view >= 8 + width + 4 + 190 + 8;
      assert.ok(at <= base, 'never right of where it would be: ' + where);
      if (width + 16 <= view) assert.ok(at >= 8 && at + width <= view - 8, 'inside the view: ' + where);
      for (const inset of [0, 5]) {
        for (const own of [200, 269, 350]) for (const away of [undefined, 'left', 'right']) {
          const row = { left: at + inset, right: at + width - inset }, got = besideRow({ ...row, width: own, view, away });
          if (both && !away) assert.ok(got, 'room beside it: ' + where);
          if (!got) continue;
          const w = got.width === null ? own : got.width;
          assert.ok(w <= own && w >= 190, 'never wider than its own width, nor under 190: ' + where);
          assert.ok(got.left >= 8 && got.left + w <= view - 8, 'the list beside it inside the view: ' + where);
          const sides = { right: got.left === row.right + 4, left: got.left + w === row.left - 4 };
          assert.ok(away ? sides[away] : sides.right || sides.left, 'against its row, never at the other list\'s side: ' + where);
        }
      }
    }
  }
}

console.log('MENU PLACE OK');
