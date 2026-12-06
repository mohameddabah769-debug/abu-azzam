/* إعدادات السحابة — مشروع Supabase بتاع المحل (abu-azzam).
   المفتاح ده مفتاح عام (publishable/anon) وبيتشحن في كود المتصفح عادي؛
   الصلاحيات بتيجي من RLS وجلسة المستخدم. */

export const CLOUD_CONFIG = {
  url: 'https://fjlmbluhafunvegvahkd.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZqbG1ibHVoYWZ1bnZlZ3ZhaGtkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1ODYwMzYsImV4cCI6MjExMjE2MjAzNn0.5TstGelyGPAAyvlBz0H1QIszFsFq7Tcr-w3yxjZ2nuQ',
};

export function isCloudConfigured() {
  return Boolean(CLOUD_CONFIG.url && CLOUD_CONFIG.anonKey);
}
