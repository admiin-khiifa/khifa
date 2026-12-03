export function mountDashboardShell({ sidebarId, backdropId, openButtonId, closeButtonId }) {
  const sidebar = document.getElementById(sidebarId);
  const backdrop = document.getElementById(backdropId);
  const openButton = document.getElementById(openButtonId);
  const closeButton = document.getElementById(closeButtonId);
  if (!sidebar || !backdrop || !openButton) return { close() {}, open() {} };

  const setOpen = (isOpen) => {
    sidebar.classList.toggle('is-open', isOpen);
    backdrop.classList.toggle('is-open', isOpen);
    document.body.classList.toggle('dashboard-sidebar-open', isOpen);
    openButton.setAttribute('aria-expanded', String(isOpen));
  };

  openButton.addEventListener('click', () => setOpen(true));
  closeButton?.addEventListener('click', () => setOpen(false));
  backdrop.addEventListener('click', () => setOpen(false));
  sidebar.addEventListener('click', (event) => {
    if (event.target.closest('[data-dashboard-logout]')) {
      document.getElementById('khifaLogout')?.click();
      setOpen(false);
      return;
    }
    if (event.target.closest('[data-close-sidebar], .dashboard-nav-link')) setOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setOpen(false);
  });
  window.addEventListener('resize', () => {
    if (window.matchMedia('(min-width: 961px)').matches) setOpen(false);
  }, { passive: true });

  return { open: () => setOpen(true), close: () => setOpen(false) };
}
