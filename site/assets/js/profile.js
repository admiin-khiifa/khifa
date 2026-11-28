import { mountSharedUI } from './auth-ui.js';
import { $, mapSupabaseError } from './core.js';
import { supabase } from './supabase.js';

void (async () => {
const context = await mountSharedUI();
if (!context?.profile) {
  document.querySelector('main')?.setAttribute('hidden', '');
  alert('الملف الشخصي متاح بعد تسجيل الدخول.');
  location.replace('index.html');
  return;
}

const role = context.profile.account_type;
const roleName = role === 'seller' ? 'حساب بائع' : 'حساب مشتري';
const nameInput = $('fullName');
const emailInput = $('email');
const status = $('status');
nameInput.value = context.profile.display_name || '';
emailInput.value = context.user.email || '';
$('accountType').value = roleName;
$('createdAt').value = context.profile.created_at ? new Date(context.profile.created_at).toLocaleDateString('ar-DZ') : 'غير متوفر';

function renderIdentity() {
  const name = nameInput.value.trim() || context.profile.display_name || 'مستخدم خِفّة';
  $('sideName').textContent = name;
  $('sideEmail').textContent = emailInput.value.trim();
  $('avatar').textContent = name[0] || 'خ';
  $('roleLabel').textContent = roleName;
}

nameInput.addEventListener('input', renderIdentity);
emailInput.addEventListener('input', renderIdentity);

$('quickLinks').innerHTML = role === 'seller'
  ? '<a href="seller-dashboard.html">لوحة البائع</a><a href="add-project.html">إضافة مشروع</a>'
  : '<a href="buyer-dashboard.html">لوحة المشتري ومفضلتي</a><a href="index.html#projects">استكشاف المشاريع</a>';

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
  const saveButton = $('profileForm').querySelector('button[type="submit"]');
  saveButton.disabled = true;
  status.textContent = 'جارٍ حفظ بيانات الحساب…';
  const { error: profileError } = await supabase.from('profiles').update({ display_name: name }).eq('id', context.user.id);
  if (profileError) {
    saveButton.disabled = false;
    status.textContent = mapSupabaseError(profileError);
    status.style.color = '#b91c1c';
    return;
  }

  context.profile.display_name = name;
  if (email.toLowerCase() !== String(context.user.email || '').toLowerCase()) {
    const { error: emailError } = await supabase.auth.updateUser({ email });
    if (emailError) {
      saveButton.disabled = false;
      renderIdentity();
      status.textContent = `تم حفظ الاسم، لكن تعذر تغيير البريد: ${mapSupabaseError(emailError)}`;
      status.style.color = '#b91c1c';
      return;
    }
    context.user.email = email;
    status.textContent = 'تم حفظ الاسم. أكّد عنوان البريد الجديد من الرسالة التي أُرسلت إليك.';
  } else {
    status.textContent = 'تم حفظ بيانات الملف الشخصي في خِفّة.';
  }
  status.style.color = '#047857';
  saveButton.disabled = false;
  renderIdentity();
});
})();
