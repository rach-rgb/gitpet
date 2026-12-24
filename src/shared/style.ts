import { Locale, TKey, getT } from './i18n';
import { escapeHtml, getSafeLocale } from './security';
import { assetUrl } from './assets';

export type NavKey = 'home' | 'dashboard' | 'hall' | 'guide' | 'onboarding';

/** Whitelisted ?notice= keys that can be shown as a toast after a redirect. */
const NOTICES: Record<string, { key: TKey; kind: 'success' | 'error' }> = {
  private_on: { key: 'notice_private_on', kind: 'success' },
  private_off_relogin: { key: 'notice_private_off_relogin', kind: 'success' },
  pet_created: { key: 'notice_pet_created', kind: 'success' },
  pet_reset: { key: 'notice_pet_reset', kind: 'success' },
  pet_retired: { key: 'notice_pet_retired', kind: 'success' },
  account_deleted: { key: 'notice_account_deleted', kind: 'success' },
  logged_out: { key: 'notice_logged_out', kind: 'success' },
  err_confirm: { key: 'notice_err_confirm', kind: 'error' },
  err_name: { key: 'notice_err_name', kind: 'error' },
  err_generic: { key: 'notice_err_generic', kind: 'error' },
  err_revoke: { key: 'notice_err_revoke', kind: 'error' },
  err_input: { key: 'notice_err_input', kind: 'error' },
};

function renderToast(notice: string | undefined, t: ReturnType<typeof getT>): string {
  const n = notice && Object.hasOwn(NOTICES, notice) ? NOTICES[notice] : undefined;
  if (!n) return '';
  return `
    <div id="toast" class="toast toast--${n.kind}" role="${n.kind === 'error' ? 'alert' : 'status'}" data-timeout="${n.kind === 'error' ? 8000 : 5000}" data-testid="toast">
      <span aria-hidden="true">${n.kind === 'error' ? '⚠️' : '✅'}</span>
      <span>${escapeHtml(t(n.key))}</span>
      <button type="button" class="btn-icon" aria-label="${escapeHtml(t('toast_close'))}" data-toast-close data-testid="toast-close-button">&times;</button>
    </div>`;
}

export function renderLayout(
  title: string,
  content: string,
  user?: { username: string },
  locale: Locale = 'ko',
  active?: NavKey,
  notice?: string,
): string {
  const safeLocale = getSafeLocale(locale);
  const t = getT(safeLocale);
  const current = (key: NavKey) => (active === key ? ' aria-current="page"' : '');
  const otherLocale = safeLocale === 'ko' ? 'en' : 'ko';

  return `
<!DOCTYPE html>
<html lang="${safeLocale}">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(title)} | GitChi</title>
    <link rel="stylesheet" href="${assetUrl('app.css')}">
    <script src="${assetUrl('app.js')}" defer></script>
</head>
<body>
    <header>
        <a href="/" class="logo">👾 GitChi</a>
        <nav aria-label="Main">
            ${user ? `<a href="/dashboard" class="nav-link"${current('dashboard')}>${t('nav_dashboard')}</a>` : ''}
            ${user ? `<a href="/hall-of-fame" class="nav-link"${current('hall')} aria-label="${escapeHtml(t('nav_hall'))}" data-testid="nav-hall-link">🏆<span class="nav-label"> ${t('nav_hall')}</span></a>` : ''}
            <a href="/guide" class="nav-link nav-guide"${current('guide')}>${t('nav_guide')}</a>
            <a href="/api/locale?lang=${otherLocale}" class="btn btn-secondary btn-sm" lang="${otherLocale}" aria-label="${otherLocale === 'en' ? 'Switch to English' : '한국어로 보기'}">
                🌐 <span class="lang-full">${otherLocale === 'en' ? 'English' : '한국어'}</span><span class="lang-short">${otherLocale.toUpperCase()}</span>
            </a>
            ${user ? `
                <form action="/auth/logout" method="POST">
                    <button type="submit" class="btn btn-ghost btn-sm">${t('nav_logout')}</button>
                </form>
            ` : `
                <a href="/auth/login" class="btn btn-sm">${t('nav_login')}</a>
            `}
        </nav>
    </header>
    <main>
        ${content}
    </main>
    ${renderToast(notice, t)}
    <footer>
        &copy; ${new Date().getFullYear()} GitChi Project • Powered by Cloudflare Workers &amp; D1
    </footer>
</body>
</html>
  `.trim();
}
