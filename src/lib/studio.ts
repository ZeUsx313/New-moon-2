/**
 * رابط استوديو الترجمة الخارجي (Translation Studio).
 * يمكن للمشرف تغييره من بطاقة المزوّد في إعدادات المترجم — هذا هو الافتراضي.
 */
export const DEFAULT_STUDIO_URL = 'https://cue-0609f7968656.tail847760.ts.net:10000/studio/';

export const isStudioProvider = (p: { providerId?: string } | null | undefined) =>
  String(p?.providerId || '').toLowerCase() === 'translation_studio';

/** يبني رابط الاستوديو مع تحديد الرواية مسبقاً (والنطاق إن وجد). */
export function studioUrlForNovel(base: string, novelId: string, from?: number, to?: number): string {
  const root = (base || DEFAULT_STUDIO_URL).replace(/\/+$/, '');
  const params = new URLSearchParams({ novel: novelId });
  if (Number.isFinite(from as number)) params.set('from', String(from));
  if (Number.isFinite(to as number)) params.set('to', String(to));
  return `${root}/?${params.toString()}`;
}
