/**
 * The only script of the site, served as /assets/app.js. It is a fixed string:
 * server values and translated texts arrive through data- attributes.
 * Every block does nothing when its elements are not on the page.
 */
export const APP_SCRIPT = String.raw`
(function toast() {
    const el = document.getElementById('toast');
    if (!el) return;
    try {
        const url = new URL(window.location.href);
        url.searchParams.delete('notice');
        history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch (e) {}
    const close = el.querySelector('[data-toast-close]');
    if (close) close.addEventListener('click', () => el.remove());
    setTimeout(() => {
        el.classList.add('toast--hide');
        setTimeout(() => el.remove(), 300);
    }, Number(el.getAttribute('data-timeout')) || 5000);
})();

(function confirmDialogs() {
    document.querySelectorAll('[data-open-dialog]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const dlg = document.getElementById(btn.getAttribute('data-open-dialog'));
            if (dlg && typeof dlg.showModal === 'function') dlg.showModal();
        });
    });
    document.querySelectorAll('dialog.modal').forEach((dlg) => {
        dlg.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dlg.close()));
        dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
        const input = dlg.querySelector('[data-expect]');
        const submit = dlg.querySelector('button[type=submit]');
        if (input && submit) {
            const expect = input.getAttribute('data-expect').toLowerCase();
            const check = () => { submit.disabled = input.value.trim().toLowerCase() !== expect; };
            input.addEventListener('input', check);
            dlg.addEventListener('close', () => { input.value = ''; check(); });
            check();
        }
    });
})();

(function formatLocalTimes() {
    const lang = document.documentElement.lang;
    const format = (selector, apply) => document.querySelectorAll(selector).forEach((el) => {
        const d = new Date(el.getAttribute('datetime'));
        if (!isNaN(d.getTime())) apply(el, d);
    });
    const fmt = new Intl.DateTimeFormat(lang, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    const shortDate = new Intl.DateTimeFormat(lang, { month: 'numeric', day: 'numeric' });
    const fullDate = new Intl.DateTimeFormat(lang, { dateStyle: 'long' });
    format('time.local-time', (el, d) => { el.textContent = fmt.format(d); });
    format('time.local-full-date', (el, d) => { el.textContent = fullDate.format(d); });
    format('time.local-date', (el, d) => {
        el.textContent = shortDate.format(d);
        el.title = fullDate.format(d);
    });
})();

(function rememberTipsState() {
    const tips = document.getElementById('tips');
    if (!tips) return;
    try {
        if (localStorage.getItem('gitchi.tipsCollapsed') === '1') tips.removeAttribute('open');
        tips.addEventListener('toggle', () => {
            try { localStorage.setItem('gitchi.tipsCollapsed', tips.open ? '0' : '1'); } catch (e) {}
        });
    } catch (e) {}
})();

(function shareSnippet() {
    const share = document.getElementById('share');
    if (!share) return;
    const cardBase = share.getAttribute('data-card-base');
    const dashUrl = share.getAttribute('data-dashboard-url');
    const pick = (name) => document.querySelector('input[name="' + name + '"]:checked').value;
    const snippetEl = document.getElementById('snippet');
    const preview = document.getElementById('share-preview-img');
    const msg = document.getElementById('copy-msg');
    function render() {
        const params = new URLSearchParams();
        if (pick('share-theme') !== 'light') params.set('theme', pick('share-theme'));
        if (pick('share-lang') !== 'en') params.set('lang', pick('share-lang'));
        const qs = params.toString();
        const src = cardBase + (qs ? '?' + qs : '');
        snippetEl.textContent = pick('share-format') === 'html'
            ? '<a href="' + dashUrl + '"><img src="' + src + '" alt="GitChi" width="420" /></a>'
            : '[![GitChi](' + src + ')](' + dashUrl + ')';
        preview.src = src + (qs ? '&' : '?') + 'preview=' + Date.now();
    }
    share.querySelectorAll('.seg input').forEach((el) => el.addEventListener('change', render));
    render();

    let timer;
    function flash(text, ok) {
        msg.textContent = text;
        msg.classList.toggle('is-error', !ok);
        clearTimeout(timer);
        timer = setTimeout(() => { msg.textContent = ''; }, 2500);
    }
    function fallbackCopy(text) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.className = 'clipboard-helper';
        document.body.appendChild(ta);
        ta.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (e) {}
        ta.remove();
        return ok;
    }
    document.getElementById('copy-btn').addEventListener('click', () => {
        const text = snippetEl.textContent;
        const done = () => flash(share.getAttribute('data-copied'), true);
        const fail = () => {
            if (fallbackCopy(text)) return done();
            const range = document.createRange();
            range.selectNodeContents(snippetEl);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            flash(share.getAttribute('data-copy-failed'), false);
        };
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fail);
        else fail();
    });
})();
`;
