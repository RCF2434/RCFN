import { useLayoutEffect, useRef } from 'react';

// 讓位：畫面上的移動用 ease-in-out（同 tokens.css 的 --ease-in-out）
const SHIFT = { duration: 200, easing: 'cubic-bezier(0.77, 0, 0.175, 1)' };
// 放開後歸位：同 tokens.css 的 --ease
const SETTLE = { duration: 200, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' };
// 拖出清單範圍時只跟著走兩成，像橡皮筋一樣有阻力，而不是撞牆停住
const ELASTIC = 0.2;

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** 元素目前的位移（含 inline transform 與進行中的讓位動畫） */
function currentTranslate(el) {
  const t = getComputedStyle(el).transform;
  if (!t || t === 'none') return { x: 0, y: 0 };
  const m = new DOMMatrixReadOnly(t);
  return { x: m.m41, y: m.m42 };
}

/** 超出 [min, max] 的部分只走 ELASTIC 倍 */
function elastic(pos, size, min, max) {
  if (pos < min) return min - (min - pos) * ELASTIC;
  if (pos + size > max) return max - size + (pos + size - max) * ELASTIC;
  return pos;
}

/**
 * 拖曳排序的動效（排序規則仍由元件決定，這裡只管看起來的樣子）：
 * - 被拖的項目直接寫 transform 跟著指標 1:1 走，拖出清單範圍時有阻力
 * - 其他項目換位時從原本看得到的位置平移過去（FLIP），中途再換位會接著走
 * - 鍵盤排序沒有呼叫 capture()，所以不會有動畫
 * listRef：清單容器；itemSelector：每個項目的選擇器；orderKey：代表目前順序的字串，換位時要跟著變
 * axis：'y' 只能上下移動（直的清單）；'both' 可以任意方向（會換行的標籤）
 */
export function useSortableMotion(listRef, itemSelector, orderKey, { axis = 'both' } = {}) {
  const snapshot = useRef(null); // Map<Element, DOMRect>：換位前每個項目看得到的位置
  const drag = useRef(null); // { el, grabX, grabY, x, y, dx, dy }

  /** 項目沒有任何位移時的位置；判斷換位要用這個，才不會被讓位中的動畫影響 */
  const layoutRect = (el) => {
    const r = el.getBoundingClientRect();
    const t = currentTranslate(el);
    return new DOMRect(r.left - t.x, r.top - t.y, r.width, r.height);
  };

  /** 讓被拖的項目停在指標抓住的位置 */
  const place = () => {
    const d = drag.current;
    if (!d) return;
    const base = layoutRect(d.el);
    const bounds = listRef.current?.getBoundingClientRect();
    let left = d.x - d.grabX;
    let top = d.y - d.grabY;
    if (bounds) {
      left = elastic(left, base.width, bounds.left, bounds.right);
      top = elastic(top, base.height, bounds.top, bounds.bottom);
    }
    d.dx = axis === 'y' ? 0 : left - base.left;
    d.dy = top - base.top;
    d.el.style.transform = `translate(${d.dx}px, ${d.dy}px)`;
  };

  /** 開始拖曳：point 是指標按下時的座標（{ clientX, clientY }） */
  const start = (el, point) => {
    // 項目可能還在歸位或讓位的途中：從它現在看得到的位置接著拖，不要先跳回格子
    const visual = el.getBoundingClientRect();
    const t = currentTranslate(el);
    el.getAnimations().forEach((a) => a.cancel());
    el.style.transform = t.x || t.y ? `translate(${t.x}px, ${t.y}px)` : '';
    drag.current = {
      el,
      grabX: point.clientX - visual.left,
      grabY: point.clientY - visual.top,
      x: point.clientX,
      y: point.clientY,
      dx: t.x,
      dy: t.y,
    };
  };

  /** 指標移動：先呼叫這個，再判斷要不要換位 */
  const follow = (event) => {
    const d = drag.current;
    if (!d) return;
    d.x = event.clientX;
    d.y = event.clientY;
    place();
  };

  /** 換位（呼叫 move）之前呼叫：記下每個項目目前看得到的位置（含進行中的平移） */
  const capture = () => {
    const items = listRef.current?.querySelectorAll(itemSelector) ?? [];
    snapshot.current = new Map([...items].map((el) => [el, el.getBoundingClientRect()]));
  };

  /** 放開（或瀏覽器取消拖曳）：被拖的項目平移回格子 */
  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    d.el.style.transform = '';
    if (reducedMotion() || (!d.dx && !d.dy)) return;
    d.el.animate([{ transform: `translate(${d.dx}px, ${d.dy}px)` }, { transform: 'none' }], SETTLE);
  };

  // 順序改變後（DOM 已更新、還沒繪製）：被拖的項目回到指標下方，其他項目從舊位置平移過來
  useLayoutEffect(() => {
    const before = snapshot.current;
    snapshot.current = null;
    place();
    if (!before || reducedMotion()) return;
    for (const [el, old] of before) {
      if (!el.isConnected || el === drag.current?.el) continue;
      el.getAnimations().forEach((a) => a.cancel());
      const now = el.getBoundingClientRect();
      const dx = old.left - now.left;
      const dy = old.top - now.top;
      if (!dx && !dy) continue;
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], SHIFT);
    }
    // place 只讀 ref，相依只需要 orderKey
  }, [orderKey]);

  return { start, follow, capture, end, layoutRect };
}
