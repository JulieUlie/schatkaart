// Screen formats: the most used phones, tablets and desktop/laptop screens, as the page area the browser leaves
// (Playwright's device sizes for phones and tablets; for desktops the screen minus taskbar, tabs and address bar).
// Every format runs in Chromium; phones and tablets get touch, a mobile viewport and their pixel density.
// The same file is used in every app's tests/formats/ folder.
import { devices, expect, type Page } from '@playwright/test';

type Format = { name: string; use: Record<string, unknown>; touch: boolean };

const device = (name: string, label: string): Format => {
  const { defaultBrowserType: _browser, ...use } = devices[name];
  return { name: label, use, touch: true };
};
const desktop = (label: string, width: number, height: number): Format =>
  ({ name: label, use: { viewport: { width, height }, deviceScaleFactor: 1, isMobile: false, hasTouch: false }, touch: false });

export const FORMATS: Format[] = [
  device('Galaxy S24', 'Android phone 360×780 (Galaxy S24)'),
  device('iPhone SE (3rd gen)', 'small iPhone 375×667 (iPhone SE)'),
  device('iPhone 15', 'iPhone 393×659 (iPhone 15)'),
  device('Pixel 7', 'large Android phone 412×839 (Pixel 7)'),
  device('iPhone 15 Pro Max', 'large iPhone 430×739 (iPhone 15 Pro Max)'),
  device('iPad Mini', 'small tablet 768×1024 (iPad Mini)'),
  device('iPad (gen 7)', 'tablet 810×1080 (iPad)'),
  device('iPad (gen 7) landscape', 'tablet landscape 1080×810 (iPad)'),
  desktop('HD laptop 1366×768', 1366, 641),
  desktop('Full HD at 125% scaling (1536×864)', 1536, 737),
  desktop('MacBook Air 1440×900', 1440, 789),
  desktop('Full HD 1920×1080', 1920, 953),
  desktop('QHD 2560×1440', 2560, 1313),
];

/** Collects uncaught page errors; check them at the end of a test. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  return errors;
}

/**
 * What the visitor can see must fit the screen:
 * - the page never scrolls sideways;
 * - no visible heading, button, link or form field is cut off at the left or right edge
 *   (anything wholly off screen, like a closed drawer, or inside a sideways scroller, is left alone);
 * - on touch screens, buttons and form fields meet WCAG 2.2 target size (AA): at least 24×24 px, or, by the
 *   spacing exception, a 24 px circle on a smaller target's centre touches no other target or other such circle.
 *
 * The page is checked top to bottom, one screen at a time, so tap targets further down are checked too
 * (a part that scrolls inside its own box, like a drawer, is checked where the test has scrolled it).
 */
export async function expectFits(page: Page, touch: boolean, where = page.url()) {
  const problems = new Set<string>();
  const { from, total, step } = await page.evaluate(() =>
    ({ from: scrollY, total: document.documentElement.scrollHeight, step: Math.max(200, Math.floor(innerHeight * 0.8)) }));
  const height = page.viewportSize()!.height;
  for (let y = 0, i = 0; i < 40; y += step, i++) {
    await page.evaluate(y => window.scrollTo({ top: y, behavior: 'instant' }), y);
    for (const p of await page.evaluate(collect, touch)) problems.add(p);
    if (y + height >= total) break;
  }
  await page.evaluate(y => window.scrollTo({ top: y, behavior: 'instant' }), from);
  expect([...problems], `layout problems at ${where}`).toEqual([]);
}

function collect(touch: boolean): string[] {
  const out: string[] = [];
  const W = document.documentElement.clientWidth;
  const sideways = document.documentElement.scrollWidth - W;
  if (sideways > 1) out.push(`page scrolls sideways by ${sideways}px`);
  const scroller = (el: Element) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if ((o === 'auto' || o === 'scroll') && p.scrollWidth > p.clientWidth) return true;
    }
    return false;
  };
  const label = (el: Element) => {
    const t = (el.getAttribute('aria-label') || (el as HTMLElement).innerText || (el as HTMLInputElement).placeholder || el.id || '').trim();
    return `<${el.tagName.toLowerCase()}> "${t.replace(/\s+/g, ' ').slice(0, 40)}"`;
  };
  const sel = 'h1,h2,h3,a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=tab]';
  const tapSel = 'button,input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea,[role=button],[role=tab]';
  const shown = (el: Element) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest('[inert],[aria-hidden="true"]');
  const small = (r: DOMRect) => r.width < 23.5 || r.height < 23.5;
  const centre = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  // Target size is checked for what is on screen now (scroll a part into view to check it): a target under an
  // open drawer or dialog, or outside the screen, cannot be tapped, so it neither fails nor crowds another one.
  const onTop = (el: Element, r: DOMRect) => {
    const c = centre(r);
    if (c.x < 0 || c.y < 0 || c.x >= W || c.y >= innerHeight) return false;
    const hit = document.elementFromPoint(c.x, c.y);
    return !!hit && (hit === el || el.contains(hit) || hit.contains(el));
  };
  const targets = Array.from(document.querySelectorAll(tapSel + ',a[href]')).filter(shown)
    .map(el => ({ el, r: el.getBoundingClientRect() })).filter(t => t.r.width >= 1 && t.r.height >= 1 && onTop(t.el, t.r));
  const distToRect = (p: { x: number; y: number }, r: DOMRect) =>
    Math.hypot(Math.max(r.left - p.x, 0, p.x - r.right), Math.max(r.top - p.y, 0, p.y - r.bottom));
  const tooSmall = (el: Element, r: DOMRect) => {
    if (!small(r) || !onTop(el, r)) return false;
    const c = centre(r);
    return targets.some(o => o.el !== el && !o.el.contains(el) && !el.contains(o.el) &&
      (distToRect(c, o.r) < 12 || (small(o.r) && Math.hypot(c.x - centre(o.r).x, c.y - centre(o.r).y) < 24)));
  };
  for (const el of Array.from(document.querySelectorAll(sel))) {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    if (el.closest('[inert],[aria-hidden="true"]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (r.right <= 0 || r.left >= W) continue;        // wholly off screen on purpose (drawer, skip link)
    if (scroller(el)) continue;
    if (r.left < -1 || r.right > W + 1) out.push(`${label(el)} is cut off (${Math.round(r.left)}..${Math.round(r.right)} of ${W}px)`);
    if (touch && el.matches(tapSel) && tooSmall(el, r)) out.push(`${label(el)} is too small to tap and too close to another target (${Math.round(r.width)}×${Math.round(r.height)}px)`);
  }
  return out;
}
