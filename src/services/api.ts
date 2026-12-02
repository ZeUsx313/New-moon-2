/**
 * Central API configuration. All services go through src/lib/http.ts which
 * adds auth, timeouts, retries and safe JSON parsing on top of this.
 *
 * 🔗 الروابط ديناميكية الآن: يديرها المشرف من «لوحة التحكم → إعدادات الروابط»
 * (src/services/appConfig.ts). القيمة تتحدث عند الإقلاع من public/app-config.json
 * وعند تعديل المشرف — دون الحاجة لإعادة بناء الموقع.
 */
import { getApiBaseUrl, onLinksChange } from './appConfig';

/** رابط الخادم الحالي (ربط حيّ — يتحدث تلقائياً عند تغيير الإعدادات) */
export let API_BASE_URL = getApiBaseUrl();

export const api = {
  baseUrl: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  getAuthHeader: () => {
    const token = localStorage.getItem('token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  },
};

// 🔗 عند تغيير رابط الخادم (إقلاع/تعديل المشرف) تُبنى كل الطلبات الجديدة عليه تلقائياً
onLinksChange(() => {
  API_BASE_URL = getApiBaseUrl();
  api.baseUrl = API_BASE_URL;
});
