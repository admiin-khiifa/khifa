import { supabase } from './supabase.js';
import { escapeHtml, getContext, mapSupabaseError, showStatus } from './core.js';

let mounted = false;
let activeView = 'choose';
let selectedRole = 'buyer';
let currentContext = null;
let activeRouteGuard = null;
let legacyRecoveryPending = false;

// Register immediately so old recovery links redirecting to index.html are not missed.
supabase.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') {
    legacyRecoveryPending = true;
    if (mounted) setTimeout(() => openModal('reset', 'أدخل كلمة المرور الجديدة.'), 0);
  }
});

function authMarkup() {
  return `
    <button class="khifa-menu-btn" id="khifaMenuOpen" type="button" aria-label="فتح القائمة" aria-expanded="false">☰</button>
    <div class="khifa-overlay" id="khifaOverlay"></div>
    <aside class="khifa-drawer" id="khifaDrawer" aria-hidden="true" aria-label="قائمة خِفّة">
      <div class="khifa-drawer-head"><div class="khifa-brand"><span>.Khifa</span> خِفّة</div><button class="khifa-close" id="khifaMenuClose" type="button" aria-label="إغلاق القائمة">×</button></div>
      <div class="khifa-user-state" id="khifaUserState"></div>
      <nav id="khifaDrawerLinks"></nav>
      <button id="khifaLogout" type="button" class="khifa-auth-secondary">تسجيل الخروج</button>
      <div class="khifa-drawer-cta" id="khifaDrawerCta"><div style="font-size:28px">🚀</div><strong>اكتشف فرصاً رقمية</strong><p style="font-size:12px;color:#dbeafe;margin:8px 0 12px">ابدأ رحلتك في بيع وشراء المشاريع الرقمية</p><button id="khifaDrawerSignup" type="button">إنشاء حساب جديد</button></div>
    </aside>
    <div class="khifa-auth-backdrop" id="khifaAuthBackdrop">
      <section class="khifa-auth" role="dialog" aria-modal="true" aria-labelledby="khifaAuthTitle">
        <button class="khifa-auth-close" id="khifaAuthClose" type="button" aria-label="إغلاق">×</button>
        <div class="khifa-brand" style="color:#0F172A;margin-bottom:16px"><span>.Khifa</span> خِفّة</div>
        <div id="khifaAuthChoose" data-auth-view="choose">
          <h2 id="khifaAuthTitle">كيف ترغب في استخدام منصة خِفّة؟</h2>
          <p>اختر حساب مشتري أو بائع، أو تابع التصفح كضيف.</p>
          <div class="khifa-role-grid">
            <button class="khifa-role" type="button" data-register-role="buyer"><div style="font-size:30px;color:#10B981">🛒</div><strong>إنشاء حساب مشتري</strong><small>للبحث عن المشاريع وتقديم عروض الشراء</small></button>
            <button class="khifa-role" type="button" data-register-role="seller"><div style="font-size:30px;color:#0EA5E9">💼</div><strong>إنشاء حساب بائع</strong><small>لعرض مشاريعك وإدارة عروض المشترين</small></button>
          </div>
          <button class="khifa-auth-secondary" id="khifaContinueGuest" type="button">التصفح كضيف ←</button>
          <p class="khifa-auth-links"><span>لديك حساب بالفعل؟</span><button id="khifaShowLogin" type="button">تسجيل الدخول</button></p>
        </div>
        <form id="khifaRegisterForm" data-auth-view="register" hidden>
          <h2 id="khifaRegisterTitle">إنشاء حساب</h2><p id="khifaRegisterDesc"></p>
          <div class="khifa-auth-fields">
            <label>الاسم الكامل<input id="khifaName" name="name" autocomplete="name" maxlength="80" required></label>
            <label>البريد الإلكتروني<input id="khifaEmail" name="email" type="email" autocomplete="email" required></label>
            <label>كلمة المرور<input id="khifaPassword" name="password" type="password" autocomplete="new-password" minlength="8" required></label>
          </div>
          <button class="khifa-auth-submit" type="submit">إنشاء الحساب والمتابعة</button>
          <div class="khifa-auth-links"><button id="khifaBackToRoles" type="button">رجوع</button><button id="khifaRegisterLogin" type="button">لدي حساب بالفعل</button></div>
        </form>
        <form id="khifaLoginForm" data-auth-view="login" hidden>
          <h2>تسجيل الدخول</h2><p>أدخل بيانات حسابك في خِفّة.</p>
          <div class="khifa-auth-fields">
            <label>البريد الإلكتروني<input id="khifaLoginEmail" type="email" autocomplete="email" required></label>
            <label>كلمة المرور<input id="khifaLoginPassword" type="password" autocomplete="current-password" required></label>
          </div>
          <button class="khifa-auth-submit" type="submit">دخول</button>
          <div class="khifa-auth-links"><button id="khifaLoginBack" type="button">رجوع</button><button id="khifaForgotPassword" type="button">نسيت كلمة المرور؟</button></div>
        </form>
        <form id="khifaRecoverForm" data-auth-view="recover" hidden>
          <h2>استعادة كلمة المرور</h2><p>سنرسل رابط إعادة التعيين إلى بريدك الإلكتروني.</p>
          <div class="khifa-auth-fields"><label>البريد الإلكتروني<input id="khifaRecoverEmail" type="email" autocomplete="email" required></label></div>
          <button class="khifa-auth-submit" type="submit">إرسال رابط الاستعادة</button>
          <div class="khifa-auth-links"><button id="khifaRecoverBack" type="button">العودة لتسجيل الدخول</button></div>
        </form>
        <form id="khifaResetForm" data-auth-view="reset" hidden>
          <h2>تعيين كلمة مرور جديدة</h2><p>اختر كلمة مرور جديدة لحسابك.</p>
          <div class="khifa-auth-fields"><label>كلمة المرور الجديدة<input id="khifaNewPassword" type="password" autocomplete="new-password" minlength="8" required></label><label>تأكيد كلمة المرور<input id="khifaConfirmPassword" type="password" autocomplete="new-password" minlength="8" required></label></div>
          <button class="khifa-auth-submit" type="submit">حفظ كلمة المرور</button>
        </form>
        <p class="khifa-auth-message" id="khifaAuthMessage" role="status" aria-live="polite"></p>
      </section>
    </div>
    <div class="khifa-guest-strip" id="khifaGuestStrip"><span id="khifaGuestText">أنت تتصفح كضيف</span><button id="khifaGuestSignup" type="button">إنشاء حساب</button></div>`;
}

function setView(view) {
  activeView = view;
  document.querySelectorAll('[data-auth-view]').forEach((node) => {
    node.hidden = node.dataset.authView !== view;
  });
  const message = document.getElementById('khifaAuthMessage');
  showStatus(message, '');
}

function showAuthMessage(message, isError = false) {
  showStatus(document.getElementById('khifaAuthMessage'), message, isError);
}

function openModal(view = 'choose', message = '') {
  setView(view);
  const modal = document.getElementById('khifaAuthBackdrop');
  modal?.classList.add('open');
  if (message) showAuthMessage(message);
  document.querySelector('.khifa-auth-close')?.focus();
}

function closeModal() {
  document.getElementById('khifaAuthBackdrop')?.classList.remove('open');
}

function routeForContext(context) {
  if (context?.adminRole) return 'super-admin.html';
  return context?.profile?.account_type === 'seller' ? 'seller-dashboard.html' : 'buyer-dashboard.html';
}

function renderNavigation(context) {
  const role = context?.profile?.account_type;
  const links = [
    ['⌂', 'الرئيسية', 'index.html'],
    ['▦', 'استكشاف المشاريع', 'index.html#projects'],
    ...(role === 'buyer' ? [['♡', 'المفضلة والعروض', 'buyer-dashboard.html']] : []),
    ...(role === 'seller' ? [['▣', 'لوحة البائع', 'seller-dashboard.html'], ['＋', 'إضافة مشروع', 'add-project.html']] : []),
    ...(context?.adminRole ? [['⚙', 'لوحة الإدارة', 'super-admin.html']] : []),
    ...(context ? [['👤', 'ملفي الشخصي', 'profile.html']] : []),
  ];
  const nav = document.getElementById('khifaDrawerLinks');
  nav.replaceChildren();
  links.forEach(([icon, label, href]) => {
    const link = document.createElement('a');
    link.href = href;
    link.innerHTML = `<span style="font-size:20px;width:25px">${icon}</span>${label}`;
    if (location.pathname.endsWith(href)) link.setAttribute('aria-current', 'page');
    nav.append(link);
  });
  const state = document.getElementById('khifaUserState');
  if (!context) {
    state.innerHTML = 'أهلاً بك 👋<br><strong>مستخدم ضيف</strong>';
  } else {
    const name = escapeHtml(context.profile?.display_name || context.user.email || 'مستخدم خِفّة');
    const roleLabel = context.adminRole
      ? `إدارة خِفّة · ${escapeHtml(context.adminRole)}`
      : context.profile?.account_type === 'seller' ? 'حساب بائع' : 'حساب مشتري';
    state.innerHTML = `مرحباً ${name} 👋<br><strong>${roleLabel}</strong>`;
  }
  document.getElementById('khifaLogout').hidden = !context;
  document.getElementById('khifaDrawerCta').hidden = Boolean(context);
  const guest = document.getElementById('khifaGuestStrip');
  guest.style.display = context ? 'none' : 'flex';
  if (context?.suspended) {
    guest.style.display = 'flex';
    document.getElementById('khifaGuestText').textContent = 'حسابك موقوف مؤقتاً';
    document.getElementById('khifaGuestSignup').hidden = true;
  } else {
    document.getElementById('khifaGuestText').textContent = 'أنت تتصفح كضيف';
    document.getElementById('khifaGuestSignup').hidden = false;
  }
  const sellerCta = document.getElementById('sellerShowcaseCta');
  if (sellerCta) sellerCta.style.display = role === 'seller' ? '' : 'none';
}

function closeDrawer() {
  document.getElementById('khifaDrawer')?.classList.remove('open');
  document.getElementById('khifaOverlay')?.classList.remove('open');
  document.getElementById('khifaDrawer')?.setAttribute('aria-hidden', 'true');
  document.getElementById('khifaMenuOpen')?.setAttribute('aria-expanded', 'false');
}

function openDrawer() {
  document.getElementById('khifaDrawer')?.classList.add('open');
  document.getElementById('khifaOverlay')?.classList.add('open');
  document.getElementById('khifaDrawer')?.setAttribute('aria-hidden', 'false');
  document.getElementById('khifaMenuOpen')?.setAttribute('aria-expanded', 'true');
}

async function bindAuthForms() {
  const root = document.getElementById('khifaAuthBackdrop');
  root.querySelectorAll('[data-register-role]').forEach((button) => button.addEventListener('click', () => {
    if (currentContext) {
      showAuthMessage('أنت مسجل الدخول بالفعل. سجّل الخروج قبل استخدام حساب آخر.', true);
      return;
    }
    selectedRole = button.dataset.registerRole;
    document.getElementById('khifaRegisterTitle').textContent = selectedRole === 'seller' ? 'إنشاء حساب بائع' : 'إنشاء حساب مشتري';
    document.getElementById('khifaRegisterDesc').textContent = selectedRole === 'seller'
      ? 'أكمل بياناتك لبدء عرض مشاريعك الرقمية.'
      : 'أكمل بياناتك لاكتشاف المشاريع وتقديم عروض الشراء.';
    setView('register');
  }));

  document.getElementById('khifaShowLogin').addEventListener('click', () => setView('login'));
  document.getElementById('khifaRegisterLogin').addEventListener('click', () => setView('login'));
  document.getElementById('khifaBackToRoles').addEventListener('click', () => setView('choose'));
  document.getElementById('khifaLoginBack').addEventListener('click', () => setView('choose'));
  document.getElementById('khifaForgotPassword').addEventListener('click', () => setView('recover'));
  document.getElementById('khifaRecoverBack').addEventListener('click', () => setView('login'));

  document.getElementById('khifaRegisterForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = document.getElementById('khifaName').value.trim();
    const email = document.getElementById('khifaEmail').value.trim();
    const password = document.getElementById('khifaPassword').value;
    if (name.length < 2) return showAuthMessage('اكتب اسماً صحيحاً من حرفين على الأقل.', true);
    showAuthMessage('جارٍ إنشاء الحساب…');
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { display_name: name, account_type: selectedRole },
        emailRedirectTo: `${location.origin}/index.html`,
      },
    });
    if (error) return showAuthMessage(mapSupabaseError(error), true);
    document.getElementById('khifaPassword').value = '';
    if (data.session) {
      currentContext = await getContext();
      renderNavigation(currentContext);
      closeModal();
      location.href = routeForContext(currentContext);
      return;
    }
    showAuthMessage('تم إنشاء الحساب. افتح رسالة التحقق في بريدك الإلكتروني ثم سجّل الدخول.');
  });

  document.getElementById('khifaLoginForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    showAuthMessage('جارٍ تسجيل الدخول…');
    const { error } = await supabase.auth.signInWithPassword({
      email: document.getElementById('khifaLoginEmail').value.trim(),
      password: document.getElementById('khifaLoginPassword').value,
    });
    if (error) return showAuthMessage(mapSupabaseError(error), true);
    currentContext = await getContext();
    if (!currentContext?.profile) {
      await supabase.auth.signOut();
      return showAuthMessage('تعذر تحميل ملف الحساب. تواصل مع إدارة خِفّة.', true);
    }
    renderNavigation(currentContext);
    if (currentContext.suspended) {
      closeModal();
      return showAuthMessage('الحساب موقوف مؤقتاً. تواصل مع إدارة خِفّة لمراجعة الحالة.', true);
    }
    closeModal();
    location.href = routeForContext(currentContext);
  });

  document.getElementById('khifaRecoverForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    showAuthMessage('جارٍ إرسال رابط الاستعادة…');
    const email = document.getElementById('khifaRecoverEmail').value.trim();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${location.origin}/reset-password.html`,
    });
    if (error) return showAuthMessage(mapSupabaseError(error), true);
    showAuthMessage('إذا كان البريد مسجلاً، فستصلك رسالة تحتوي على رابط آمن لإعادة تعيين كلمة المرور.');
  });

  document.getElementById('khifaResetForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const password = document.getElementById('khifaNewPassword').value;
    const confirmation = document.getElementById('khifaConfirmPassword').value;
    if (password !== confirmation) return showAuthMessage('كلمتا المرور غير متطابقتين.', true);
    showAuthMessage('جارٍ حفظ كلمة المرور…');
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return showAuthMessage(mapSupabaseError(error), true);
    document.getElementById('khifaResetForm').reset();
    showAuthMessage('تم تحديث كلمة المرور. يمكنك متابعة استخدام حسابك.');
    setTimeout(closeModal, 1600);
  });
}

function mountOnce() {
  if (mounted) return;
  mounted = true;
  const mount = document.createElement('div');
  mount.id = 'khifaSharedUI';
  mount.innerHTML = authMarkup();
  document.body.append(mount);
  document.getElementById('khifaMenuOpen').addEventListener('click', openDrawer);
  document.getElementById('khifaMenuClose').addEventListener('click', closeDrawer);
  document.getElementById('khifaOverlay').addEventListener('click', closeDrawer);
  document.getElementById('khifaAuthClose').addEventListener('click', closeModal);
  document.getElementById('khifaAuthBackdrop').addEventListener('click', (event) => {
    if (event.target.id === 'khifaAuthBackdrop') closeModal();
  });
  document.getElementById('khifaGuestSignup').addEventListener('click', () => openModal('choose'));
  document.getElementById('khifaDrawerSignup').addEventListener('click', () => openModal('choose'));
  document.getElementById('khifaLogout').addEventListener('click', async () => {
    if (!confirm('هل تريد تسجيل الخروج؟')) return;
    const { error } = await supabase.auth.signOut();
    if (error) showAuthMessage(mapSupabaseError(error), true);
    else location.href = 'index.html';
  });
  document.getElementById('khifaContinueGuest').addEventListener('click', () => {
    if (currentContext) {
      showAuthMessage('سجّل الخروج أولاً للمتابعة كضيف.', true);
      return;
    }
    closeModal();
    if (activeRouteGuard) location.href = 'index.html';
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { closeDrawer(); closeModal(); }
  });
  bindAuthForms();
  window.openKhifaAuth = (view = 'choose') => openModal(view);
  window.closeKhifaAuth = closeModal;

  // Keep supporting older recovery emails that still redirect to index.html.
  if (legacyRecoveryPending) {
    setTimeout(() => openModal('reset', 'أدخل كلمة المرور الجديدة.'), 0);
  }

  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
      setTimeout(async () => {
        try {
          currentContext = await getContext();
          renderNavigation(currentContext);
        } catch (error) {
          console.error('Unable to refresh Khifa session state.', error);
        }
      }, 0);
    }
  });

  document.querySelectorAll('a,button').forEach((element) => {
    const label = (element.textContent || '').trim();
    if (/تسجيل الدخول|إنشاء حساب|حساب جديد/.test(label)
      && !element.closest('#khifaSharedUI')
      && !element.hasAttribute('data-auth-bound')) {
      element.setAttribute('data-auth-bound', 'true');
      element.addEventListener('click', (event) => {
        if (element.tagName === 'BUTTON' || element.getAttribute('href') === '#') {
          event.preventDefault();
          openModal('choose');
        }
      });
    }
  });
}

export async function mountSharedUI({ requiredRole = null, requireAdmin = false } = {}) {
  mountOnce();
  activeRouteGuard = Boolean(requiredRole || requireAdmin);
  try {
    currentContext = await getContext();
  } catch (error) {
    console.error('Khifa session could not be loaded.', error);
    currentContext = null;
  }
  renderNavigation(currentContext);

  if (activeRouteGuard && !currentContext) {
    document.querySelector('main')?.setAttribute('hidden', '');
    openModal('choose', 'سجّل الدخول أو أنشئ حساباً للوصول إلى هذه الصفحة.');
    return null;
  }
  if (currentContext?.suspended && activeRouteGuard) {
    document.querySelector('main')?.setAttribute('hidden', '');
    alert('هذا الحساب موقوف مؤقتاً. تواصل مع إدارة خِفّة.');
    location.replace('index.html');
    return null;
  }
  if (requireAdmin && !currentContext?.adminRole) {
    document.querySelector('main')?.setAttribute('hidden', '');
    alert('هذه الصفحة مخصصة لفريق إدارة خِفّة.');
    location.replace(routeForContext(currentContext));
    return null;
  }
  if (requiredRole && currentContext?.profile?.account_type !== requiredRole) {
    document.querySelector('main')?.setAttribute('hidden', '');
    alert(`هذه الصفحة مخصصة لحساب ${requiredRole === 'seller' ? 'البائع' : 'المشتري'}.`);
    location.replace(routeForContext(currentContext));
    return null;
  }
  return currentContext;
}

export { openModal as openKhifaAuth, closeModal as closeKhifaAuth };
