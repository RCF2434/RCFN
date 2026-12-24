import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

const fullscreenElement = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;

// 這次載入頁面的識別碼：重新整理後，瀏覽紀錄裡留下的全螢幕標記對不上，就不會一打開就是全螢幕
const LOAD_ID = Math.random().toString(36).slice(2);

/**
 * 讓整個播放器容器（影片 + 字幕 + 工具列）進入全螢幕。
 * iPhone Safari 不支援對 div 呼叫 requestFullscreen，改用 CSS 鋪滿視窗（pseudo）。
 * pseudo 全螢幕會在瀏覽紀錄多加一筆（同網址，state 帶標記），
 * 所以 iPhone 從左邊緣右滑「上一頁」、Android 按返回鍵都是離開全螢幕，而不是離開影片頁。
 */
export function useFullscreen(ref) {
  const [native, setNative] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const pseudo = location.state?.pseudoFs === LOAD_ID;

  const enterPseudo = useCallback(() => {
    navigate(
      { pathname: location.pathname, search: location.search, hash: location.hash },
      { state: { ...location.state, pseudoFs: LOAD_ID } },
    );
  }, [navigate, location]);

  // 退回進入全螢幕前的那筆紀錄，和右滑上一頁走同一條路
  const exitPseudo = useCallback(() => navigate(-1), [navigate]);

  useEffect(() => {
    const onChange = () => setNative(fullscreenElement() === ref.current && ref.current !== null);
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
    };
  }, [ref]);

  useEffect(() => {
    if (!pseudo) return undefined;
    const onKey = (event) => event.key === 'Escape' && exitPseudo();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [pseudo, exitPseudo]);

  const toggle = useCallback(() => {
    if (pseudo) {
      exitPseudo();
      return;
    }
    if (fullscreenElement()) {
      (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document);
      return;
    }
    const el = ref.current;
    if (!el) return;
    const request = el.requestFullscreen ?? el.webkitRequestFullscreen;
    if (!request) {
      enterPseudo();
      return;
    }
    try {
      request.call(el)?.catch?.(() => enterPseudo());
    } catch {
      enterPseudo();
    }
  }, [pseudo, ref, enterPseudo, exitPseudo]);

  return { active: native || pseudo, pseudo, toggle };
}
