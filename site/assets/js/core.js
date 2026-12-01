import { supabase } from './supabase.js';

export const $ = (id, root = document) => root.getElementById(id);
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

export const formatMoney = (value, currency = 'DZD') => {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return 'غير محدد';
  return `${amount.toLocaleString('ar-DZ')} ${currency === 'DZD' ? 'دج' : currency}`;
};

export const projectTypeNames = {
  website: 'موقع إلكتروني', ecommerce: 'متجر إلكتروني', mobile_app: 'تطبيق هاتف',
  saas: 'منصة SaaS', domain: 'نطاق إلكتروني', template: 'قالب أو واجهة',
  tool: 'أداة رقمية', other: 'أصل رقمي آخر',
};

export const arabicProjectTypes = {
  'موقع إلكتروني': 'website', 'متجر إلكتروني': 'ecommerce',
  'تطبيق Android': 'mobile_app', 'تطبيق iOS': 'mobile_app',
  'منصة SaaS': 'saas', 'مشروع رقمي ناشئ': 'other',
  'حساب أو أصل رقمي قابل للنقل': 'other', 'نطاق إلكتروني': 'domain',
  'أصل رقمي آخر': 'other',
};

export const projectIcons = {
  website: '🌐', ecommerce: '🛍️', mobile_app: '📱', saas: '💻',
  domain: '🔗', template: '🎨', tool: '🧰', other: '💼',
};

export const APP_ROUTES = Object.freeze({
  home: '/',
  explore: '/#projects',
  conversation: '/conversation',
  buyerDashboard: '/buyer-dashboard',
  sellerDashboard: '/seller-dashboard',
  addProject: '/add-project',
  superAdmin: '/super-admin',
  profile: '/profile',
  resetPassword: '/reset-password',
});

export function normalizePath(pathname = location.pathname) {
  const cleaned = String(pathname || '/').replace(/\/+$/, '') || '/';
  return cleaned === '/index.html' || cleaned === '/index'
    ? '/'
    : cleaned.replace(/\.html$/i, '');
}

export function isCurrentRoute(targetHref) {
  const targetPath = normalizePath(String(targetHref || '').split('#')[0] || '/');
  return normalizePath(location.pathname) === targetPath;
}

export function routeForContext(context) {
  if (context?.adminRole) return APP_ROUTES.superAdmin;
  return context?.profile?.account_type === 'seller'
    ? APP_ROUTES.sellerDashboard
    : APP_ROUTES.buyerDashboard;
}

export async function getContext() {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session?.user) return null;

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return null;

  const [profileResult, adminResult, suspensionResult] = await Promise.all([
    supabase.from('profiles').select('id,display_name,avatar_url,bio,is_service_provider,account_type,created_at').eq('id', user.id).maybeSingle(),
    supabase.from('admin_roles').select('role,is_active,expires_at').eq('user_id', user.id).maybeSingle(),
    supabase.from('user_suspensions').select('reason,starts_at,ends_at,revoked_at').eq('user_id', user.id).is('revoked_at', null),
  ]);
  if (profileResult.error) throw profileResult.error;

  const now = Date.now();
  const activeSuspension = (suspensionResult.data || []).find((item) =>
    new Date(item.starts_at).getTime() <= now
    && (!item.ends_at || new Date(item.ends_at).getTime() > now)
  ) || null;
  const admin = adminResult.data;
  const activeAdmin = admin?.is_active
    && (!admin.expires_at || new Date(admin.expires_at).getTime() > now)
    ? admin.role
    : null;

  return {
    session,
    user,
    profile: profileResult.data,
    adminRole: activeAdmin,
    suspended: activeSuspension,
  };
}

export function showStatus(element, message, isError = false) {
  if (!element) return;
  element.textContent = message || '';
  element.dataset.error = isError ? 'true' : 'false';
}

export function mapSupabaseError(error) {
  const message = String(error?.message || 'تعذر إكمال الطلب. حاول مرة أخرى.');
  const known = [
    [/invalid login credentials/i, 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'],
    [/email not confirmed/i, 'أكّد بريدك الإلكتروني من الرسالة التي وصلتك أولاً.'],
    [/user already registered/i, 'هذا البريد مسجّل بالفعل. سجّل الدخول بدلاً من إنشاء حساب جديد.'],
    [/password should be at least/i, 'كلمة المرور أقصر من الحد المطلوب.'],
    [/row-level security|permission denied|not authorized/i, 'لا تملك صلاحية تنفيذ هذا الإجراء.'],
    [/failed to fetch|networkerror|network request failed/i, 'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت وحاول مرة أخرى.'],
    [/violates check constraint|check constraint/i, 'بعض البيانات المدخلة لا تطابق الشروط المطلوبة. راجع الحقول وحاول مرة أخرى.'],
    [/foreign key constraint/i, 'تعذر العثور على المشروع أو الحساب المرتبط بالطلب. حدّث الصفحة وحاول مرة أخرى.'],
    [/duplicate key/i, 'هذا السجل موجود بالفعل.'],
    [/project not found/i, 'لم يتم العثور على المشروع.'],
  ];
  return known.find(([pattern]) => pattern.test(message))?.[1] || message;
}
