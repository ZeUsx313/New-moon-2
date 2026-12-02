/**
 * 🌐 إعدادات التطبيق الديناميكية — روابط الخادم والسكرابر
 *
 * طبقات الحل (الأولوية من الأعلى للأسفل):
 *  1. تجاوز المشرف المحلي (localStorage — هذا المتصفح فقط)
 *  2. الملف الثابت /app-config.json (يُنشر مع الموقع — لكل الزوار)
 *  3. الافتراضي المدمج في الكود (أو VITE_API_URL وقت البناء)
 *
 * إضافة لذلك: بعد الإقلاع يسحب الموقع GET /api/config من الخادم
 * ويحدّث رابط السكرابر تلقائياً لكل الزوار (رابط الخادم نفسه لا
 * يتبدل تلقائياً — يعدّله المشرف من «لوحة التحكم → إعدادات الروابط»).
 *
 * يستخدم fetch مباشرة (بدون http.ts) لتجنّب الاعتمادية الدائرية.
 */

const _envDefault = (() => {
  const v = (import.meta as any).env?.VITE_API_URL;
  return v && v !== 'undefined' && v !== '' ? String(v) : '';
})();

const DEFAULTS = {
  apiBaseUrl: _envDefault || 'https://c-floww-production.up.railway.app',
  scraperUrl: 'https://scraper-new-production.up.railway.app',
};

const LS = {
  API_OVERRIDE: 'mn_api_base_override',
  SCRAPER_OVERRIDE: 'mn_scraper_base_override',
  REMOTE_CACHE: 'mn_remote_scraper_cache',
  GH_TOKEN: 'mn_gh_publish_token',
};

export interface AppLinks { apiBaseUrl: string; scraperUrl: string }
export interface RemoteLinks { apiBaseUrl: string; scraperUrl: string; updatedAt?: string | null }
export interface ProbeResult { ok: boolean; status: number; ms: number; message: string }

const _lsGet = (k: string): string => {
  try { return localStorage.getItem(k) || ''; } catch { return ''; }
};
const _lsSet = (k: string, v: string): void => {
  try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* صامت */ }
};
const _token = (): string => {
  try { return localStorage.getItem('token') || ''; } catch { return ''; }
};

export const normalizeUrl = (raw: string): string => {
  let u = String(raw ?? '').trim().replace(/\/+$/, '');
  if (u && !/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u;
};

let _apiBase = normalizeUrl(_lsGet(LS.API_OVERRIDE)) || DEFAULTS.apiBaseUrl;
let _scraperBase =
  normalizeUrl(_lsGet(LS.SCRAPER_OVERRIDE)) ||
  normalizeUrl(_lsGet(LS.REMOTE_CACHE)) ||
  DEFAULTS.scraperUrl;

type Listener = () => void;
const _listeners = new Set<Listener>();
export function onLinksChange(cb: Listener): () => void {
  _listeners.add(cb);
  return () => { _listeners.delete(cb); };
}
const _notify = (): void => {
  _listeners.forEach((cb) => { try { cb(); } catch { /* صامت */ } });
};

export const getApiBaseUrl = (): string => _apiBase;
export const getScraperBaseUrl = (): string => _scraperBase;

/** تجاوز المشرف لهذا المتصفح (سلسلة فارغة = حذف التجاوز والعودة للافتراضي) */
export function setApiBaseUrl(url: string): void {
  const v = normalizeUrl(url);
  _apiBase = v || DEFAULTS.apiBaseUrl;
  _lsSet(LS.API_OVERRIDE, v);
  _notify();
}
export function setScraperBaseUrl(url: string): void {
  const v = normalizeUrl(url);
  _scraperBase = v || DEFAULTS.scraperUrl;
  _lsSet(LS.SCRAPER_OVERRIDE, v);
  _notify();
}

const _fetchTimeout = async (url: string, ms = 8000, init?: RequestInit): Promise<Response> => {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctl.signal }); }
  finally { clearTimeout(t); }
};

/* ═══════════ الإقلاع: الملف الثابت + الإعدادات الحيّة ═══════════ */

/** تُستدعى مرة عند إقلاع التطبيق (main.tsx) قبل الرسم */
export async function initLinks(): Promise<void> {
  // 1) الملف الثابت المنشور مع الموقع (لكل الزوار) — لا يلغي تجاوز المشرف
  try {
    const res = await _fetchTimeout('/app-config.json', 4000);
    if (res.ok) {
      const data = await res.json();
      const api = normalizeUrl(data?.apiBaseUrl);
      const sc = normalizeUrl(data?.scraperUrl);
      if (!_lsGet(LS.API_OVERRIDE) && api) _apiBase = api;
      if (!_lsGet(LS.SCRAPER_OVERRIDE) && sc) _scraperBase = sc;
      _notify();
    }
  } catch { /* الملف اختياري */ }
  // 2) الإعدادات الحيّة من الخادم (غير حاجزة للرسم)
  void refreshRemoteLinks();
}

/** يسحب الروابط من الخادم ويخزّنها؛ رابط السكرابر يُطبق على كل الزوار */
export async function refreshRemoteLinks(base: string = _apiBase): Promise<RemoteLinks | null> {
  try {
    const res = await _fetchTimeout(`${normalizeUrl(base)}/api/config`, 8000);
    if (!res.ok) return null;
    const data = await res.json();
    const out: RemoteLinks = {
      apiBaseUrl: normalizeUrl(data?.apiBaseUrl) || DEFAULTS.apiBaseUrl,
      scraperUrl: normalizeUrl(data?.scraperUrl) || DEFAULTS.scraperUrl,
      updatedAt: data?.updatedAt || null,
    };
    _lsSet(LS.REMOTE_CACHE, out.scraperUrl);
    if (!_lsGet(LS.SCRAPER_OVERRIDE) && out.scraperUrl) {
      _scraperBase = out.scraperUrl;
      _notify();
    }
    return out;
  } catch { return null; }
}

/* ═══════════ حفظ المشرف (يتطلب دخول مشرف) ═══════════ */

/**
 * يخزّن الروابط في الخادم (MongoDB) فتنطبق على كل الزوار،
 * ويطبقها محلياً فوراً في هذا المتصفح.
 */
export async function saveLinksAdmin(patch: Partial<AppLinks>): Promise<RemoteLinks> {
  const body: Record<string, string> = {};
  if (patch.apiBaseUrl !== undefined) body.apiBaseUrl = normalizeUrl(patch.apiBaseUrl);
  if (patch.scraperUrl !== undefined) body.scraperUrl = normalizeUrl(patch.scraperUrl);
  const res = await _fetchTimeout(`${_apiBase}/api/config`, 15000, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...(_token() ? { Authorization: `Bearer ${_token()}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `فشل الحفظ (HTTP ${res.status})`);
  if (patch.apiBaseUrl !== undefined) setApiBaseUrl(data?.apiBaseUrl ?? body.apiBaseUrl ?? '');
  if (patch.scraperUrl !== undefined) setScraperBaseUrl(data?.scraperUrl ?? body.scraperUrl ?? '');
  _lsSet(LS.REMOTE_CACHE, normalizeUrl(data?.scraperUrl) || _scraperBase);
  return {
    apiBaseUrl: getApiBaseUrl(),
    scraperUrl: getScraperBaseUrl(),
    updatedAt: data?.updatedAt || null,
  };
}

/* ═══════════ اختبار الاتصال ═══════════ */

export async function probeBackend(url: string): Promise<ProbeResult> {
  const u = normalizeUrl(url);
  const t0 = performance.now();
  try {
    const res = await _fetchTimeout(`${u}/api/config`, 10000);
    const ms = Math.round(performance.now() - t0);
    return res.ok
      ? { ok: true, status: res.status, ms, message: `الخادم يستجيب ✓ (${ms}ms)` }
      : { ok: false, status: res.status, ms, message: `استجابة غير متوقعة HTTP ${res.status}` };
  } catch (e: any) {
    return { ok: false, status: 0, ms: Math.round(performance.now() - t0), message: `تعذر الوصول: ${e?.message || 'خطأ شبكة'}` };
  }
}

export async function probeScraper(url: string): Promise<ProbeResult> {
  const u = normalizeUrl(url);
  const t0 = performance.now();
  try {
    // 🛰️ /scheduler/status — قراءة عامة (GET) تشير إلى أن خدمة السكرابر حيّة
    const res = await _fetchTimeout(`${u}/scheduler/status`, 10000);
    const ms = Math.round(performance.now() - t0);
    return res.ok
      ? { ok: true, status: res.status, ms, message: `السكرابر يستجيب ✓ (${ms}ms)` }
      : { ok: false, status: res.status, ms, message: `استجابة غير متوقعة HTTP ${res.status}` };
  } catch (e: any) {
    return { ok: false, status: 0, ms: Math.round(performance.now() - t0), message: `تعذر الوصول: ${e?.message || 'خطأ شبكة'}` };
  }
}

/* ═══════════ النشر التلقائي للجميع (GitHub → Vercel) ═══════════ */

const GH_REPO = 'ZeUsx313/New-moon-2';
const GH_BRANCH = 'main';

export const hasGhToken = (): boolean => !!_lsGet(LS.GH_TOKEN);
export const getGhToken = (): string => _lsGet(LS.GH_TOKEN);
export function setGhToken(token: string): void { _lsSet(LS.GH_TOKEN, String(token ?? '').trim()); }

const _ghHeaders = (): Record<string, string> => ({
  Authorization: `Bearer ${getGhToken()}`,
  'Content-Type': 'application/json',
  Accept: 'application/vnd.github+json',
});

const _b64encode = (s: string): string => btoa(unescape(encodeURIComponent(s)));
const _b64decode = (s: string): string => decodeURIComponent(escape(atob(s || '')));

async function _ghPutFile(path: string, content: string, message: string): Promise<void> {
  let sha: string | undefined;
  try {
    const res = await fetch(`https://api.github.com/repos/${GH_REPO}/contents/${path}?ref=${GH_BRANCH}`, { headers: _ghHeaders() });
    if (res.ok) sha = (await res.json())?.sha;
  } catch { /* ملف جديد — بلا sha */ }
  const res = await fetch(`https://api.github.com/repos/${GH_REPO}/contents/${path}`, {
    method: 'PUT',
    headers: _ghHeaders(),
    body: JSON.stringify({
      message,
      content: _b64encode(content),
      branch: GH_BRANCH,
      ...(sha ? { sha } : {}),
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.message || `GitHub HTTP ${res.status}`);
  }
}

/**
 * ينشر الروابط لكل الزوار: يحدّث public/app-config.json (وvercel.json)
 * في المستودع عبر GitHub API → إعادة نشر تلقائية على Vercel خلال دقائق.
 * يتطلب توكن GitHub بصلاحية Contents: Read/Write على المستودع فقط.
 */
export async function publishLinksToGitHub(links: AppLinks): Promise<string> {
  if (!hasGhToken()) throw new Error('أضف توكن GitHub أولاً من القسم المتقدم');
  const json = `${JSON.stringify(
    { apiBaseUrl: normalizeUrl(links.apiBaseUrl), scraperUrl: normalizeUrl(links.scraperUrl) },
    null,
    2,
  )}\n`;
  await _ghPutFile('public/app-config.json', json, 'chore(links): تحديث روابط الخادم والسكرابر من لوحة الإعدادات');
  // تحديث هدف sitemap في vercel.json (أفضل جهد — يُتجاهل إن تعذر)
  try {
    const res = await fetch(`https://api.github.com/repos/${GH_REPO}/contents/vercel.json?ref=${GH_BRANCH}`, { headers: _ghHeaders() });
    if (res.ok) {
      const cur = JSON.parse(_b64decode((await res.json())?.content || ''));
      if (Array.isArray(cur?.rewrites)) {
        let touched = false;
        for (const rw of cur.rewrites) {
          if (rw?.source === '/sitemap.xml' && /^https?:\/\//i.test(rw.destination || '')) {
            rw.destination = `${normalizeUrl(links.apiBaseUrl)}/api/sitemap`;
            touched = true;
          }
        }
        if (touched) {
          await _ghPutFile('vercel.json', `${JSON.stringify(cur, null, 2)}\n`, 'chore(links): تحديث هدف sitemap إلى الخادم الجديد');
        }
      }
    }
  } catch { /* أفضل جهد */ }
  return 'تم الحفظ في GitHub ✓ — Vercel سيعيد النشر تلقائياً خلال دقائق لتطبيق الروابط على جميع الزوار';
}
