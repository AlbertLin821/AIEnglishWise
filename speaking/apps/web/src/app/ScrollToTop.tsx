import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';

/** 在畫面繪製前歸零捲動，避免短暫顯示上一頁的捲動位置。 */
export function ScrollToTop() {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);

  return null;
}
