import { mountSharedUI } from './auth-ui.js';
import { $, escapeHtml, mapSupabaseError } from './core.js';
import { AVATAR_BUCKET, supabase } from './supabase.js';

void (async () => {
const context = await mountSharedUI();
if (!context?.profile) {
  document.querySelector('main')?.setAttribute('hidden', '');
  alert('الملف الشخصي متاح بعد تسجيل الدخول.');
  location.replace('/');
  return;
}

const role = context.profile.account_type;
const roleName = role === 'seller' ? 'حساب بائع' : 'حساب مشتري';
const nameInput = $('fullName');
const emailInput = $('email');
const status = $('status');
const bioInput = $('bio');
const avatarInput = $('avatarFile');
nameInput.value = context.profile.display_name || '';
emailInput.value = context.user.email || '';
$('bioField').hidden = role !== 'seller';
$('serviceProviderField').hidden = role !== 'seller';
if (bioInput) bioInput.value = context.profile.bio || '';
if ($('isServiceProvider')) $('isServiceProvider').checked = Boolean(context.profile.is_service_provider);
$('accountType').value = roleName;
$('createdAt').value = context.profile.created_at ? new Date(context.profile.created_at).toLocaleDateString('ar-DZ') : 'غير متوفر';

function renderIdentity() {
  const name = nameInput.value.trim() || context.profile.display_name || 'مستخدم خِفّة';
  $('sideName').textContent = name;
  $('sideEmail').textContent = emailInput.value.trim();
  const avatar = $('avatar');
  const path = context.profile.avatar_url;
  const src = path ? (/^https?:\/\//i.test(path) ? path : supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl) : '';
  avatar.innerHTML = src ? `<img src="${escapeHtml(src)}" alt="الصورة الشخصية لـ ${escapeHtml(name)}">` : escapeHtml(name[0] || 'خ');
  $('roleLabel').textContent = roleName;
  const bio = $('sideBio');
  bio.hidden = role !== 'seller' || !bioInput?.value.trim();
  bio.textContent = bioInput?.value.trim() || '';
  if ($('bioCount')) $('bioCount').textContent = String(bioInput?.value.length || 0);
}

nameInput.addEventListener('input', renderIdentity);
emailInput.addEventListener('input', renderIdentity);
bioInput?.addEventListener('input', renderIdentity);

$('quickLinks').innerHTML = role === 'seller'
  ? '<a href="/seller-dashboard">لوحة البائع</a><a href="/add-project">إضافة مشروع</a>'
  : '<a href="/buyer-dashboard">لوحة المشتري ومفضلتي</a><a href="/#projects">استكشاف المشاريع</a>';

renderIdentity();

$('profileForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = nameInput.value.trim();
  const email = emailInput.value.trim();
  if (name.length < 2) {
    status.textContent = 'اكتب اسماً صحيحاً من حرفين على الأقل.';
    status.style.color = '#b91c1c';
    return;
  }
  const bio = bioInput?.value.trim() || '';
  if (role === 'seller' && bio.length > 30) {
    status.textContent = 'يجب ألا يتجاوز الوصف المختصر 30 حرفاً.';
    status.style.color = '#b91c1c';
    return;
  }
  const avatarFile = avatarInput?.files?.[0] || null;
  if (avatarFile && (!['image/jpeg', 'image/png', 'image/webp'].includes(avatarFile.type) || avatarFile.size < 1 || avatarFile.size > 3 * 1024 * 1024)) {
    status.textContent = 'اختر صورة PNG أو JPG أو WebP بحجم لا يتجاوز 3MB.';
    status.style.color = '#b91c1c';
    return;
  }
  const saveButton = $('profileForm').querySelector('button[type="submit"]');
  saveButton.disabled = true;
  status.textContent = 'جارٍ حفظ بيانات الحساب…';
  let nextAvatarPath = context.profile.avatar_url;
  let previousAvatarPath = context.profile.avatar_url;
  try {
    if (avatarFile) {
      const extension = avatarFile.type === 'image/jpeg' ? 'jpg' : avatarFile.type.split('/')[1];
      nextAvatarPath = `${context.user.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from(AVATAR_BUCKET).upload(nextAvatarPath, avatarFile, { contentType: avatarFile.type, upsert: false });
      if (uploadError) throw uploadError;
    }
    const changes = {
      display_name: name,
      ...(avatarFile ? { avatar_url: nextAvatarPath } : {}),
      ...(role === 'seller' ? { bio: bio || null, is_service_provider: $('isServiceProvider').checked } : {}),
    };
    const { error: profileError } = await supabase.from('profiles').update(changes).eq('id', context.user.id);
    if (profileError) throw profileError;

    context.profile.display_name = name;
    if (role === 'seller') {
      context.profile.bio = bio || null;
      context.profile.is_service_provider = $('isServiceProvider').checked;
    }
    if (avatarFile) context.profile.avatar_url = nextAvatarPath;
    if (avatarFile && previousAvatarPath && !/^https?:\/\//i.test(previousAvatarPath)) {
      const { error: removeError } = await supabase.storage.from(AVATAR_BUCKET).remove([previousAvatarPath]);
      if (removeError) console.warn('Previous avatar could not be removed.', removeError);
    }
    if (email.toLowerCase() !== String(context.user.email || '').toLowerCase()) {
      const { error: emailError } = await supabase.auth.updateUser({ email });
      if (emailError) {
        const updateError = new Error(emailError.message);
        updateError.code = emailError.code;
        updateError.profileSaved = true;
        throw updateError;
      }
      context.user.email = email;
      status.textContent = 'تم حفظ الملف. أكّد عنوان البريد الجديد من الرسالة التي أُرسلت إليك.';
    } else {
      status.textContent = 'تم حفظ بيانات الملف الشخصي في خِفّة.';
    }
    status.style.color = '#047857';
    if (avatarInput) avatarInput.value = '';
    renderIdentity();
  } catch (error) {
    saveButton.disabled = false;
    renderIdentity();
    status.textContent = error.profileSaved
      ? `تم حفظ الملف الشخصي، لكن تعذر تغيير البريد: ${mapSupabaseError(error)}`
      : mapSupabaseError(error);
    status.style.color = '#b91c1c';
    return;
  }
  saveButton.disabled = false;
});
})();
