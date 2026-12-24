/**
 * 說明文字裡的超連結：沿用 Markdown 的 [文字](連結) 寫法。
 * - 連結文字裡可以有成對的 []，例如 [今天天氣好[真的]](https://…)，和 Markdown 一樣
 * - 不成對的括號寫成 \[、\]，例如 [今天天氣好\]真的](https://…)；
 *   跳脫的括號不算連結語法，顯示時去掉反斜線（連結外面也一樣）
 * - 連結只接受 http／https（沒寫協定會補上 https://）；不合法的就原樣當成文字
 * - 不支援其他 Markdown 語法，也不會把裸網址自動變成連結
 */
import { normalizeNoteUrl } from './notes.js';

// 緊接在 ] 後面的 (網址)；sticky，只從指定位置比對
const HREF_RE = /\(([^()\s]+)\)/y;

/** 前面緊接反斜線的 [ ] 是跳脫的，當成一般文字 */
const isEscaped = (source, i) => i > 0 && source[i - 1] === '\\';

/** 顯示用：\[ \] 去掉反斜線 */
const unescapeBrackets = (s) => s.replace(/\\([[\]])/g, '$1');

/** 從 from 開始找下一個沒被跳脫的 [，找不到回傳 -1 */
function nextOpen(source, from) {
  let i = source.indexOf('[', from);
  while (i !== -1 && isEscaped(source, i)) i = source.indexOf('[', i + 1);
  return i;
}

/**
 * 從 open（某個 [ 的位置）往後找跟它配對的 ]：中間的 [ ] 要成對（跳脫的不算），不跨行。
 * 找不到回傳 -1。
 */
function matchingBracket(source, open) {
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '\n') return -1;
    if ((ch !== '[' && ch !== ']') || isEscaped(source, i)) continue;
    if (ch === '[') depth += 1;
    else if (--depth === 0) return i;
  }
  return -1;
}

/**
 * 拆成文字與連結片段：[{ type: 'text', text } | { type: 'link', text, href }]
 * @param {string} text
 */
export function parseLinks(text) {
  const source = String(text ?? '');
  const parts = [];
  let last = 0;
  const pushText = (end) => {
    if (end > last) parts.push({ type: 'text', text: unescapeBrackets(source.slice(last, end)) });
  };
  for (let open = nextOpen(source, 0); open !== -1; ) {
    let next = open + 1;
    const close = matchingBracket(source, open);
    if (close > open + 1) {
      HREF_RE.lastIndex = close + 1;
      const m = HREF_RE.exec(source);
      const href = m && normalizeNoteUrl(m[1]);
      // 不合法的網址：整段留在文字裡，從下一個字繼續找
      if (href) {
        pushText(open);
        parts.push({ type: 'link', text: unescapeBrackets(source.slice(open + 1, close)), href });
        last = next = HREF_RE.lastIndex;
      }
    }
    open = nextOpen(source, next);
  }
  pushText(source.length);
  return parts;
}

/** 純文字版：[文字](連結) 只留下「文字」（卡片摘要、搜尋用） */
export function stripLinks(text) {
  return parseLinks(text)
    .map((part) => part.text)
    .join('');
}
