import { supabase } from './supabase.js';

const form = document.getElementById('resetForm');
const waiting = document.getElementById('waiting');
const statusBox = document.getElementById('status');
const submitButton = document.getElementById('submitButton');

let recoverySessionReady = false;
let recoveryEventSeen = false;

const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_POLICY_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]).{12,}$/;

function showMessage(message, kind = '') {
  statusBox.textContent = message;
  statusBox.className = `status ${kind}`.trim();
}

function showForm(message = 'تم التحقق من رابط الاستعادة. أدخل كلمة المرور الجديدة.') {
  recoverySessionReady = true;
  waiting.hidden = true;
  form.hidden = false;
  if (message) showMessage(message);
  document.getElementById('newPassword')?.focus();
}

function showInvalidLink(
  message = 'رابط الاستعادة غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً من صفحة تسجيل الدخول.'
) {
  recoverySessionReady = false;
  waiting.hidden = false;
  waiting.textContent = message;
  form.hidden = true;
  showMessage(message, 'error');
}

function validatePasswordStrength(password) {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return 'يجب أن تتكون كلمة المرور من 12 حرفاً على الأقل.';
  }
  if (!PASSWORD_POLICY_REGEX.test(password)) {
    return 'يجب أن تحتوي كلمة المرور على حرف صغير وحرف كبير ورقم ورمز خاص واحد على الأقل (مثل @ أو # أو !).';
  }
  return null;
}

function mapResetError(error) {
  const code = error?.code || '';
  const msg = (error?.message || '').toLowerCase();

  if (code === 'weak_password' || msg.includes('password should be at least') || msg.includes('contain at least one character')) {
    return 'كلمة المرور لا تستوفي الشروط المطلوبة: يجب أن تكون 12 حرفاً على الأقل وتضم حرفاً صغيراً، حرفاً كبيراً، رقماً، ورمزاً خاصاً.';
  }
  if (msg.includes('different from the old password') || msg.includes('same password')) {
    return 'يجب أن تكون كلمة المرور الجديدة مختلفة عن كلمة المرور السابقة.';
  }
  if (msg.includes('session') || msg.includes('expired') || msg.includes('invalid')) {
    return 'انتهت صلاحية جلسة الاستعادة. اطلب رابط استعادة جديداً.';
  }
  return `تعذر تحديث كلمة المرور: ${error?.message || 'خطأ غير متوقع'}`;
}

const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY' && session) {
    recoveryEventSeen = true;
    showForm();
  }
});

async function initRecovery() {
  const query = new URLSearchParams(location.search);
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  const urlError =
    query.get('error_description') ||
    hash.get('error_description') ||
    query.get('error') ||
    hash.get('error');

  if (urlError) {
    showInvalidLink('تعذر التحقق من رابط الاستعادة أو انتهت صلاحيته. اطلب رابطاً جديداً.');
    return;
  }

  waiting.hidden = false;
  waiting.textContent = 'جارٍ التحقق من رابط الاستعادة…';
  form.hidden = true;

  const code = query.get('code');
  if (code) {
    history.replaceState({}, document.title, location.pathname);
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data?.session) {
      const { data: fallback } = await supabase.auth.getSession();
      if (fallback?.session) {
        showForm();
        return;
      }
      showInvalidLink('انتهت صلاحية رابط الاستعادة أو تم استخدامه مسبقاً. يرجى طلب رابط جديد.');
      return;
    }
    showForm();
    return;
  }

  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) {
    showInvalidLink();
    return;
  }

  if (recoveryEventSeen || (session && hash.get('type') === 'recovery')) {
    showForm();
    return;
  }

  setTimeout(() => {
    if (!recoverySessionReady && !recoveryEventSeen) {
      showInvalidLink();
    }
  }, 600);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!recoverySessionReady) {
    showInvalidLink();
    return;
  }

  const password = document.getElementById('newPassword').value;
  const confirmation = document.getElementById('confirmPassword').value;

  const strengthError = validatePasswordStrength(password);
  if (strengthError) {
    showMessage(strengthError, 'error');
    return;
  }
  if (password !== confirmation) {
    showMessage('كلمتا المرور غير متطابقتين.', 'error');
    return;
  }

  submitButton.disabled = true;
  showMessage('جارٍ تحديث كلمة المرور…');

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    submitButton.disabled = false;
    showMessage(mapResetError(error), 'error');
    return;
  }

  recoverySessionReady = false;
  form.reset();
  showMessage('تم تغيير كلمة المرور بنجاح. سيتم تحويلك لتسجيل الدخول…', 'success');
  await supabase.auth.signOut();
  setTimeout(() => {
    location.href = 'index.html';
  }, 1200);
});

window.addEventListener('pagehide', () => authListener?.subscription?.unsubscribe());

void initRecovery();
