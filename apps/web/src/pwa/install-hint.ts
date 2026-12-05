// Install hint (FE-UI-01): only a phone browser that has not installed the app gets the banner. Desktop users
// find the same steps in the sidebar's "Cách cài ứng dụng" note.
const DISMISSED_KEY = 'sa.installHint.dismissed';

export const INSTALL_STEPS =
  'iPhone/iPad: mở bằng Safari → Chia sẻ → Thêm vào Màn hình chính. Android: mở menu Chrome → Cài đặt ứng dụng hoặc Thêm vào Màn hình chính. Nếu chưa cài được, tiếp tục dùng trình duyệt.';

export const DESKTOP_INSTALL_STEPS =
  'Máy tính: trên Chrome hoặc Edge, bấm biểu tượng cài đặt ở cuối thanh địa chỉ rồi chọn Cài đặt.';

export function isStandalone(): boolean {
  const ios = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const media =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  return ios || media;
}

export function isMobileBrowser(): boolean {
  const ua = navigator.userAgent;
  // iPadOS reports a desktop Safari user agent; touch points tell it apart from a Mac.
  return (
    /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  );
}

export function wasDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function rememberDismissed(): void {
  try {
    window.localStorage.setItem(DISMISSED_KEY, '1');
  } catch {
    // Storage blocked (private mode): the hint just comes back next time.
  }
}

export function shouldOfferInstall(): boolean {
  return isMobileBrowser() && !isStandalone() && !wasDismissed();
}
