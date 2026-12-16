import { db } from "./backend.js";
import { auth, login, logout, onUserChanged } from "./auth.js";
import { t, lang, locale, translateDom, setLanguage, LANGUAGE_EVENT } from "./i18n.js";
import { collection, getDocs, setDoc, doc, deleteDoc } from "./database.js";
import {
    createVault,
    unlockVault,
    changeVaultPassword,
    addVaultPasskey,
    unlockVaultWithPasskey,
    removeVaultPasskey,
    passkeysAvailable,
    passkeyPrfSupport,
    encryptJSON,
    decryptJSON
} from "./vault-crypto.js";
(() => {
    'use strict';
    translateDom(document.body);
    const APP_VERSION = '4.2.3';
    const APP_BUILD = new Date(2026, 11, 14);
    function appBuildDate() {
        return APP_BUILD.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }).replace(' г.', '');
    }
    const THEME_KEY = 'startNotes.theme';
    const UI_STYLE_KEY = 'startNotes.uiStyle';
    const UI_STYLE_KEYS = new Set(['classic', 'updated', 'minimal']);
    function readUIStyle() {
        try {
            const saved = localStorage.getItem(UI_STYLE_KEY);
            return UI_STYLE_KEYS.has(saved) ? saved : 'updated';
        }
        catch (e) {
            return 'updated';
        }
    }
    let activeUIStyle = readUIStyle();
    const EDITOR_STYLE_KEY = 'startNotes.editorStyle';
    const EDITOR_STYLE_KEYS = new Set(['classic', 'focus']);
    function readEditorStyle() {
        try {
            const saved = localStorage.getItem(EDITOR_STYLE_KEY);
            return EDITOR_STYLE_KEYS.has(saved) ? saved : 'classic';
        }
        catch (e) {
            return 'classic';
        }
    }
    const FONT_KEY = 'startNotes.fontSize';
    const SEARCH_FILTER_KEY = 'startNotes.searchFilter';
    const TRASH_DAY_OPTIONS = [7, 15, 30];
    const DAY_MS = 24 * 60 * 60 * 1000;
    let trashDays = 15;
    function trashTtl() {
        return trashDays * DAY_MS;
    }
    const VALID_SEARCH_FILTERS = new Set(['all', 'title', 'content', 'tags']);
    const SORT_KEY = 'startNotes.sort';
    const SORT_KEYS = ['created', 'updated', 'title'];
    const SORT_DEFAULT = { key: 'created', dir: 'desc' };
    const NOTE_STATS_KEY = 'startNotes.noteStats';
    let searchFilter = 'all';
    try {
        const savedSearchFilter = localStorage.getItem(SEARCH_FILTER_KEY);
        searchFilter = VALID_SEARCH_FILTERS.has(savedSearchFilter) ? savedSearchFilter : 'all';
    }
    catch (e) { }
    function loadSortState() {
        try {
            const raw = JSON.parse(localStorage.getItem(SORT_KEY));
            if (raw && SORT_KEYS.includes(raw.key) && (raw.dir === 'asc' || raw.dir === 'desc'))
                return { key: raw.key, dir: raw.dir };
        }
        catch (e) { }
        return { ...SORT_DEFAULT };
    }
    let sortState = loadSortState();
    let notes = [];
    let trashedNotes = [];
    let otherNotes = [];
    let otherTrash = [];
    let separateBySignIn = false;
    let savedSeparateBySignIn = false;
    let spaceChangeId = 0;
    let spaceSaving = Promise.resolve();
    let spaceSettingsPromise = null;
    let activeNoteId = null;
    let isLoading = false;
    let selectedNoteIds = new Set();
    let selectionBarEl = null;
    let bulkDeleteNotificationHide = null;
    let settingsFooterResizeObserver = null;
    const $ = sel => document.querySelector(sel);
    const $$ = sel => Array.from(document.querySelectorAll(sel));
    const el = {
        settingsPanel: $('#settingsPanel'),
        sidebarShell: $('.sidebar-shell'),
        sidebarFooter: $('.sidebar-footer'),
        sidebarHeader: $('.sidebar-top > .app-header'),
        footerRow: $('.footer-row'),
        uiStyleOptions: $$('[data-ui-style-choice]'),
        editorStyleOptions: $$('[data-editor-style-choice]'),
        loginBtn: $('#loginBtn'),
        settingsBtn: $('#settingsBtn'),
        closeSettingsBtn: $('#closeSettingsBtn'),
        toolbar: $('.toolbar'),
        toolbarGrip: $('#toolbarGrip'),
        toolbarToggle: $('#toolbarToggle'),
        welcomeScreen: $('#welcomeScreen'),
        welcomeActionArea: $('#welcomeActionArea'),
        newNoteBtn: $('#newNoteBtn'),
        searchInput: $('#searchInput'),
        pinnedHeader: $('#pinnedHeader'),
        pinnedBody: $('#pinnedBody'),
        pinnedNotes: $('#pinnedNotes'),
        pinnedCount: $('#pinnedCount'),
        allNotesCount: $('#allNotesCount'),
        notesList: $('#notesList'),
        noteTitle: $('#noteTitle'),
        fullscreenBtn: $('#fullscreenBtn'),
        fullscreenIcon: $('#fullscreenBtn img'),
        pinNoteBtn: $('#pinNoteBtn'),
        secretNoteBtn: $('#secretNoteBtn'),
        deleteNoteBtn: $('#deleteNoteBtn'),
        noteContent: $('#noteContent'),
        addTagBtn: $('#addTagBtn'),
        noteTags: $('#noteTags'),
        fontSize: $('#fontSize'),
        fontPreview: $('#fontPreview'),
        themeOptions: $$('.theme-option[data-theme]'),
        trashDaysOptions: $$('.trash-days-option'),
        formatButtons: $$('.toolbar-group [data-action]'),
        codeBtn: $('#codeBtn'),
        sidebar: $('.sidebar'),
        trashHeader: $('#trashHeader'),
        trashList: $('#trashList'),
        trashCount: $('#trashCount'),
        body: document.body,
        h1Btn: $('#h1Btn'),
        h2Btn: $('#h2Btn'),
        h3Btn: $('#h3Btn'),
        quoteBtn: $('#quote'),
        listULBtn: $('#listUL'),
        underlineBtns: $$('[data-underline-style]'),
        strikeBtn: $('#strikeBtn'),
        listOLBtn: $('#listOL'),
        checklistBtn: $('#checklistBtn'),
        linkBtn: $('#link'),
        tableBtn: $('#tableBtn'),
        formulaBtn: $('#formulaBtn'),
        findHeaderBtn: $('#findHeaderBtn'),
        findBar: $('#findBar'),
        findInput: $('#findInput'),
        findCount: $('#findCount'),
        findCaseBtn: $('#findCaseBtn'),
        findPrevBtn: $('#findPrevBtn'),
        findNextBtn: $('#findNextBtn'),
        findCloseBtn: $('#findCloseBtn'),
        replaceInput: $('#replaceInput'),
        replaceBtn: $('#replaceBtn'),
        replaceAllBtn: $('#replaceAllBtn'),
        linkToolbarSection: $('#linkToolbarSection'),
        searchFilterBtn: $('#searchFilterBtn'),
        searchSortBtn: $('#searchSortBtn'),
        noteStats: $('#noteStats'),
        noteStatsToggle: $('#noteStatsToggle'),
        providerIconToggle: $('#providerIconToggle'),
        noteSaveStatus: $('#noteSaveStatus'),
        noteSaveRetry: $('#noteSaveRetry'),
        saveStatusToggle: $('#saveStatusToggle'),
        googleSansBtn: $('#googleSansBtn'),
        googleSansToggle: $('#googleSansToggle'),
        spaceSetting: $('#spaceSetting'),
        spaceToggle: $('#spaceToggle'),
        spaceCurrent: $('#spaceCurrent'),
        secretSection: $('#secretSection'),
        secretList: $('#secretList'),
        secretCount: $('#secretCount'),
        secretLockBtn: $('#secretLockBtn'),
        secretHeader: $('#secretHeader'),
        secretBody: $('#secretBody'),
        allNotesHeader: $('#allNotesHeader'),
        allNotesBody: $('#allNotesBody'),
        secretBadge: $('#secretBadge'),
    };
    let currentUser = null;
    let vaultKey = null;
    let vaultMeta = null;
    let vaultMetaLoaded = false;
    let autoLockTimer = null;
    let activeVaultModal = null;
    let passkeySupport = passkeysAvailable();
    const PASSKEY_PRF_KEY = 'startNotes.passkeyPrf';
    function canUsePasskey() {
        return !!(passkeySupport && vaultMeta && vaultMeta.v === 2 && vaultMeta.prfSalt &&
            Array.isArray(vaultMeta.passkeys) && vaultMeta.passkeys.length);
    }
    let authErrorNotification = null;
    const AUTO_LOCK_KEY = 'startNotes.autoLock';
    const AUTO_LOCK_DEFAULT = { enabled: true, minutes: 5 };
    const AUTO_LOCK_PRESETS = [1, 5, 15, 30, 60, 240, 1440];
    function nearestAutoLockPreset(minutes) {
        return AUTO_LOCK_PRESETS.reduce((best, value) => (Math.abs(value - minutes) < Math.abs(best - minutes) ? value : best));
    }
    function loadAutoLockSettings() {
        try {
            const raw = JSON.parse(localStorage.getItem(AUTO_LOCK_KEY));
            if (raw && typeof raw === 'object') {
                const minutes = Math.round(Number(raw.minutes));
                return {
                    enabled: raw.enabled !== false,
                    minutes: Number.isFinite(minutes)
                        ? nearestAutoLockPreset(minutes)
                        : AUTO_LOCK_DEFAULT.minutes
                };
            }
        }
        catch (e) { }
        return { ...AUTO_LOCK_DEFAULT };
    }
    let autoLockSettings = loadAutoLockSettings();
    function autoLockMs() {
        return autoLockSettings.minutes * 60 * 1000;
    }
    function saveAutoLockSettings() {
        try {
            localStorage.setItem(AUTO_LOCK_KEY, JSON.stringify(autoLockSettings));
        }
        catch (e) { }
        if (!vaultKey)
            return;
        if (autoLockSettings.enabled)
            scheduleAutoLock(autoLockMs());
        else
            clearTimeout(autoLockTimer);
    }
    function formatDuration(minutes) {
        const h = Math.floor(minutes / 60);
        const m = minutes % 60;
        if (!h)
            return t('{m} мин', { m });
        if (!m)
            return t('{h} ч', { h });
        return t('{h} ч {m} мин', { h, m });
    }
        function updateAutoLockSummary() {
        const picker = $('#autoLockPicker');
        const value = $('#autoLockValue');
        if (value)
            value.textContent = formatDuration(autoLockSettings.minutes);
        if (!picker)
            return;
        picker.style.setProperty('--i', String(Math.max(0, AUTO_LOCK_PRESETS.indexOf(autoLockSettings.minutes))));
        picker.querySelectorAll('[data-minutes]').forEach(option => {
            const selected = Number(option.dataset.minutes) === autoLockSettings.minutes;
            option.classList.toggle('active', selected);
            option.setAttribute('aria-checked', String(selected));
            option.tabIndex = selected ? 0 : -1;
        });
    }
    function setupAutoLockSettings() {
        const toggle = $('#autoLockToggle');
        const body = $('#autoLockBody');
        const picker = $('#autoLockPicker');
        if (!toggle || !body || !picker)
            return;
        const last = AUTO_LOCK_PRESETS.length - 1;
        let dragging = false;
        const applyToggleState = () => {
            toggle.classList.toggle('active', autoLockSettings.enabled);
            toggle.setAttribute('aria-pressed', String(autoLockSettings.enabled));
            body.classList.toggle('open', autoLockSettings.enabled);
        };
        const choose = minutes => {
            if (!AUTO_LOCK_PRESETS.includes(minutes) || minutes === autoLockSettings.minutes)
                return;
            autoLockSettings.minutes = minutes;
            saveAutoLockSettings();
            updateAutoLockSummary();
        };
        const indexAt = x => {
            const rect = picker.getBoundingClientRect();
            const ratio = (x - rect.left) / rect.width;
            return Math.max(0, Math.min(last, Math.floor(ratio * AUTO_LOCK_PRESETS.length)));
        };
        renderAutoLockPresets();
        picker.addEventListener('pointerdown', e => {
            if (e.pointerType === 'mouse' && e.button !== 0)
                return;
            dragging = true;
            picker.setPointerCapture(e.pointerId);
            choose(AUTO_LOCK_PRESETS[indexAt(e.clientX)]);
        });
        picker.addEventListener('pointermove', e => {
            if (dragging)
                choose(AUTO_LOCK_PRESETS[indexAt(e.clientX)]);
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => {
            picker.addEventListener(type, () => {
                dragging = false;
            });
        });
        picker.addEventListener('click', e => {
            const option = e.target.closest('[data-minutes]');
            if (option)
                choose(Number(option.dataset.minutes));
        });
        picker.addEventListener('keydown', e => {
            const steps = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
            let index = AUTO_LOCK_PRESETS.indexOf(autoLockSettings.minutes);
            if (e.key === 'Home')
                index = 0;
            else if (e.key === 'End')
                index = last;
            else if (steps[e.key])
                index = Math.max(0, Math.min(last, index + steps[e.key]));
            else
                return;
            e.preventDefault();
            choose(AUTO_LOCK_PRESETS[index]);
            const next = picker.querySelector(`[data-minutes="${AUTO_LOCK_PRESETS[index]}"]`);
            if (next)
                next.focus();
        });
        applyToggleState();
        toggle.addEventListener('click', () => {
            autoLockSettings.enabled = !autoLockSettings.enabled;
            applyToggleState();
            saveAutoLockSettings();
        });
    }
    function renderAutoLockPresets() {
        const picker = $('#autoLockPicker');
        if (!picker)
            return;
        picker.style.setProperty('--n', String(AUTO_LOCK_PRESETS.length));
        picker.innerHTML = `
            <span class="autolock-thumb"></span>
            ${AUTO_LOCK_PRESETS.map(minutes => {
                const [amount, ...unit] = formatDuration(minutes).split(' ');
                return `
                    <button type="button" class="autolock-option" role="radio" aria-checked="false" tabindex="-1" data-minutes="${minutes}">
                        <span class="autolock-option-amount">${amount}</span>
                        <span class="autolock-option-unit">${unit.join(' ')}</span>
                    </button>
                `;
            }).join('')}
        `;
        updateAutoLockSummary();
    }
    const COLLAPSE_KEY = 'startNotes.collapsed';
    let collapsedSections = {};
    try {
        collapsedSections = JSON.parse(localStorage.getItem(COLLAPSE_KEY)) || {};
    }
    catch (e) { }
    const COLLAPSIBLE_SECTIONS = {
        pinned: () => [el.pinnedHeader, el.pinnedBody],
        secret: () => [el.secretHeader, el.secretBody],
        all: () => [el.allNotesHeader, el.allNotesBody]
    };
    function setSectionCollapsed(name, collapsed) {
        const [header, body] = COLLAPSIBLE_SECTIONS[name]();
        if (!header || !body)
            return;
        collapsedSections[name] = collapsed;
        header.classList.toggle('collapsed', collapsed);
        body.classList.toggle('collapsed', collapsed);
        try {
            localStorage.setItem(COLLAPSE_KEY, JSON.stringify(collapsedSections));
        }
        catch (e) { }
    }
    function expandSection(name) {
        if (collapsedSections[name])
            setSectionCollapsed(name, false);
    }
    function setupCollapsibleSections() {
        Object.keys(COLLAPSIBLE_SECTIONS).forEach(name => {
            const [header, body] = COLLAPSIBLE_SECTIONS[name]();
            if (!header || !body)
                return;
            body.style.transition = 'none';
            setSectionCollapsed(name, !!collapsedSections[name]);
            void body.offsetHeight;
            body.style.transition = '';
            header.addEventListener('click', e => {
                if (e.target.closest('button'))
                    return;
                setSectionCollapsed(name, !collapsedSections[name]);
            });
        });
    }
    function resetVaultState() {
        vaultKey = null;
        vaultMeta = null;
        vaultMetaLoaded = false;
        clearTimeout(autoLockTimer);
        closeVaultModal();
    }
    function firstOpenNoteId() {
        const note = notes.find(n => !n.secret);
        return note ? note.id : null;
    }
    function pickNextNoteId() {
        const open = notes.filter(n => !n.secret);
        if (!open.length)
            return null;
        return [...open].sort((a, b) => b.updatedAt - a.updatedAt)[0].id;
    }
    function normalizeStoredNote(id, data) {
        const note = { id, ...data };
        if (note.secret) {
            note.pinned = false;
            note.title = '';
            note.content = '';
            note.tags = [];
            note.locked = true;
        }
        return note;
    }
    function scrubSecretNote(note) {
        if (!note.secret)
            return;
        note.title = '';
        note.content = '';
        note.tags = [];
        note.locked = true;
    }
    async function hydrateSecretNotes(list) {
        if (!vaultKey)
            return;
        const key = vaultKey;
        await Promise.all(list.map(async (note) => {
            if (!note.secret || !note.locked || !note.enc)
                return;
            try {
                const payload = await decryptJSON(key, note.enc, note.id);
                note.title = String(payload.title || '');
                note.content = String(payload.content || '');
                note.tags = Array.isArray(payload.tags) ? payload.tags.map(String) : [];
                note.locked = false;
            }
            catch (error) {
                console.error('Не удалось расшифровать заметку', note.id);
                scrubSecretNote(note);
            }
        }));
    }
    async function toStoredNote(note) {
        if (!note.secret)
            return note;
        if (!vaultKey || note.locked) {
            throw new Error('vault-locked');
        }
        const stored = {
            id: note.id,
            secret: true,
            pinned: false,
            createdAt: note.createdAt,
            updatedAt: note.updatedAt,
            ...(note.font ? { font: note.font } : {}),
            ...(note.space ? { space: note.space } : {}),
            enc: await encryptJSON(vaultKey, {
                title: note.title || '',
                content: note.content || '',
                tags: Array.isArray(note.tags) ? note.tags : []
            }, note.id)
        };
        if (note.deletedAt)
            stored.deletedAt = note.deletedAt;
        note.enc = stored.enc;
        return stored;
    }
    async function trashWrite(note) {
        await setDoc(doc(db, "users", currentUser.uid, "trash", note.id), await toStoredNote(note));
    }
    async function loadVaultMeta() {
        if (!currentUser) {
            vaultMeta = null;
            vaultMetaLoaded = false;
            return;
        }
        const snapshot = await getDocs(collection(db, "users", currentUser.uid, "vault"));
        const metaDoc = snapshot.docs.find(d => d.id === 'meta');
        vaultMeta = metaDoc ? metaDoc.data() : null;
        vaultMetaLoaded = true;
    }
    async function saveVaultMeta(meta) {
        await setDoc(doc(db, "users", currentUser.uid, "vault", "meta"), meta);
    }
    const LEGAL_ORIGIN = 'https://cqnotes.pages.dev';
    const LEGAL_SEEN_KEY = 'startNotes.legalSeen.';
    const LEGAL_DOCS = {
        terms: { name: 'Условия использования', open: 'Открыть условия' },
        privacy: { name: 'Политика конфиденциальности', open: 'Открыть политику' }
    };
    let legalNotification = null;
    function readLegalSeen(uid) {
        try {
            const seen = JSON.parse(localStorage.getItem(LEGAL_SEEN_KEY + uid));
            return seen && typeof seen === 'object' ? seen : {};
        }
        catch (e) {
            return {};
        }
    }
    function writeLegalSeen(uid, seen) {
        try {
            localStorage.setItem(LEGAL_SEEN_KEY + uid, JSON.stringify(seen));
        }
        catch (e) { }
    }
    function formatLegalDate(value) {
        const [y, m, d] = String(value).split('-').map(Number);
        return new Date(y, m - 1, d).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }).replace(' г.', '');
    }
    async function checkLegalUpdates(user) {
        if (!user || legalNotification)
            return;
        let data;
        try {
            const response = await fetch('/legal.json', { cache: 'no-cache' });
            if (!response.ok)
                return;
            data = await response.json();
        }
        catch (e) {
            return;
        }
        if (currentUser !== user)
            return;
        const seen = readLegalSeen(user.uid);
        const joined = String(user.createdAt || '').slice(0, 10);
        const latest = {};
        const updated = [];
        Object.keys(LEGAL_DOCS).forEach(key => {
            const doc = data && data[key];
            const current = doc && Array.isArray(doc.versions) && doc.versions[0];
            if (!current || !/^\d{4}-\d{2}-\d{2}$/.test(current.date))
                return;
            latest[key] = current.date;
            const baseline = seen[key] || joined || current.date;
            if (current.date > baseline)
                updated.push({ key, doc, current });
        });
        if (!updated.length) {
            writeLegalSeen(user.uid, { ...seen, ...latest });
            return;
        }
        const title = updated.length > 1
            ? t('Обновились условия и политика конфиденциальности')
            : updated[0].key === 'terms'
                ? t('Обновились условия использования')
                : t('Обновилась политика конфиденциальности');
        const lines = updated.map(({ key, current }) => {
            const summary = current.summary && (current.summary[lang] || current.summary.ru);
            return `
                <div class="notification-text"><span><strong>${escapeHtml(t(LEGAL_DOCS[key].name))}</strong> · ${escapeHtml(t('действует с {date}', { date: formatLegalDate(current.date) }))}${summary ? `. ${escapeHtml(summary)}` : ''}</span></div>
            `;
        }).join('');
        const buttons = updated.map(({ key, doc }) => `
            <button class="notification-cancel" type="button" data-legal-open="${escapeHtml(doc.path || '/' + key)}">${t(LEGAL_DOCS[key].open)}</button>
        `).join('');
        const { el: n, hide } = showNotification(`
            <div class="notification-title">${title}</div>
            ${lines}
            <div class="notification-actions">
                ${buttons}
                <button class="notification-confirm" type="button">${t('Понятно')}</button>
            </div>
        `);
        legalNotification = { el: n, hide };
        n.querySelectorAll('[data-legal-open]').forEach(btn => {
            btn.addEventListener('click', () => window.open(new URL(btn.dataset.legalOpen, LEGAL_ORIGIN).href, '_blank', 'noopener,noreferrer'));
        });
        n.querySelector('.notification-confirm').addEventListener('click', () => {
            writeLegalSeen(user.uid, { ...readLegalSeen(user.uid), ...latest });
            hide();
            legalNotification = null;
        });
    }
    function showToast(title, text, ms = 4500, kind = '') {
        if (!text)
            return { el: null, hide() { } };
        const toast = showNotification(`
            <div class="notification-title">${escapeHtml(title)}</div>
            <div class="notification-text">${escapeHtml(text)}</div>
        `);
        if (kind)
            toast.el.classList.add(`notification-${kind}`);
        setTimeout(toast.hide, ms);
        return toast;
    }
    function showErrorToast(title, text, ms = 6000) {
        return showToast(title, text, ms, 'error');
    }
    function showAuthErrorNotification() {
        if (authErrorNotification)
            return;
        const { el: n, hide } = showNotification(`
            <div class="notification-title">${t('Нужно войти заново')}</div>
            <div class="notification-text">${t('Сессия завершилась или доступ к заметкам закрыт. После входа всё вернётся на место.')}</div>
            <div class="notification-actions">
                <button class="notification-cancel" type="button">${t('Закрыть')}</button>
                <button class="notification-confirm" type="button">${t('Войти')}</button>
            </div>
        `);
        n.classList.add('notification-auth', 'notification-error');
        authErrorNotification = { el: n, hide };
        const dismiss = () => {
            hide();
            authErrorNotification = null;
        };
        n.querySelector('.notification-cancel').addEventListener('click', dismiss);
        n.querySelector('.notification-confirm').addEventListener('click', () => {
            dismiss();
            openAccountPanel('login', { title: t('Нужно войти заново') });
        });
    }
    function updateSecretBadge(note, inTrash = false) {
        const isSecret = !!(note && note.secret);
        el.secretBadge.hidden = !isSecret;
        el.pinNoteBtn.hidden = !note || isSecret || inTrash;
        el.secretNoteBtn.hidden = !note || inTrash;
        el.secretNoteBtn.classList.toggle('active', isSecret);
        el.deleteNoteBtn.hidden = !note || inTrash;
        el.findHeaderBtn.hidden = !note;
    }
    function scheduleAutoLock(ms) {
        clearTimeout(autoLockTimer);
        autoLockTimer = setTimeout(() => lockVault({ auto: true }), ms);
    }
    function bumpAutoLock() {
        if (vaultKey && autoLockSettings.enabled)
            scheduleAutoLock(autoLockMs());
    }
    async function lockVault({ auto = false } = {}) {
        if (!vaultKey)
            return true;
        clearTimeout(autosaveTimer);
        const active = getNote(activeNoteId);
        if (active && active.secret && !active.locked) {
            const saved = await persistActiveNote();
            if (!saved) {
                showErrorToast(t('Хранилище не заблокировано'), t('Секретная заметка не сохранилась, а без этого хранилище не закрывается.'), 6000);
                if (auto)
                    scheduleAutoLock(30 * 1000);
                return false;
            }
        }
        const secretWasOpen = !!(active && active.secret) ||
            !!(getTrashedNote(activeNoteId) && getTrashedNote(activeNoteId).secret);
        vaultKey = null;
        clearTimeout(autoLockTimer);
        [notes, trashedNotes, otherNotes, otherTrash].forEach(list => list.forEach(scrubSecretNote));
        document.querySelectorAll('.notification-undo').forEach(btn => {
            const n = btn.closest('.notification');
            if (n)
                n.remove();
        });
        if (secretWasOpen) {
            activeNoteId = pickNextNoteId();
            removeTrashBanner();
            renderEditor();
        }
        renderNotesList();
        renderTrash();
        if (auto) {
            showToast(t('Хранилище заблокировано'), t('Секретные заметки закрыты из-за неактивности.'));
        }
        return true;
    }
    function afterVaultUnlocked() {
        if (autoLockSettings.enabled)
            scheduleAutoLock(autoLockMs());
        renderNotesList();
        renderTrash();
    }
    async function requestUnlock(options = {}) {
        if (vaultKey)
            return true;
        if (!currentUser)
            return false;
        if (!vaultMetaLoaded) {
            try {
                await loadVaultMeta();
            }
            catch (error) {
                handleFirebaseError(error);
                showErrorToast(t('Хранилище недоступно'), t('Данные хранилища не загрузились с сервера.'));
                return false;
            }
        }
        return openVaultModal(vaultMeta ? 'unlock' : 'setup', options);
    }
    async function resetVault() {
        const uid = currentUser.uid;
        const noteIds = [...notes, ...otherNotes].filter(n => n.secret).map(n => n.id);
        const trashIds = [...trashedNotes, ...otherTrash].filter(n => n.secret).map(n => n.id);
        await Promise.all([
            ...noteIds.map(id => deleteDoc(doc(db, "users", uid, "notes", id))),
            ...trashIds.map(id => deleteDoc(doc(db, "users", uid, "trash", id)))
        ]);
        await deleteDoc(doc(db, "users", uid, "vault", "meta"));
        notes = notes.filter(n => !n.secret);
        trashedNotes = trashedNotes.filter(n => !n.secret);
        otherNotes = otherNotes.filter(n => !n.secret);
        otherTrash = otherTrash.filter(n => !n.secret);
        vaultKey = null;
        vaultMeta = null;
        vaultMetaLoaded = true;
        clearTimeout(autoLockTimer);
        if (!getNote(activeNoteId) && !getTrashedNote(activeNoteId)) {
            activeNoteId = pickNextNoteId();
        }
        removeTrashBanner();
        renderEditor();
        renderNotesList();
        renderTrash();
    }
    function closeVaultModal() {
        if (activeVaultModal)
            activeVaultModal.close(false, false);
    }
    const COMMON_PASSWORDS = new Set([
        '12345678', '123456789', '1234567890', '87654321', '11111111', '00000000',
        '12341234', '11223344', '12121212', '123123123', '11112222', '88888888',
        'password', 'password1', 'password123', 'passw0rd', 'qwerty123', 'qwertyuiop',
        'iloveyou', 'sunshine', 'princess', 'football', 'baseball', 'superman',
        'trustno1', 'welcome1', 'admin123', 'abc12345', 'abcd1234', 'aa123456',
        'qwe12345', 'q1w2e3r4', '1q2w3e4r', '1qaz2wsx', 'zaq12wsx', 'asdf1234',
        'qwerty12', 'letmein1', 'parol123', 'пароль12', 'пароль123', 'йцукенгш'
    ]);
    const PASSWORD_SEQUENCES = [
        '01234567890',
        'abcdefghijklmnopqrstuvwxyz',
        'абвгдеёжзийклмнопрстуфхцчшщъыьэюя',
        'qwertyuiopasdfghjklzxcvbnm',
        'йцукенгшщзхъфывапролджэячсмитьбю',
        '1q2w3e4r5t6y7u8i9o0p',
        '1qaz2wsx3edc4rfv5tgb6yhn7ujm'
    ];
    function isSequence(s) {
        return PASSWORD_SEQUENCES.some(seq => seq.includes(s) || [...seq].reverse().join('').includes(s));
    }
    function passwordAdvice(password) {
        const p = String(password).normalize('NFKC');
        if (p.length < 8)
            return '';
        const lower = p.toLowerCase();
        if (COMMON_PASSWORDS.has(lower)) {
            return t('Это один из самых распространённых паролей: его проверяют первым.');
        }
        if (/^(.)\1+$/u.test(p)) {
            return t('Пароль из одного повторяющегося символа подбирается за секунды.');
        }
        if (/^(.{2,4})\1+$/u.test(p)) {
            return t('Пароль из повторяющегося фрагмента легко подобрать.');
        }
        if (isSequence(lower)) {
            return t('Последовательности вроде 12345678, abcdefgh или qwertyui подбирают одними из первых.');
        }
        if (/^\d+$/.test(p) && p.length < 12) {
            return t('Пароль только из цифр подбирается быстро. Стоит добавить другие символы.');
        }
        const kinds = [/[\p{Ll}\p{Lo}]/u, /\p{Lu}/u, /\p{N}/u, /[^\p{L}\p{N}]/u]
            .filter(re => re.test(p)).length;
        if (p.length < 12 && kinds < 3) {
            return t('Пароль коротковат. Надёжнее : от 12 символов или фраза из нескольких слов.');
        }
        return '';
    }
    const EYE_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor"><path d="M12 9a3.02 3.02 0 0 0-3 3c0 1.642 1.358 3 3 3 1.641 0 3-1.358 3-3 0-1.641-1.359-3-3-3z"/><path d="M12 5c-7.633 0-9.927 6.617-9.948 6.684L1.946 12l.105.316C2.073 12.383 4.367 19 12 19s9.927-6.617 9.948-6.684l.106-.316-.105-.316C21.927 11.617 19.633 5 12 5zm0 12c-5.351 0-7.424-3.846-7.926-5C4.578 10.842 6.652 7 12 7c5.351 0 7.424 3.846 7.926 5-.504 1.158-2.578 5-7.926 5z"/></svg>';
    const EYE_OFF_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor"><path d="M12 19c.946 0 1.81-.103 2.598-.281l-1.757-1.757c-.273.021-.55.038-.841.038-5.351 0-7.424-3.846-7.926-5a8.642 8.642 0 0 1 1.508-2.297L4.184 8.305c-1.538 1.667-2.121 3.346-2.132 3.379a.994.994 0 0 0 0 .633C2.073 12.383 4.367 19 12 19zm0-14c-1.837 0-3.346.396-4.604.981L3.707 2.293 2.293 3.707l18 18 1.414-1.414-3.319-3.319c2.614-1.951 3.547-4.615 3.561-4.657a.994.994 0 0 0 0-.633C21.927 11.617 19.633 5 12 5zm4.972 10.558-2.28-2.28c.19-.39.308-.819.308-1.278 0-1.641-1.359-3-3-3-.459 0-.888.118-1.277.309L8.915 7.501A9.26 9.26 0 0 1 12 7c5.351 0 7.424 3.846 7.926 5-.302.692-1.166 2.342-2.954 3.558z"/></svg>';
    function passwordFieldHtml(name, placeholder, autocomplete, group = name) {
        return `
            <div class="secret-inline-input">
                <input class="secret-inline-field" type="password" name="${name}" data-group="${group}" placeholder="${placeholder}" autocomplete="${autocomplete}" autocapitalize="off" spellcheck="false">
                <button type="button" class="secret-eye-btn" data-eye="${group}">${EYE_ICON}</button>
            </div>
        `;
    }
    function openVaultModal(initialMode, options = {}) {
        return new Promise(resolve => {
            closeVaultModal();
            closeSettings();
            closeAccountPanel();
            expandSection('secret');
            const screen = !!options.forNote && el.body.classList.contains('editor-fullscreen') && window.innerWidth <= 760;
            const returnToEditor = !screen && el.body.classList.contains('editor-fullscreen');
            if (returnToEditor) {
                el.body.classList.remove('editor-fullscreen');
                updateFullscreenIcon();
            }
            const panel = document.createElement('div');
            panel.className = 'secret-inline-panel';
            panel.innerHTML = '<div class="secret-inline-card"></div>';
            const card = panel.firstElementChild;
            let busy = false;
            let settled = false;
            let pendingPassword = '';
            let failCount = 0;
            let blockedUntil = 0;
            let countdownTimer = null;
            const currentCheck = { token: 0, value: '', result: undefined };
            function close(result, restore = true) {
                if (settled)
                    return;
                settled = true;
                pendingPassword = '';
                currentCheck.token++;
                stopCountdown();
                activeVaultModal = null;
                document.removeEventListener('keydown', onKeydown, true);
                if (screen) {
                    renderSecretSection();
                    const leave = () => {
                        resolve(result);
                        host.classList.remove('visible');
                        setTimeout(() => host.remove(), 260);
                    };
                    if (result && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                        host.classList.add('sealed');
                        setTimeout(leave, 650);
                    }
                    else
                        leave();
                    return;
                }
                const finish = () => {
                    panel.remove();
                    renderSecretSection();
                    if (restore && returnToEditor && (getNote(activeNoteId) || getTrashedNote(activeNoteId))) {
                        el.body.classList.add('editor-fullscreen');
                        updateFullscreenIcon();
                    }
                    resolve(result);
                };
                const animate = restore && panel.isConnected &&
                    !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                if (!animate) {
                    finish();
                    return;
                }
                panel.style.height = `${panel.offsetHeight}px`;
                void panel.offsetHeight;
                panel.classList.add('closing');
                setTimeout(finish, 320);
            }
            function onKeydown(e) {
                if (e.key === 'Escape' && !busy) {
                    e.preventDefault();
                    close(false);
                }
            }
            function setError(message) {
                const box = card.querySelector('.secret-inline-error');
                if (box)
                    box.textContent = message || '';
            }
            function setHint(message) {
                const box = card.querySelector('.secret-inline-hint');
                if (box)
                    box.textContent = message || '';
            }
            function setBusy(value, label) {
                busy = value;
                card.querySelectorAll('input, button').forEach(x => {
                    x.disabled = value;
                });
                const confirmBtn = card.querySelector('.notification-confirm');
                if (!confirmBtn)
                    return;
                if (value) {
                    confirmBtn.dataset.label = confirmBtn.textContent;
                    confirmBtn.textContent = label;
                }
                else if (confirmBtn.dataset.label) {
                    confirmBtn.textContent = confirmBtn.dataset.label;
                }
            }
            function shake() {
                card.classList.remove('shake');
                void card.offsetWidth;
                card.classList.add('shake');
            }
            function stopCountdown() {
                clearInterval(countdownTimer);
                countdownTimer = null;
            }
            function startCountdown() {
                stopCountdown();
                const submitBtn = card.querySelector('.notification-confirm');
                const tick = () => {
                    const left = Math.ceil((blockedUntil - Date.now()) / 1000);
                    if (left <= 0) {
                        stopCountdown();
                        setError('');
                        if (submitBtn && !busy)
                            submitBtn.disabled = false;
                        return;
                    }
                    setError(t('Слишком много попыток. Следующая : через {left} сек.', { left }));
                    if (submitBtn)
                        submitBtn.disabled = true;
                };
                tick();
                countdownTimer = setInterval(tick, 250);
            }
            function submitNext(form) {
                const password = form.elements.password.value;
                const repeat = form.elements.confirm.value;
                if (password.length < 8) {
                    setError(t('Пароль должен быть не короче 8 символов.'));
                    form.elements.password.focus();
                    return;
                }
                if (password !== repeat) {
                    setError(t('Пароли не совпадают.'));
                    form.elements.confirm.focus();
                    return;
                }
                pendingPassword = password;
                show('confirm');
            }
            async function submitCreate() {
                if (!pendingPassword) {
                    show('setup');
                    return;
                }
                if (!navigator.onLine) {
                    setError(t('Нет подключения к интернету.'));
                    return;
                }
                setError('');
                setBusy(true, t('Создание…'));
                try {
                    await loadVaultMeta();
                    if (vaultMeta) {
                        pendingPassword = '';
                        setBusy(false);
                        show('unlock', t('Хранилище уже создано на другом устройстве. Введите его пароль.'));
                        return;
                    }
                    const { meta, key } = await createVault(pendingPassword);
                    await saveVaultMeta(meta);
                    pendingPassword = '';
                    vaultMeta = meta;
                    vaultMetaLoaded = true;
                    vaultKey = key;
                    afterVaultUnlocked();
                    close(true);
                }
                catch (error) {
                    console.error(error);
                    setBusy(false);
                    setError(t('Хранилище не создано: сервер не сохранил данные.'));
                }
            }
            async function submitUnlock(form) {
                const input = form.elements.password;
                const password = input.value;
                if (!password) {
                    setError(t('Введите пароль.'));
                    return;
                }
                if (Date.now() < blockedUntil) {
                    startCountdown();
                    return;
                }
                setError('');
                setBusy(true, t('Проверка…'));
                let result = null;
                try {
                    result = await unlockVault(password, vaultMeta);
                }
                catch (error) {
                    console.error(error);
                    setBusy(false);
                    setError(t('Данные хранилища повреждены.'));
                    return;
                }
                if (!result) {
                    failCount++;
                    if (failCount >= 3) {
                        blockedUntil = Date.now() + Math.min(2000 * 2 ** (failCount - 3), 30000);
                    }
                    setBusy(false);
                    input.value = '';
                    shake();
                    input.focus();
                    if (Date.now() < blockedUntil)
                        startCountdown();
                    else
                        setError(t('Неверный пароль.'));
                    return;
                }
                if (result.upgradedMeta) {
                    try {
                        await loadVaultMeta();
                        if (vaultMeta && vaultMeta.v === 1) {
                            await saveVaultMeta(result.upgradedMeta);
                            vaultMeta = result.upgradedMeta;
                        }
                    }
                    catch (error) {
                        console.error(error);
                    }
                }
                await finishUnlock(result.key);
            }
            async function submitReset() {
                setError('');
                setBusy(true, t('Удаление…'));
                try {
                    await resetVault();
                    if (screen && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                        host.classList.add('wiping');
                        await new Promise(r => setTimeout(r, 1000));
                    }
                    close(false);
                    showToast(t('Хранилище сброшено'), t('Секретные заметки удалены. Можно создать новое.'), 4500, 'danger');
                }
                catch (error) {
                    console.error(error);
                    setBusy(false);
                    setError(t('Сброс не завершился. Часть секретных заметок могла быть уже удалена.'));
                }
            }
            function setFieldState(input, state, message) {
                input.classList.toggle('is-valid', state === 'valid');
                input.classList.toggle('is-invalid', state === 'invalid');
                const note = card.querySelector(`[data-note="${input.name}"]`);
                if (note) {
                    note.textContent = message || '';
                    note.dataset.state = state || '';
                }
            }
            async function verifyCurrentPassword(input) {
                const value = input.value;
                if (!value || !vaultMeta)
                    return null;
                if (currentCheck.value === value && currentCheck.result !== undefined) {
                    setFieldState(input, currentCheck.result ? 'valid' : 'invalid', currentCheck.result ? '' : t('Текущий пароль неверный.'));
                    return currentCheck.result;
                }
                const token = ++currentCheck.token;
                setFieldState(input, 'checking', t('Проверка…'));
                let result = null;
                try {
                    result = await unlockVault(value, vaultMeta);
                }
                catch (error) {
                    console.error(error);
                }
                if (token !== currentCheck.token || input.value !== value)
                    return result;
                currentCheck.value = value;
                currentCheck.result = result;
                setFieldState(input, result ? 'valid' : 'invalid', result ? '' : t('Текущий пароль неверный.'));
                if (!result)
                    shake();
                return result;
            }
            async function submitChangePassword(form) {
                const currentPassword = form.elements.currentPassword.value;
                const nextPassword = form.elements.newPassword.value;
                const repeatPassword = form.elements.confirm.value;
                if (!currentPassword) {
                    setError(t('Введите текущий пароль.'));
                    form.elements.currentPassword.focus();
                    return;
                }
                if (nextPassword.length < 8) {
                    setError(t('Новый пароль должен быть не короче 8 символов.'));
                    form.elements.newPassword.focus();
                    return;
                }
                if (nextPassword !== repeatPassword) {
                    setError(t('Новые пароли не совпадают.'));
                    form.elements.confirm.focus();
                    return;
                }
                if (nextPassword === currentPassword) {
                    setError(t('Новый пароль должен отличаться от текущего.'));
                    form.elements.newPassword.focus();
                    return;
                }
                if (!navigator.onLine) {
                    setError(t('Нет подключения к интернету.'));
                    return;
                }
                if (currentCheck.value === currentPassword && currentCheck.result === null) {
                    setFieldState(form.elements.currentPassword, 'invalid', t('Текущий пароль неверный.'));
                    shake();
                    form.elements.currentPassword.focus();
                    return;
                }
                setError('');
                setBusy(true, t('Изменение…'));
                try {
                    await loadVaultMeta();
                    const verified = vaultMeta ? await unlockVault(currentPassword, vaultMeta) : null;
                    if (!verified) {
                        setBusy(false);
                        currentCheck.value = currentPassword;
                        currentCheck.result = null;
                        setFieldState(form.elements.currentPassword, 'invalid', t('Текущий пароль неверный.'));
                        shake();
                        form.elements.currentPassword.focus();
                        return;
                    }
                    const base = verified.upgradedMeta || vaultMeta;
                    const nextMeta = await changeVaultPassword(base, vaultKey, nextPassword);
                    await saveVaultMeta(nextMeta);
                    vaultMeta = nextMeta;
                    close(true);
                }
                catch (error) {
                    console.error(error);
                    setBusy(false);
                    setError(t('Пароль не изменён, действует прежний.'));
                }
            }
            async function finishUnlock(key) {
                vaultKey = key;
                try {
                    await hydrateSecretNotes([...notes, ...trashedNotes, ...otherNotes, ...otherTrash]);
                }
                catch (error) {
                    console.error(error);
                }
                afterVaultUnlocked();
                close(true);
            }
            async function submitPasskeyUnlock() {
                setError('');
                setBusy(true, t('Ожидание ключа доступа…'));
                let key = null;
                try {
                    key = await unlockVaultWithPasskey(vaultMeta);
                }
                catch (error) {
                    setBusy(false);
                    const name = error && error.name;
                    const message = error && error.message;
                    if (name !== 'NotAllowedError' && name !== 'AbortError')
                        console.error(error);
                    if (message === 'vault: prf unsupported') {
                        try {
                            localStorage.setItem(PASSKEY_PRF_KEY, 'no');
                        }
                        catch (e) { }
                        passkeySupport = false;
                        card.querySelector('[data-act="passkey"]')?.remove();
                        setError(t('Открытие по ключу доступа здесь не поддерживается. Хранилище открывается паролем.'));
                    }
                    else if (name === 'NotAllowedError' || name === 'AbortError')
                        setError(t('Вход по ключу доступа отменён или ключ не найден.'));
                    else if (message === 'vault: unknown passkey')
                        setError(t('Выбранный ключ доступа не привязан к хранилищу.'));
                    else
                        setError(t('Ключ доступа не открыл хранилище. Пароль по-прежнему работает.'));
                    return;
                }
                await finishUnlock(key);
            }
            async function submitAddPasskey() {
                if (!navigator.onLine) {
                    setError(t('Нет подключения к интернету.'));
                    return;
                }
                setError('');
                setBusy(true, t('Ожидание ключа доступа…'));
                try {
                    await loadVaultMeta();
                    if (!vaultMeta || vaultMeta.v !== 2) {
                        throw new Error('vault: bad meta');
                    }
                    const nextMeta = await addVaultPasskey(vaultMeta, vaultKey, {
                        id: currentUser.uid,
                        name: currentUser.email || currentUser.displayName || 'notes',
                        displayName: currentUser.displayName || currentUser.email || 'notes'
                    });
                    await saveVaultMeta(nextMeta);
                    vaultMeta = nextMeta;
                    setBusy(false);
                    show('passkeys');
                    showToast(t('Ключ доступа добавлен'), t('Теперь хранилище можно открыть без пароля.'));
                }
                catch (error) {
                    setBusy(false);
                    const name = error && error.name;
                    if (name === 'NotAllowedError' || name === 'AbortError')
                        return;
                    console.error(error);
                    if (name === 'InvalidStateError')
                        setError(t('Ключ доступа уже привязан к хранилищу.'));
                    else if (name === 'SecurityError')
                        setError(t('Ключи доступа работают только на домене сервиса по HTTPS.'));
                    else if (error && error.message === 'vault: prf unsupported')
                        setError(t('Ключ доступа не поддерживает шифрование, поэтому его не привязать. Хранилище открывается паролем.'));
                    else
                        setError(t('Ключ доступа не привязан к хранилищу.'));
                }
            }
            async function removePasskey(id) {
                setError('');
                setBusy(true, t('Сохранение…'));
                try {
                    await loadVaultMeta();
                    const nextMeta = removeVaultPasskey(vaultMeta, id);
                    await saveVaultMeta(nextMeta);
                    vaultMeta = nextMeta;
                    setBusy(false);
                    show('passkeys');
                    showToast(t('Ключ доступа убран'), t('С устройства его можно удалить в настройках системы или менеджера паролей.'), 6000);
                }
                catch (error) {
                    console.error(error);
                    setBusy(false);
                    setError(t('Ключ доступа остался привязан к хранилищу.'));
                }
            }
            function show(mode, notice) {
                stopCountdown();
                if (mode === 'setup') {
                    card.innerHTML = `
                        <div class="secret-inline-step">${t('шаг 1 из 2')}</div>
                        <h3 class="secret-inline-title" tabindex="-1">${t('Создать секретное хранилище')}</h3>
                        <p class="secret-inline-text">${t('Секретные заметки шифруются на этом устройстве ещё до отправки на сервер. Без пароля их не прочитать.')}</p>
                        <form class="secret-inline-form" novalidate>
                            ${passwordFieldHtml('password', t('Пароль (от 8 символов)'), 'new-password', 'new')}
                            <div class="secret-inline-hint" aria-live="polite"></div>
                            ${passwordFieldHtml('confirm', t('Пароль ещё раз'), 'new-password', 'new')}
                            <div class="secret-inline-error" role="alert"></div>
                            <div class="notification-actions secret-inline-actions">
                                <button type="button" class="notification-cancel" data-act="cancel">${t('Отмена')}</button>
                                <button type="submit" class="notification-confirm">${t('Далее')}</button>
                            </div>
                        </form>
                    `;
                }
                else if (mode === 'confirm') {
                    card.innerHTML = `
                        <div class="secret-inline-step">${t('шаг 2 из 2')}</div>
                        <h3 class="secret-inline-title" tabindex="-1">${t('Запомните пароль')}</h3>
                        <div class="secret-inline-callout">${t('Если вы забудете пароль, доступ к секретным заметкам будет потерян. Сохраните его в менеджере паролей или запишите.')}</div>
                        <form class="secret-inline-form" novalidate>
                            <div class="secret-inline-hint" aria-live="polite"></div>
                            <div class="secret-inline-error" role="alert"></div>
                            <div class="notification-actions secret-inline-actions">
                                <button type="button" class="notification-cancel" data-act="back-setup">${t('Назад')}</button>
                                <button type="submit" class="notification-confirm">${t('Подтвердить')}</button>
                            </div>
                        </form>
                    `;
                    const advice = passwordAdvice(pendingPassword);
                    if (advice)
                        setHint(`${advice} ${t('Чтобы сменить пароль, вернитесь назад.')}`);
                }
                else if (mode === 'unlock') {
                    card.innerHTML = `
                        <h3 class="secret-inline-title" tabindex="-1">${t('Разблокировать хранилище')}</h3>
                        <p class="secret-inline-text"></p>
                        ${canUsePasskey() ? '<button type="button" class="secret-passkey-btn" data-act="passkey">' + t('Открыть с ключом доступа') + '</button>' : ''}
                        <form class="secret-inline-form" novalidate>
                            ${passwordFieldHtml('password', t('Пароль'), 'current-password')}
                            <button type="button" class="secret-link-btn secret-forgot-btn" data-act="forgot">${t('Забыли пароль?')}</button>
                            <div class="secret-inline-error" role="alert"></div>
                            <div class="notification-actions secret-inline-actions">
                                <button type="button" class="notification-cancel" data-act="cancel">${t('Отмена')}</button>
                                <button type="submit" class="notification-confirm">${screen ? t('Далее') : t('Открыть')}</button>
                            </div>
                        </form>
                    `;
                    const noticeEl = card.querySelector('.secret-inline-text');
                    if (!notice && screen)
                        notice = t('После разблокировки заметка станет секретной.');
                    if (notice)
                        noticeEl.textContent = notice;
                    else
                        noticeEl.remove();
                }
                else if (mode === 'change-password') {
                    card.innerHTML = `
                        <h3 class="secret-inline-title" tabindex="-1">${t('Сменить пароль хранилища')}</h3>
                        <form class="secret-inline-form" novalidate>
                            ${passwordFieldHtml('currentPassword', t('Текущий пароль'), 'current-password', 'current')}
                            <div class="secret-field-note" data-note="currentPassword"></div>
                            ${passwordFieldHtml('newPassword', t('Новый пароль (от 8 символов)'), 'new-password', 'new')}
                            <div class="secret-inline-hint" aria-live="polite"></div>
                            ${passwordFieldHtml('confirm', t('Новый пароль ещё раз'), 'new-password', 'new')}
                            <div class="secret-inline-error" role="alert"></div>
                            <div class="notification-actions secret-inline-actions">
                                <button type="button" class="notification-cancel" data-act="cancel">${t('Отмена')}</button>
                                <button type="submit" class="notification-confirm">${t('Сменить пароль')}</button>
                            </div>
                        </form>
                    `;
                }
                else if (mode === 'passkeys') {
                    const passkeys = (vaultMeta && vaultMeta.passkeys) || [];
                    card.innerHTML = `
                        <h3 class="secret-inline-title" tabindex="-1">${t('Вход по ключу доступа')}</h3>
                        <p class="secret-inline-text">${t('Хранилище открывается через Face ID, Touch ID или PIN устройства. Пароль остаётся запасным способом.')}</p>
                        ${passkeys.length ? `<div class="secret-passkey-list">${passkeys.map(p => `
                            <div class="secret-passkey-item">
                                <div class="secret-passkey-info">
                                    <strong>${escapeHtml(p.label || t('Ключ доступа'))}</strong>
                                    <span>${formatDate(p.createdAt)}</span>
                                </div>
                                <button type="button" class="secret-link-btn" data-remove-passkey="${escapeHtml(p.id)}">${t('убрать')}</button>
                            </div>
                        `).join('')}</div>` : ''}
                        <form class="secret-inline-form" novalidate>
                            <div class="secret-inline-error" role="alert"></div>
                            <div class="notification-actions secret-inline-actions">
                                <button type="button" class="notification-cancel" data-act="cancel">${t('Закрыть')}</button>
                                <button type="submit" class="notification-confirm">${t('Добавить ключ доступа')}</button>
                            </div>
                        </form>
                    `;
                }
                else {
                    card.innerHTML = `
                        <h3 class="secret-inline-title" tabindex="-1">${t('Сбросить хранилище?')}</h3>
                        <p class="secret-inline-text">${t('Все секретные заметки, включая корзину, будут удалены навсегда, а пароль сброшен. Восстановить их невозможно.')}</p>
                        <form class="secret-inline-form" novalidate>
                            <div class="secret-inline-error" role="alert"></div>
                            <div class="notification-actions secret-inline-actions">
                                <button type="button" class="notification-cancel" data-act="back-unlock">${t('Назад')}</button>
                                <button type="submit" class="notification-confirm danger">${t('Удалить всё')}</button>
                            </div>
                        </form>
                    `;
                }
                card.classList.remove('swap');
                void card.offsetWidth;
                card.classList.add('swap');
                const form = card.querySelector('form');
                form.addEventListener('submit', e => {
                    e.preventDefault();
                    if (busy)
                        return;
                    if (mode === 'setup')
                        submitNext(form);
                    if (mode === 'confirm')
                        submitCreate();
                    if (mode === 'unlock')
                        submitUnlock(form);
                    if (mode === 'change-password')
                        submitChangePassword(form);
                    if (mode === 'reset')
                        submitReset();
                    if (mode === 'passkeys')
                        submitAddPasskey();
                });
                card.querySelectorAll('[data-remove-passkey]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        if (!busy)
                            removePasskey(btn.dataset.removePasskey);
                    });
                });
                card.querySelectorAll('[data-act]').forEach(btn => {
                    btn.addEventListener('click', () => {
                        if (busy)
                            return;
                        const act = btn.dataset.act;
                        if (act === 'cancel')
                            close(false);
                        if (act === 'forgot')
                            show('reset');
                        if (act === 'passkey')
                            submitPasskeyUnlock();
                        if (act === 'back-unlock')
                            show('unlock');
                        if (act === 'back-setup')
                            show('setup');
                    });
                });
                card.querySelectorAll('[data-eye]').forEach(eye => {
                    eye.addEventListener('mousedown', e => e.preventDefault());
                    eye.addEventListener('click', () => {
                        const group = eye.dataset.eye;
                        const fields = card.querySelectorAll(`.secret-inline-field[data-group="${group}"]`);
                        const reveal = fields[0].type === 'password';
                        fields.forEach(f => { f.type = reveal ? 'text' : 'password'; });
                        card.querySelectorAll(`[data-eye="${group}"]`).forEach(b => {
                            b.innerHTML = reveal ? EYE_OFF_ICON : EYE_ICON;
                            b.classList.toggle('active', reveal);
                        });
                    });
                });
                if (mode === 'setup') {
                    const pwd = form.elements.password;
                    const rep = form.elements.confirm;
                    if (pendingPassword) {
                        pwd.value = pendingPassword;
                        rep.value = pendingPassword;
                        pendingPassword = '';
                    }
                    const updateAdvice = () => setHint(passwordAdvice(pwd.value));
                    pwd.addEventListener('input', updateAdvice);
                    updateAdvice();
                }
                else if (mode === 'change-password') {
                    const pwd = form.elements.newPassword;
                    const updateAdvice = () => setHint(passwordAdvice(pwd.value));
                    pwd.addEventListener('input', updateAdvice);
                    updateAdvice();
                    const current = form.elements.currentPassword;
                    let checkTimer = null;
                    const runCheck = () => {
                        clearTimeout(checkTimer);
                        verifyCurrentPassword(current);
                    };
                    current.addEventListener('input', () => {
                        clearTimeout(checkTimer);
                        setFieldState(current, '', '');
                        if (current.value)
                            checkTimer = setTimeout(runCheck, 700);
                    });
                    current.addEventListener('blur', () => {
                        if (current.value && current.value !== currentCheck.value)
                            runCheck();
                    });
                }
                card.querySelectorAll('input').forEach(input => {
                    input.addEventListener('input', () => {
                        if (!countdownTimer)
                            setError('');
                    });
                });
                const focusTarget = mode === 'confirm' || mode === 'reset' || mode === 'passkeys'
                    ? card.querySelector('.secret-inline-title')
                    : card.querySelector('input');
                if (focusTarget)
                    focusTarget.focus({ preventScroll: true });
                if (mode === 'unlock' && Date.now() < blockedUntil)
                    startCountdown();
                if (screen)
                    setHero(mode === 'reset' ? 'reset' : 'note');
                else
                    requestAnimationFrame(() => panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
            }
            document.addEventListener('keydown', onKeydown, true);
            const host = screen ? document.createElement('div') : null;
            let heroMode = '';
            function setHero(next) {
                if (next === heroMode)
                    return;
                const first = !heroMode;
                heroMode = next;
                const hero = host.querySelector('.vault-screen-hero');
                host.classList.toggle('danger', next === 'reset');
                if (next === 'reset') {
                    const count = [...notes, ...trashedNotes, ...otherNotes, ...otherTrash].filter(n => n.secret).length;
                    const shown = Math.max(1, Math.min(count, 5));
                    const fan = Math.min(24, (shown - 1) * 7);
                    const spread = Math.min(72, (shown - 1) * 18);
                    const step = Math.min(70, 360 / shown);
                    hero.innerHTML = `
                        <div class="vault-pile">
                            ${Array.from({ length: shown }, (_, i) => {
                                const k = shown > 1 ? i / (shown - 1) - 0.5 : 0;
                                return `
                                    <div class="vault-pile-card" style="--x:${(k * spread).toFixed(1)}px;--y:${(Math.abs(k) * 10).toFixed(1)}px;--r:${(shown > 1 ? k * fan : -2).toFixed(1)}deg;--d:${Math.round(i * step)}ms">
                                        <span></span><span></span><span></span>
                                    </div>
                                `;
                            }).join('')}
                            <span class="vault-pile-badge"></span>
                        </div>
                        ${count ? `<div class="vault-pile-count">${t('Секретных заметок: {count}', { count })}</div>` : ''}
                    `;
                }
                else {
                    const target = getNote(activeNoteId);
                    const title = target && target.title.trim() ? target.title.trim() : t('Без названия');
                    const preview = target ? stripHtml(target.content).slice(0, 160).trim() : '';
                    hero.innerHTML = `
                        <div class="vault-note-stack">
                            <span class="vault-note-ghost"></span>
                            <span class="vault-note-ghost"></span>
                            <div class="vault-note">
                                <div class="vault-note-title">${escapeHtml(title)}</div>
                                ${preview
                                    ? `<div class="vault-note-text">${escapeHtml(preview)}</div>`
                                    : '<div class="vault-note-lines"><span></span><span></span><span></span></div>'}
                                <span class="vault-note-lock"></span>
                            </div>
                        </div>
                    `;
                }
                if (!first) {
                    hero.classList.remove('swap');
                    void hero.offsetWidth;
                    hero.classList.add('swap');
                }
            }
            if (screen) {
                host.className = 'vault-screen';
                host.innerHTML = '<div class="vault-screen-hero"></div>';
                host.appendChild(panel);
                document.body.appendChild(host);
                requestAnimationFrame(() => host.classList.add('visible'));
            }
            else {
                el.secretList.innerHTML = '';
                el.secretList.appendChild(panel);
            }
            activeVaultModal = { close, panel, screen };
            show(initialMode);
        });
    }
    function renderSecretCard(note) {
        const card = document.createElement('div');
        card.dataset.id = note.id;
        if (note.locked) {
            card.className = 'note-card secret-card secret-card-broken';
            card.innerHTML = `
                <div class="note-card-main">
                    <div class="note-card-title">${t('Заметка не расшифрована')}</div>
                    <div class="note-card-preview">${t('Заметка повреждена или зашифрована другим паролем.')}</div>
                    <div class="note-card-date">${formatDate(note.updatedAt)}</div>
                </div>
            `;
            return card;
        }
        const title = note.title.trim() || t('Секретная заметка');
        const preview = stripHtml(note.content).slice(0, 140);
        const tags = note.tags && note.tags.length
            ? `<div class="note-card-tags">${note.tags.map(t => `<span class="note-card-tag">${escapeHtml(t)}</span>`).join('')}</div>`
            : '';
        card.className = 'note-card secret-card' + (note.id === activeNoteId ? ' active' : '');
        card.innerHTML = `
            <div class="note-card-main">
                <div class="note-card-title">${escapeHtml(title)}</div>
                ${preview ? `<div class="note-card-preview">${escapeHtml(preview)}</div>` : ''}
                ${tags}
                <div class="note-card-date">${formatDate(note.updatedAt)}</div>
            </div>
        `;
        card.addEventListener('click', () => selectNote(note.id));
        return card;
    }
    function emptyState({ icon, title, text, actionLabel, onAction, compact = false }) {
        const box = document.createElement('div');
        box.className = 'empty-state' + (compact ? ' compact' : '');
        box.innerHTML = `
            <span class="empty-state-icon"></span>
            <div class="empty-state-body">
                <div class="empty-state-title"></div>
                <div class="empty-state-text"></div>
            </div>
        `;
        box.querySelector('.empty-state-icon').style.setProperty('--empty-icon', `url('${icon}')`);
        box.querySelector('.empty-state-title').textContent = title;
        const textEl = box.querySelector('.empty-state-text');
        if (text instanceof Node)
            textEl.appendChild(text);
        else if (text)
            textEl.textContent = text;
        else
            textEl.remove();
        if (actionLabel && onAction) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'empty-state-action';
            btn.textContent = actionLabel;
            btn.addEventListener('click', onAction);
            (compact ? box.querySelector('.empty-state-body') : box).appendChild(btn);
        }
        return box;
    }
    function settleEmptyAnimation(container) {
        if (!container)
            return;
        const box = container.querySelector(':scope > .empty-state');
        if (!box) {
            delete container.dataset.emptyKey;
            return;
        }
        const key = box.textContent.replace(/\s+/g, ' ').trim();
        if (container.dataset.emptyKey === key)
            box.classList.add('static');
        container.dataset.emptyKey = key;
    }
    function createSecretBox(title, text, buttonLabel, onClick) {
        return emptyState({ icon: 'lock.svg', title, text, actionLabel: buttonLabel, onAction: onClick, compact: true });
    }
    function searchScopeText() {
        if (searchFilter === 'title')
            return t(' в названиях');
        if (searchFilter === 'content')
            return t(' в тексте');
        if (searchFilter === 'tags')
            return t(' в тегах');
        return '';
    }
    function resetSearch() {
        el.searchInput.value = '';
        renderNotesList();
        el.searchInput.focus();
    }
    function renderSecretSection() {
        renderSecretSectionInner();
        settleEmptyAnimation(el.secretList);
    }
    function renderSecretSectionInner() {
        if (!el.secretSection)
            return;
        el.secretSection.hidden = !currentUser;
        if (!currentUser)
            return;
        const unlocked = !!vaultKey;
        const secretNotes = notes.filter(n => n.secret);
        el.secretLockBtn.hidden = !unlocked;
        setListCount(el.secretCount, isLoading ? 0 : secretNotes.length);
        const list = el.secretList;
        if (activeVaultModal && !activeVaultModal.screen) {
            if (!list.contains(activeVaultModal.panel)) {
                list.innerHTML = '';
                list.appendChild(activeVaultModal.panel);
            }
            return;
        }
        list.innerHTML = '';
        if (isLoading) {
            list.innerHTML = skeletonCards(1);
            return;
        }
        if (!vaultMetaLoaded) {
            list.appendChild(createSecretBox(t('Хранилище недоступно'), t('Данные хранилища не загрузились с сервера.'), t('Обновить'), async () => {
                try {
                    await loadVaultMeta();
                }
                catch (error) {
                    handleFirebaseError(error);
                }
                renderSecretSection();
            }));
            return;
        }
        if (!vaultMeta) {
            list.appendChild(createSecretBox(t('Заметки под паролем'), t('Для секретов. Шифруются прямо в браузере.'), t('Создать хранилище'), () => requestUnlock()));
            return;
        }
        if (!unlocked) {
            list.appendChild(createSecretBox(t('Хранилище заблокировано'), t('Разблокируйте, чтобы увидеть скрытые заметки'), t('Разблокировать'), () => requestUnlock()));
            return;
        }
        const query = el.searchInput.value.trim().toLowerCase();
        const matches = n => {
            if (n.locked)
                return !query;
            if (!query)
                return true;
            const inTitle = n.title.toLowerCase().includes(query);
            const inContent = stripHtml(n.content).toLowerCase().includes(query);
            const inTags = (n.tags || []).some(t => t.toLowerCase().includes(query));
            if (searchFilter === 'title')
                return inTitle;
            if (searchFilter === 'content')
                return inContent;
            if (searchFilter === 'tags')
                return inTags;
            return inTitle || inContent || inTags;
        };
        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'secret-action-btn secret-new-btn';
        addBtn.innerHTML = '<span class="secret-action-icon"></span><span>' + t('Добавить секретную заметку') + '</span>';
        addBtn.addEventListener('click', () => createNote(true));
        list.appendChild(addBtn);
        const links = document.createElement('div');
        links.className = 'secret-links';
        const passwordBtn = document.createElement('button');
        passwordBtn.type = 'button';
        passwordBtn.className = 'secret-password-btn';
        passwordBtn.textContent = t('Сменить пароль');
        passwordBtn.addEventListener('click', () => openVaultModal('change-password'));
        links.appendChild(passwordBtn);
        if (passkeySupport) {
            const passkeyBtn = document.createElement('button');
            passkeyBtn.type = 'button';
            passkeyBtn.className = 'secret-password-btn';
            passkeyBtn.textContent = t('Вход по ключу доступа');
            passkeyBtn.addEventListener('click', () => openVaultModal('passkeys'));
            links.appendChild(passkeyBtn);
        }
        list.appendChild(links);
        const visible = secretNotes
            .filter(matches)
            .sort(noteComparator());
        if (!visible.length) {
            list.appendChild(query
                ? emptyState({ icon: 'search.svg', title: t('Ничего не найдено'), compact: true })
                : emptyState({
                    icon: 'lock.svg',
                    title: t('Секретов пока нет'),
                    text: '',
                    compact: true
                }));
            return;
        }
        visible.forEach(n => list.appendChild(renderSecretCard(n)));
    }
    function uid() {
        return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    }
    function escapeHtml(str) {
        const d = document.createElement('div');
        d.textContent = str;
        return d.innerHTML;
    }
    function stripHtml(html) {
        const d = document.createElement('div');
        d.innerHTML = String(html || '').replace(/(<\/(?:p|div|li|h[1-6]|blockquote|pre|td|tr)>|<br\s*\/?>)/gi, '$1 ');
        return (d.textContent || '').replace(/\s+/g, ' ').trim();
    }
    const plainTexts = new Map();
    function plainText(note) {
        if (note.secret) {
            plainTexts.delete(note.id);
            return stripHtml(note.content);
        }
        const cached = plainTexts.get(note.id);
        if (cached && cached.content === note.content)
            return cached.text;
        const text = stripHtml(note.content);
        plainTexts.set(note.id, { content: note.content, text });
        return text;
    }
    function formatDate(ts) {
        const d = new Date(ts);
        const now = new Date();
        if (d.toDateString() === now.toDateString()) {
            return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
        }
        const day = d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
        const time = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
        return `${day}, ${time}`;
    }
    function pluralDays(n) {
        if (lang !== 'ru')
            return n === 1 ? 'day' : 'days';
        if (n % 10 === 1 && n % 100 !== 11)
            return t('день');
        if ([2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100))
            return t('дня');
        return t('дней');
    }
    function pluralNotes(n) {
        if (lang !== 'ru')
            return n === 1 ? 'note' : 'notes';
        if (n % 10 === 1 && n % 100 !== 11)
            return t('заметку');
        if ([2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100))
            return t('заметки');
        return t('заметок');
    }
    function daysLeft(note) {
        return Math.max(0, Math.ceil((trashTtl() - (Date.now() - note.deletedAt)) / 86400000));
    }
    async function loadNotes() {
        if (!currentUser) {
            notes = [];
            otherNotes = [];
            return;
        }
        const snapshot = await getDocs(collection(db, "users", currentUser.uid, "notes"));
        if (snapshot.metadata.fromCache) {
            showSyncNotification();
        }
        else {
            hideSyncNotification();
        }
        const all = snapshot.docs.map(d => normalizeStoredNote(d.id, d.data()));
        await hydrateSecretNotes(all);
        await ensureSpaceSettings();
        [notes, otherNotes] = splitBySpace(all);
    }
    function skeletonCards(count) {
        return Array.from({ length: count }, (_, i) => `
        <div class="note-skeleton" style="--i: ${i}">
            <span class="sk sk-title"></span>
            <span class="sk sk-line"></span>
            <span class="sk sk-line sk-short"></span>
            <span class="sk sk-date"></span>
        </div>
    `).join('');
    }
    function renderNotesLoader() {
        if (!isLoading)
            return;
        el.pinnedNotes.innerHTML = skeletonCards(1);
        el.notesList.innerHTML = skeletonCards(4);
        el.trashList.innerHTML = skeletonCards(3);
        el.notesList.setAttribute('aria-busy', 'true');
        el.trashList.setAttribute('aria-busy', 'true');
        setListCount(el.pinnedCount, 0);
        setListCount(el.allNotesCount, 0);
    }
    function setListCount(node, count) {
        if (!node)
            return;
        const text = count > 0 ? String(count) : '';
        if (node.textContent === text)
            return;
        node.textContent = text;
        if (text) {
            node.classList.remove('bump');
            void node.offsetWidth;
            node.classList.add('bump');
        }
    }
    function clearNotesLoader() {
        if (el.notesList)
            el.notesList.removeAttribute('aria-busy');
        if (el.trashList)
            el.trashList.removeAttribute('aria-busy');
    }
    async function saveNote(note) {
        if (!currentUser)
            return;
        await setDoc(doc(db, "users", currentUser.uid, "notes", note.id), await toStoredNote(note));
    }
    function getNote(id) {
        const note = notes.find(n => n.id === id) || null;
        if (note && !Array.isArray(note.tags))
            note.tags = [];
        return note;
    }
    async function loadTrash() {
        if (!currentUser) {
            trashedNotes = [];
            otherTrash = [];
            return;
        }
        const snapshot = await getDocs(collection(db, "users", currentUser.uid, "trash"));
        let all = snapshot.docs.map(d => normalizeStoredNote(d.id, d.data()));
        await hydrateSecretNotes(all);
        await ensureSpaceSettings();
        const expired = all.filter(note => Date.now() - note.deletedAt > trashTtl());
        await Promise.all(expired.map(note => deleteDoc(doc(db, "users", currentUser.uid, "trash", note.id))));
        all = all.filter(note => Date.now() - note.deletedAt <= trashTtl());
        [trashedNotes, otherTrash] = splitBySpace(all);
    }
    function currentSpace() {
        return currentUser && currentUser.provider ? currentUser.provider : null;
    }
    function inCurrentSpace(note) {
        const space = currentSpace();
        return !separateBySignIn || !space || !note.space || note.space === space;
    }
    function splitBySpace(all) {
        return [all.filter(inCurrentSpace), all.filter(note => !inCurrentSpace(note))];
    }
    function ensureSpaceSettings() {
        if (!currentUser)
            return Promise.resolve();
        if (!spaceSettingsPromise) {
            const user = currentUser;
            spaceSettingsPromise = getDocs(collection(db, "users", user.uid, "vault"))
                .then(snapshot => {
                    if (currentUser !== user)
                        return;
                    const settings = snapshot.docs.find(d => d.id === 'settings');
                    separateBySignIn = !!(settings && settings.data().separateBySignIn);
                    savedSeparateBySignIn = separateBySignIn;
                    const storedDays = settings ? Number(settings.data().trashDays) : NaN;
                    trashDays = TRASH_DAY_OPTIONS.includes(storedDays) ? storedDays : 15;
                    updateSpaceSetting();
                    updateTrashDaysControls();
                })
                .catch(error => {
                    spaceSettingsPromise = null;
                    console.error(error);
                });
        }
        return spaceSettingsPromise;
    }
    function applySpaces() {
        const previousId = activeNoteId;
        [notes, otherNotes] = splitBySpace([...notes, ...otherNotes]);
        [trashedNotes, otherTrash] = splitBySpace([...trashedNotes, ...otherTrash]);
        selectedNoteIds.clear();
        if (!getNote(activeNoteId) && !getTrashedNote(activeNoteId)) {
            removeTrashBanner();
            activeNoteId = pickNextNoteId();
        }
        renderNotesList();
        renderTrash();
        if (activeNoteId !== previousId)
            renderEditor();
        renderSelectionBar();
    }
    const PROVIDER_NAMES = { google: 'Google', github: 'GitHub', discord: 'Discord', figma: 'Figma' };
    function updateSpaceSetting() {
        if (!el.spaceSetting)
            return;
        const multiple = !!(currentUser && currentUser.providers && currentUser.providers.length > 1);
        el.spaceSetting.hidden = !multiple;
        el.spaceToggle.classList.toggle('active', separateBySignIn);
        el.spaceToggle.setAttribute('aria-pressed', String(separateBySignIn));
        const space = currentSpace();
        el.spaceCurrent.textContent = space ? t('Вы вошли через {name}', { name: PROVIDER_NAMES[space] || space }) : '';
    }
    function afterNextPaint() {
        return new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
    }
    async function saveSeparateBySignIn(user, changeId) {
        if (currentUser !== user || changeId !== spaceChangeId)
            return;
        const value = separateBySignIn;
        try {
            await setDoc(doc(db, "users", user.uid, "vault", "settings"), { separateBySignIn: value, trashDays });
            if (currentUser === user)
                savedSeparateBySignIn = value;
        }
        catch (error) {
            if (currentUser !== user || changeId !== spaceChangeId)
                return;
            separateBySignIn = savedSeparateBySignIn;
            updateSpaceSetting();
            applySpaces();
            handleFirebaseError(error);
            showErrorToast(t('Настройка не сохранена'), t('Вернулось прежнее значение.'));
        }
    }
    async function toggleSeparateBySignIn() {
        if (!currentUser)
            return;
        const user = currentUser;
        await ensureSpaceSettings();
        if (currentUser !== user)
            return;
        const changeId = ++spaceChangeId;
        separateBySignIn = !separateBySignIn;
        updateSpaceSetting();
        await afterNextPaint();
        if (currentUser !== user || changeId !== spaceChangeId)
            return;
        persistActiveNote();
        applySpaces();
        spaceSaving = spaceSaving.then(() => saveSeparateBySignIn(user, changeId));
    }
    function getTrashedNote(id) {
        return trashedNotes.find(n => n.id === id) || null;
    }
    function updateSaveStatusToggle() {
        if (!el.saveStatusToggle)
            return;
        el.saveStatusToggle.classList.toggle('active', saveStatusVisible);
        el.saveStatusToggle.setAttribute('aria-pressed', String(saveStatusVisible));
    }
    function toggleSaveStatusVisibility() {
        setSaveStatusVisible(!saveStatusVisible);
        updateSaveStatusToggle();
    }
    function renderNoteCard(note) {
        const title = note.title.trim() || t('Заметка');
        const preview = plainText(note).slice(0, 140);
        const tags = note.tags && note.tags.length
            ? `<div class="note-card-tags">${note.tags.map(t => `<span class="note-card-tag">${escapeHtml(t)}</span>`).join('')}</div>`
            : '';
        const isChecked = selectedNoteIds.has(note.id);
        const card = document.createElement('div');
        card.className = 'note-card note-card-selectable' + (note.id === activeNoteId ? ' active' : '');
        card.dataset.id = note.id;
        card.innerHTML = `
        <button type="button" class="note-card-checkbox${isChecked ? ' checked' : ''}"></button>
        <div class="note-card-main">
            <div class="note-card-title">${escapeHtml(title)}</div>
            ${preview ? `<div class="note-card-preview">${escapeHtml(preview)}</div>` : ''}
            ${tags}
            <div class="note-card-date">${formatDate(note.updatedAt)}</div>
        </div>
    `;
        let pressTimer = null;
        let longPressTriggered = false;
        const startLongPress = () => {
            longPressTriggered = false;
            pressTimer = setTimeout(() => {
                longPressTriggered = true;
                if (!selectedNoteIds.has(note.id)) {
                    selectedNoteIds.add(note.id);
                }
                renderNotesList();
                renderSelectionBar();
            }, 600);
        };
        const cancelLongPress = () => {
            if (pressTimer) {
                clearTimeout(pressTimer);
                pressTimer = null;
            }
        };
        card.addEventListener('pointerdown', e => {
            if (e.pointerType === 'mouse' && e.button !== 0)
                return;
            if (e.target.closest('.note-card-checkbox'))
                return;
            startLongPress();
        });
        card.addEventListener('pointerup', cancelLongPress);
        card.addEventListener('pointercancel', cancelLongPress);
        card.addEventListener('pointerleave', cancelLongPress);
        card.addEventListener('click', e => {
            if (e.target.closest('.note-card-checkbox')) {
                e.stopPropagation();
                toggleNoteSelection(note.id);
                return;
            }
            if (longPressTriggered) {
                longPressTriggered = false;
                return;
            }
            if (selectedNoteIds.size > 0) {
                toggleNoteSelection(note.id);
                return;
            }
            selectNote(note.id);
        });
        return card;
    }
    const noteCards = new Map();
    function noteCardFor(note, today) {
        const key = [lang, today, note.updatedAt, note.title, plainText(note).slice(0, 140), ...(note.tags || [])].join('\u0001');
        let entry = noteCards.get(note.id);
        if (!entry || entry.key !== key) {
            entry = { key, card: renderNoteCard(note) };
            noteCards.set(note.id, entry);
        }
        entry.card.classList.toggle('active', note.id === activeNoteId);
        entry.card.querySelector('.note-card-checkbox').classList.toggle('checked', selectedNoteIds.has(note.id));
        return entry.card;
    }
    function syncChildren(container, nodes) {
        const keep = new Set(nodes);
        Array.from(container.childNodes).forEach(child => {
            if (!keep.has(child))
                child.remove();
        });
        let current = container.firstChild;
        nodes.forEach(node => {
            if (node === current)
                current = current.nextSibling;
            else
                container.insertBefore(node, current);
        });
    }
    const noteMarker = { from: null, frame: 0, el: null, motion: null };
    function activeCardBox() {
        const list = document.querySelector('.notes-list');
        const card = list && list.querySelector('.note-card.active');
        if (!card || card.closest('.collapsed'))
            return null;
        const base = list.getBoundingClientRect();
        const box = card.getBoundingClientRect();
        if (box.height < 30)
            return null;
        return {
            id: card.dataset.id,
            left: box.left - base.left + 4,
            top: box.top - base.top + list.scrollTop + 12,
            height: box.height - 24
        };
    }
    function stopNoteMarker() {
        if (!noteMarker.el)
            return;
        noteMarker.motion.cancel();
        noteMarker.el.remove();
        noteMarker.el = null;
        noteMarker.motion = null;
        document.querySelector('.notes-list').classList.remove('marker-moving');
    }
    function trackNoteMarker() {
        if (activeUIStyle !== 'minimal' || window.innerWidth <= 760 || noteMarker.frame)
            return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            return;
        noteMarker.from = activeCardBox();
        if (noteMarker.el && noteMarker.from) {
            const list = document.querySelector('.notes-list');
            const box = noteMarker.el.getBoundingClientRect();
            noteMarker.from.top = box.top - list.getBoundingClientRect().top + list.scrollTop;
            noteMarker.from.height = box.height;
        }
        noteMarker.frame = requestAnimationFrame(() => {
            noteMarker.frame = 0;
            const from = noteMarker.from;
            const to = activeCardBox();
            if (!from || !to || from.id === to.id)
                return;
            slideNoteMarker(from, to);
        });
    }
    function slideNoteMarker(from, to) {
        stopNoteMarker();
        const list = document.querySelector('.notes-list');
        const marker = document.createElement('span');
        marker.className = 'note-marker';
        marker.style.left = `${to.left}px`;
        marker.style.top = `${to.top}px`;
        marker.style.height = `${to.height}px`;
        list.appendChild(marker);
        list.classList.add('marker-moving');
        const pose = (top, height) => `translateY(${top - to.top}px) scaleY(${height / to.height})`;
        const distance = Math.abs(to.top - from.top);
        const top = Math.min(from.top, to.top);
        const bottom = Math.max(from.top + from.height, to.top + to.height);
        const frames = [{ transform: pose(from.top, from.height) }];
        if (distance < 260)
            frames.push({ transform: pose(top, bottom - top), offset: 0.42 });
        frames.push({ transform: pose(to.top, to.height) });
        const motion = marker.animate(frames, {
            duration: Math.min(520, 300 + distance * 0.3),
            easing: 'cubic-bezier(0.4, 0, 0.2, 1)'
        });
        noteMarker.el = marker;
        noteMarker.motion = motion;
        motion.onfinish = () => {
            if (noteMarker.el === marker)
                stopNoteMarker();
        };
    }
    function renderNotesList() {
        if (isLoading) {
            renderNotesLoader();
            renderSecretSection();
            return;
        }
        clearNotesLoader();
        trackNoteMarker();
        const query = el.searchInput.value.trim().toLowerCase();
        const byDate = noteComparator();
        const filtered = notes.filter(n => {
            if (n.secret)
                return false;
            if (!query)
                return true;
            const inTitle = n.title.toLowerCase().includes(query);
            const inContent = plainText(n).toLowerCase().includes(query);
            const inTags = (n.tags || []).some(t => t.toLowerCase().includes(query));
            if (searchFilter === 'title')
                return inTitle;
            if (searchFilter === 'content')
                return inContent;
            if (searchFilter === 'tags')
                return inTags;
            return inTitle || inContent || inTags;
        });
        const pinned = filtered.filter(n => n.pinned).sort(byDate);
        const regular = filtered.filter(n => !n.pinned).sort(byDate);
        const openNotesCount = notes.filter(n => !n.secret).length;
        const today = new Date().toDateString();
        const pinnedNodes = pinned.map(n => noteCardFor(n, today));
        const regularNodes = regular.map(n => noteCardFor(n, today));
        if (!pinned.length && query) {
            pinnedNodes.push(emptyState({ icon: 'search.svg', title: t('Ничего не найдено'), compact: true }));
        }
        else if (!pinned.length) {
            pinnedNodes.push(emptyState({
                icon: 'pin.svg',
                title: t('Ничего не закреплено'),
                text: '',
                compact: true
            }));
        }
        if (!regular.length && query && !pinned.length) {
            regularNodes.push(emptyState({
                icon: 'search.svg',
                title: t('Ничего не найдено'),
                text: '',
                actionLabel: t('Сбросить поиск'),
                onAction: resetSearch
            }));
        }
        else if (!regular.length && query) {
            regularNodes.push(emptyState({ icon: 'search.svg', title: t('Ничего не найдено'), compact: true }));
        }
        else if (!regular.length && openNotesCount) {
            regularNodes.push(emptyState({
                icon: 'pin.svg',
                title: t('Все заметки закреплены'),
                text: '',
                compact: true
            }));
        }
        else if (!regular.length) {
            regularNodes.push(emptyState({
                icon: 'plus.svg',
                title: t('Тут пока пусто'),
                text: '',
                actionLabel: t('Новая заметка'),
                onAction: () => createNote()
            }));
        }
        syncChildren(el.pinnedNotes, pinnedNodes);
        syncChildren(el.notesList, regularNodes);
        const shown = new Set(filtered.map(n => n.id));
        noteCards.forEach((entry, id) => {
            if (!shown.has(id))
                noteCards.delete(id);
        });
        setListCount(el.pinnedCount, pinned.length);
        setListCount(el.allNotesCount, regular.length);
        settleEmptyAnimation(el.pinnedNotes);
        settleEmptyAnimation(el.notesList);
        renderSecretSection();
    }
    function toggleNoteSelection(id) {
        if (selectedNoteIds.has(id)) {
            selectedNoteIds.delete(id);
        }
        else {
            selectedNoteIds.add(id);
        }
        renderNotesList();
        renderSelectionBar();
    }
    function clearSelection() {
        if (selectedNoteIds.size === 0)
            return;
        selectedNoteIds.clear();
        if (bulkDeleteNotificationHide) {
            bulkDeleteNotificationHide();
            bulkDeleteNotificationHide = null;
        }
        renderNotesList();
        renderSelectionBar();
    }
    function renderSelectionBar() {
        const container = document.querySelector('.notes-list');
        if (!container)
            return;
        container.classList.toggle('select-mode', selectedNoteIds.size > 0);
        if (selectedNoteIds.size === 0) {
            if (selectionBarEl) {
                const bar = selectionBarEl;
                bar.classList.remove('visible');
                bar.classList.add('hiding');
                setTimeout(() => {
                    if (selectionBarEl === bar && selectedNoteIds.size === 0) {
                        bar.remove();
                        selectionBarEl = null;
                    }
                }, 280);
            }
            return;
        }
        const selectedNotes = notes.filter(n => selectedNoteIds.has(n.id));
        const allPinned = selectedNotes.length > 0 && selectedNotes.every(n => n.pinned);
        if (!selectionBarEl) {
            selectionBarEl = document.createElement('div');
            selectionBarEl.className = 'selection-bar';
            container.insertBefore(selectionBarEl, container.firstChild);
            requestAnimationFrame(() => {
                if (selectionBarEl) {
                    selectionBarEl.classList.add('visible');
                }
            });
        }
        selectionBarEl.innerHTML = `
        <div class="selection-bar-count">${t('Выбрано: {n}', { n: selectedNoteIds.size })}</div>
        <div class="selection-bar-actions">
            <button type="button" class="selection-bar-btn" id="selectionPinBtn">
                <img src="${allPinned ? 'pinned.svg' : 'pin.svg'}">
            </button>
            <button type="button" class="selection-bar-btn danger" id="selectionDeleteBtn">
                <img src="trash-bin.svg">
            </button>
            <button type="button" class="selection-bar-btn" id="selectionCancelBtn">
                <img src="close.svg">
            </button>
        </div>
    `;
        selectionBarEl.querySelector('#selectionPinBtn').addEventListener('click', () => {
            bulkTogglePin(!allPinned);
        });
        selectionBarEl.querySelector('#selectionDeleteBtn').addEventListener('click', showBulkDeleteConfirmNotification);
        selectionBarEl.querySelector('#selectionCancelBtn').addEventListener('click', clearSelection);
    }
    async function bulkTogglePin(makePinned) {
        const ids = Array.from(selectedNoteIds);
        ids.forEach(id => {
            const note = getNote(id);
            if (!note)
                return;
            note.pinned = makePinned;
            note.updatedAt = Date.now();
        });
        renderNotesList();
        renderSelectionBar();
        try {
            await Promise.all(ids.map(id => {
                const note = getNote(id);
                return note ? saveNote(note) : Promise.resolve();
            }));
        }
        catch (error) {
            handleFirebaseError(error);
        }
    }
    function showBulkDeleteConfirmNotification() {
        const count = selectedNoteIds.size;
        if (bulkDeleteNotificationHide) {
            bulkDeleteNotificationHide();
            bulkDeleteNotificationHide = null;
        }
        const { el: n, hide } = showNotification(`
        <div class="notification-title">${t('Удалить {count} {notes}?', { count, notes: pluralNotes(count) })}</div>
        <div class="notification-text">${t('Заметки будут в корзине {days} {unit}, после чего удалятся автоматически.', { days: trashDays, unit: pluralDays(trashDays) })}</div>
        <div class="notification-actions">
            <button class="notification-cancel" type="button">${t('Отмена')}</button>
            <button class="notification-confirm danger" type="button">${t('Удалить')}</button>
        </div>
    `);
        bulkDeleteNotificationHide = hide;
        n.querySelector('.notification-cancel').addEventListener('click', () => {
            hide();
            bulkDeleteNotificationHide = null;
        });
        n.querySelector('.notification-confirm').addEventListener('click', () => {
            hide();
            bulkDeleteNotificationHide = null;
            bulkMoveToTrash(Array.from(selectedNoteIds));
        });
    }
    async function bulkMoveToTrash(ids) {
        const backups = [];
        ids.forEach(id => {
            const index = notes.findIndex(n => n.id === id);
            if (index === -1)
                return;
            const backup = JSON.parse(JSON.stringify(notes[index]));
            backup.deletedAt = Date.now();
            notes.splice(index, 1);
            trashedNotes.unshift(backup);
            backups.push(backup);
            if (activeNoteId === id) {
                activeNoteId = firstOpenNoteId();
                removeTrashBanner();
                renderEditor();
            }
        });
        clearSelection();
        renderNotesList();
        renderTrash();
        showBulkUndoNotification(backups);
        try {
            await Promise.all(backups.map(async (backup) => {
                await trashWrite(backup);
                await deleteDoc(doc(db, "users", currentUser.uid, "notes", backup.id));
            }));
        }
        catch (error) {
            handleFirebaseError(error);
        }
    }
    function showBulkUndoNotification(backups) {
        const DELAY = 5000;
        const count = backups.length;
        const { el: n, hide } = showNotification(`
            <div class="notification-title">
                ${t('Удалено {count} {notes}', { count, notes: pluralNotes(count) })}
                <span class="notification-timer">5</span>
            </div>
            <div class="notification-actions">
                <button class="notification-undo" type="button">${t('Отменить')}</button>
            </div>
            <div class="notification-progress">
                <div class="notification-progress-bar"></div>
            </div>
        `, notifEl => {
            const bar = notifEl.querySelector('.notification-progress-bar');
            requestAnimationFrame(() => {
                bar.style.transition = `width ${DELAY}ms linear`;
                requestAnimationFrame(() => { bar.style.width = '0%'; });
            });
        });
        const timerEl = n.querySelector('.notification-timer');
        let secondsLeft = 5;
        const ticker = setInterval(() => {
            secondsLeft--;
            if (timerEl)
                timerEl.textContent = secondsLeft;
            if (secondsLeft <= 0)
                clearInterval(ticker);
        }, 1000);
        function hideWithCleanup() { clearInterval(ticker); hide(); }
        n.querySelector('.notification-undo').addEventListener('click', async () => {
            backups.forEach(backup => {
                const trashIdx = trashedNotes.findIndex(t => t.id === backup.id);
                if (trashIdx !== -1)
                    trashedNotes.splice(trashIdx, 1);
                const restored = { ...backup };
                delete restored.deletedAt;
                notes.unshift(restored);
            });
            renderNotesList();
            renderTrash();
            renderEditor();
            try {
                await Promise.all(backups.map(async (backup) => {
                    const restored = { ...backup };
                    delete restored.deletedAt;
                    await saveNote(restored);
                    await deleteDoc(doc(db, "users", currentUser.uid, "trash", backup.id));
                }));
            }
            catch (error) {
                handleFirebaseError(error);
            }
            hideWithCleanup();
        });
        setTimeout(() => { hideWithCleanup(); }, DELAY);
    }
    function renderTrash() {
        el.trashList.removeAttribute('aria-busy');
        renderTrashInner();
        settleEmptyAnimation(el.trashList);
    }
    function renderTrashInner() {
        trackNoteMarker();
        el.trashList.innerHTML = '';
        if (trashedNotes.length === 0) {
            el.trashList.appendChild(emptyState({
                icon: 'trash-bin.svg',
                title: t('Корзина пуста'),
                text: t('Заметки сидят в корзине {days} {unit}. Сейчас тут никого нет.', { days: trashDays, unit: pluralDays(trashDays) }),
                compact: true
            }));
            if (el.trashCount)
                el.trashCount.textContent = '';
            return;
        }
        if (el.trashCount)
            el.trashCount.textContent = trashedNotes.length;
        [...trashedNotes].sort((a, b) => b.deletedAt - a.deletedAt).forEach(note => {
            const days = daysLeft(note);
            const hidden = note.secret && note.locked;
            const title = hidden ? t('Секретная заметка') : (note.title.trim() || t('Заметка'));
            const preview = hidden ? '' : plainText(note).slice(0, 100);
            const urgent = days <= 3;
            const card = document.createElement('div');
            card.className = 'note-card trash-card' + (note.id === activeNoteId ? ' active' : '');
            card.dataset.id = note.id;
            card.innerHTML = `
                <div class="note-card-title">${escapeHtml(title)}</div>
                ${preview ? `<div class="note-card-preview">${escapeHtml(preview)}</div>` : ''}
                <div class="note-card-days${urgent ? ' urgent' : ''}">
                    ${days === 0 ? t('удаляется сегодня') : t('осталось {days} {unit} до удаления', { days, unit: pluralDays(days) })}
                </div>
            `;
            card.addEventListener('click', () => openTrashedNote(note.id));
            el.trashList.appendChild(card);
        });
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'trash-clear-btn';
        clearBtn.textContent = t('Очистить корзину');
        clearBtn.addEventListener('click', showClearTrashConfirmNotification);
        el.trashList.appendChild(clearBtn);
    }
    let lastRenderedNoteId = null;
    let noteEnterTimer = null;
    let appEnterTimer = null;
    function discardNoteGhosts(ghosts) {
        if (ghosts)
            ghosts.forEach(g => g.remove());
    }
    function captureNoteGhosts() {
        const editor = document.querySelector('.editor');
        if (!editor)
            return null;
        editor.querySelectorAll('.note-ghost').forEach(g => g.remove());
        if (window.innerWidth <= 760 || lastRenderedNoteId === null || activeNoteId === lastRenderedNoteId)
            return null;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            return null;
        if (['app-loading', 'app-enter', 'app-reveal'].some(c => el.body.classList.contains(c)))
            return null;
        if (!el.noteContent.offsetParent)
            return null;
        const base = editor.getBoundingClientRect();
        const sources = [el.noteTitle, el.noteContent, editor.querySelector('.tags')].filter(Boolean);
        return sources.map(src => {
            const rect = src.getBoundingClientRect();
            const ghost = src.cloneNode(true);
            ghost.removeAttribute('id');
            ghost.removeAttribute('contenteditable');
            ghost.removeAttribute('name');
            ghost.setAttribute('aria-hidden', 'true');
            ghost.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
            ghost.querySelectorAll('[contenteditable]').forEach(n => n.removeAttribute('contenteditable'));
            ghost.querySelectorAll('button, input, a').forEach(n => { n.tabIndex = -1; });
            ghost.tabIndex = -1;
            if (src === el.noteTitle) {
                ghost.value = src.value;
                ghost.readOnly = true;
            }
            ghost.classList.add('note-ghost');
            ghost.style.setProperty('--ghost-from', getComputedStyle(src).opacity);
            ghost.style.left = `${rect.left - base.left - editor.clientLeft}px`;
            ghost.style.top = `${rect.top - base.top - editor.clientTop}px`;
            ghost.style.width = `${rect.width}px`;
            ghost.style.height = `${rect.height}px`;
            editor.appendChild(ghost);
            ghost.scrollTop = src.scrollTop;
            return ghost;
        });
    }
    function playNoteGhosts(ghosts) {
        ghosts.forEach(ghost => {
            ghost.classList.add('leaving');
            ghost.addEventListener('animationend', () => ghost.remove(), { once: true });
        });
        setTimeout(() => discardNoteGhosts(ghosts), 600);
    }
    function animateNoteEnter(ghosts) {
        const editor = document.querySelector('.editor');
        if (!editor) {
            discardNoteGhosts(ghosts);
            return;
        }
        const intro = el.body.classList.contains('app-enter') || el.body.classList.contains('app-reveal');
        editor.classList.remove('note-enter', 'note-switch');
        void editor.offsetWidth;
        editor.classList.add(intro ? 'note-enter' : 'note-switch');
        if (ghosts)
            playNoteGhosts(ghosts);
        clearTimeout(noteEnterTimer);
        noteEnterTimer = setTimeout(() => editor.classList.remove('note-enter', 'note-switch'), intro ? 1000 : 500);
    }
    let appRevealTimer = null;
    function revealApp() {
        if (!el.body.classList.contains('app-loading'))
            return;
        el.body.classList.remove('app-loading');
        el.body.classList.add('app-reveal', 'list-enter');
        clearTimeout(appRevealTimer);
        appRevealTimer = setTimeout(() => el.body.classList.remove('app-reveal', 'list-enter'), 900);
    }
    function playAppEnter() {
        el.body.classList.remove('app-enter');
        void el.body.offsetWidth;
        el.body.classList.add('app-enter');
        clearTimeout(appEnterTimer);
        appEnterTimer = setTimeout(() => el.body.classList.remove('app-enter'), 1400);
    }
    function renderEditor() {
        const ghosts = captureNoteGhosts();
        removeTrashBanner();
        let note = getNote(activeNoteId);
        if (note && note.secret && (note.locked || !vaultKey)) {
            activeNoteId = pickNextNoteId();
            note = getNote(activeNoteId);
        }
        updateSecretBadge(note);
        if (!note) {
            el.noteTitle.value = '';
            el.noteContent.innerHTML = '';
            el.noteTitle.disabled = true;
            el.noteContent.contentEditable = 'false';
            updatePinButton(false);
            renderTags({ tags: [] });
            closeFind();
            applyGoogleSans();
            hideCodeCopy();
            updateNoteStats();
            discardNoteGhosts(ghosts);
            lastRenderedNoteId = null;
            return;
        }
        el.noteTitle.disabled = false;
        el.noteContent.contentEditable = 'true';
        el.noteTitle.value = note.title;
        el.noteContent.innerHTML = note.content;
        updatePinButton(note.pinned);
        applyGoogleSans();
        renderTags(note);
        renderFormulas();
        updateFormatButtonsState();
        refreshFind(true);
        hideCodeCopy();
        updateNoteStats();
        if (note.id !== lastRenderedNoteId)
            animateNoteEnter(ghosts);
        else
            discardNoteGhosts(ghosts);
        lastRenderedNoteId = note.id;
    }
    function showMakeSecretConfirmNotification() {
        const note = getNote(activeNoteId);
        if (!note || note.secret)
            return;
        const { el: n, hide } = showNotification(`
            <div class="notification-title">${t('Засекретить заметку?')}</div>
            <div class="notification-text">${t('Заметка переместится в раздел «Секретные» и исчезнет из обычного списка.')}</div>
            <div class="notification-actions">
                <button class="notification-cancel" type="button">${t('Отмена')}</button>
                <button class="notification-confirm" type="button">${t('Засекретить')}</button>
            </div>
        `);
        n.querySelector('.notification-cancel').addEventListener('click', hide);
        n.querySelector('.notification-confirm').addEventListener('click', async () => {
            hide();
            await makeActiveNoteSecret();
        });
    }
    function toggleActiveNoteSecret() {
        const note = getNote(activeNoteId);
        if (!note)
            return;
        if (note.secret)
            showMakePublicConfirmNotification();
        else
            showMakeSecretConfirmNotification();
    }
    function showMakePublicConfirmNotification() {
        const note = getNote(activeNoteId);
        if (!note || !note.secret)
            return;
        const { el: n, hide } = showNotification(`
            <div class="notification-title">${t('Рассекретить заметку?')}</div>
            <div class="notification-text">${t('Заметка вернётся в общий список и будет храниться без шифрования.')}</div>
            <div class="notification-actions">
                <button class="notification-cancel" type="button">${t('Отмена')}</button>
                <button class="notification-confirm" type="button">${t('Рассекретить')}</button>
            </div>
        `);
        n.querySelector('.notification-cancel').addEventListener('click', hide);
        n.querySelector('.notification-confirm').addEventListener('click', async () => {
            hide();
            await makeActiveNotePublic();
        });
    }
    async function makeActiveNotePublic() {
        let note = getNote(activeNoteId);
        if (!note || !note.secret || !currentUser)
            return;
        if (!vaultKey || note.locked) {
            const unlocked = await requestUnlock();
            if (!unlocked)
                return;
            note = getNote(activeNoteId);
            if (!note || !note.secret || note.locked)
                return;
        }
        const saved = await persistActiveNote(true);
        if (!saved) {
            showErrorToast(t('Заметка не сохранена'), t('Рассекретить можно только сохранённую заметку.'));
            return;
        }
        const previousEnc = note.enc;
        note.secret = false;
        delete note.locked;
        delete note.enc;
        try {
            await saveNote(note);
            expandSection('all');
            renderNotesList();
            renderEditor();
            renderSecretSection();
        }
        catch (error) {
            note.secret = true;
            note.locked = false;
            if (previousEnc)
                note.enc = previousEnc;
            renderNotesList();
            renderEditor();
            renderSecretSection();
            handleFirebaseError(error);
            showErrorToast(t('Заметка осталась секретной'), t('Изменение не сохранилось на сервере.'));
        }
    }
    async function makeActiveNoteSecret() {
        let note = getNote(activeNoteId);
        if (!note || note.secret || !currentUser)
            return;
        if (!vaultKey) {
            const unlocked = await requestUnlock({ forNote: true });
            if (!unlocked)
                return;
            note = getNote(activeNoteId);
            if (!note || note.secret)
                return;
        }
        const saved = await persistActiveNote(true);
        if (!saved) {
            showErrorToast(t('Заметка не сохранена'), t('Засекретить можно только сохранённую заметку.'));
            return;
        }
        const wasPinned = !!note.pinned;
        plainTexts.delete(note.id);
        note.secret = true;
        note.locked = false;
        note.pinned = false;
        try {
            await saveNote(note);
            expandSection('secret');
            renderNotesList();
            renderEditor();
            renderSecretSection();
        }
        catch (error) {
            note.secret = false;
            note.locked = false;
            note.pinned = wasPinned;
            delete note.enc;
            renderNotesList();
            renderEditor();
            handleFirebaseError(error);
            showErrorToast(t('Заметка осталась обычной'), t('Изменение не сохранилось на сервере.'));
        }
    }
    async function createNote(isSecret = false) {
        isSecret = isSecret === true;
        if (!currentUser)
            return;
        if (isSecret)
            expandSection('secret');
        if (isSecret && !vaultKey) {
            const unlocked = await requestUnlock();
            if (!unlocked)
                return;
        }
        persistActiveNote();
        const note = {
            id: uid(),
            title: '',
            content: '',
            pinned: false,
            tags: [],
            createdAt: Date.now(),
            updatedAt: Date.now(),
        };
        if (currentSpace())
            note.space = currentSpace();
        if (isSecret) {
            note.secret = true;
            note.locked = false;
        }
        notes.unshift(note);
        activeNoteId = note.id;
        if (window.innerWidth <= 760) {
            el.body.classList.add('editor-fullscreen');
        }
        updateFullscreenIcon();
        renderNotesList();
        renderEditor();
        el.noteTitle.focus();
        try {
            await saveNote(note);
        }
        catch (error) {
            handleFirebaseError(error);
        }
    }
    function renderTags(note) {
        el.noteTags.querySelectorAll('.tag').forEach(t => t.remove());
        note.tags.forEach((tag, index) => {
            const span = document.createElement('span');
            span.className = 'tag';
            span.innerHTML = `${escapeHtml(tag)}<button type="button" data-remove-tag="${index}">×</button>`;
            el.noteTags.insertBefore(span, el.addTagBtn);
        });
        el.noteTags.querySelectorAll('[data-remove-tag]').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const current = getNote(activeNoteId);
                if (!current)
                    return;
                current.tags.splice(Number(btn.dataset.removeTag), 1);
                current.updatedAt = Date.now();
                renderTags(current);
                try {
                    await saveNote(current);
                }
                catch (error) {
                    handleFirebaseError(error);
                }
            });
        });
    }
    function updatePinButton(isPinned) {
        el.pinNoteBtn.classList.toggle('active', !!isPinned);
        const img = el.pinNoteBtn.querySelector('img');
        img.src = isPinned ? 'pinned.svg' : 'pin.svg';
    }
    function trashBannerState(note) {
        const days = daysLeft(note);
        const date = new Date(note.deletedAt + trashTtl()).toLocaleDateString(locale, { day: 'numeric', month: 'long' });
        return {
            days,
            when: days > 0
                ? t('Удалится через {days} {unit} · {date}', { days, unit: pluralDays(days), date })
                : t('Удалится сегодня'),
            left: Math.max(0, Math.min(1, (note.deletedAt + trashTtl() - Date.now()) / trashTtl()))
        };
    }
    function fillTrashBanner(banner, note) {
        const state = trashBannerState(note);
        banner.classList.toggle('urgent', state.days <= 3);
        banner.querySelector('.trash-banner-title').textContent = t('Заметка в корзине');
        banner.querySelector('.trash-banner-text').textContent = state.when;
        banner.querySelector('.trash-banner-meter > span').style.width = `${(state.left * 100).toFixed(1)}%`;
        banner.querySelector('.trash-banner-restore').textContent = t('Восстановить');
        banner.querySelector('.trash-banner-delete').textContent = t('Удалить навсегда');
    }
    function lockTrashEditor() {
        el.noteTitle.disabled = true;
        el.noteContent.contentEditable = 'false';
    }
    function renderTrashBanner(note) {
        const existing = document.getElementById('trashBanner');
        if (existing) {
            existing.dataset.id = note.id;
            fillTrashBanner(existing, note);
            lockTrashEditor();
            return;
        }
        const banner = document.createElement('div');
        banner.id = 'trashBanner';
        banner.className = 'trash-banner';
        banner.dataset.id = note.id;
        banner.innerHTML = `
            <button class="trash-banner-back" type="button"><span aria-hidden="true"></span></button>
            <span class="trash-banner-icon" aria-hidden="true"></span>
            <div class="trash-banner-info">
                <strong class="trash-banner-title"></strong>
                <span class="trash-banner-text"></span>
                <span class="trash-banner-meter"><span></span></span>
            </div>
            <div class="trash-banner-actions">
                <button class="trash-banner-restore" type="button"></button>
                <button class="trash-banner-delete" type="button"></button>
            </div>
        `;
        fillTrashBanner(banner, note);
        banner.querySelector('.trash-banner-back').addEventListener('click', closeTrashedNote);
        document.querySelector('.editor-header').before(banner);
        document.querySelector('.editor').classList.add('trash-view');
        lockTrashEditor();
        banner.querySelector('.trash-banner-restore').addEventListener('click', () => restoreNote(banner.dataset.id));
        banner.querySelector('.trash-banner-delete').addEventListener('click', () => {
            showPermanentDeleteConfirmNotification(banner.dataset.id);
        });
    }
    function removeTrashBanner() {
        const banner = document.getElementById('trashBanner');
        if (banner)
            banner.remove();
        const editor = document.querySelector('.editor');
        if (editor)
            editor.classList.remove('trash-view');
        el.noteTitle.disabled = false;
        el.noteContent.contentEditable = 'true';
    }
    async function selectNote(id) {
        if (activeNoteId !== id) {
            await persistActiveNote();
            activeNoteId = id;
        }
        if (window.innerWidth <= 760) {
            el.body.classList.add('editor-fullscreen');
        }
        updateFullscreenIcon();
        renderEditor();
        renderNotesList();
    }
    async function persistActiveNote(force = false) {
        const note = getNote(activeNoteId);
        if (!note)
            return false;
        if (note.secret && (note.locked || !vaultKey))
            return false;
        const newTitle = el.noteTitle.value.trim();
        const newContent = el.noteContent.innerHTML;
        const changed = note.title !== newTitle ||
            note.content !== newContent;
        if (!changed && !force) {
            setNoteSaveStatus('saved');
            return true;
        }
        if (!currentUser) {
            setNoteSaveStatus('error');
            return false;
        }
        const requestId = ++saveRequestId;
        note.title = newTitle;
        note.content = newContent;
        note.updatedAt = Date.now();
        setNoteSaveStatus('saving');
        try {
            await saveNote(note);
            if (requestId !== saveRequestId) {
                return false;
            }
            setNoteSaveStatus(navigator.onLine ? 'saved' : 'local');
            return true;
        }
        catch (error) {
            if (requestId === saveRequestId) {
                setNoteSaveStatus('error');
            }
            handleFirebaseError(error);
            return false;
        }
    }
    let blurRenderTimer = null;
    function saveOnBlur() {
        const note = getNote(activeNoteId);
        const before = note && note.updatedAt;
        persistActiveNote();
        if (!note || note.updatedAt === before)
            return;
        clearTimeout(blurRenderTimer);
        blurRenderTimer = setTimeout(renderNotesList, 320);
    }
    let autosaveTimer = null;
    const SAVE_STATUS_KEY = 'startNotes.saveStatusVisible';
    let saveStatusVisible = true;
    let saveRequestId = 0;
    function loadSaveStatusVisibility() {
        try {
            saveStatusVisible =
                localStorage.getItem(SAVE_STATUS_KEY) !== 'false';
        }
        catch (e) {
            saveStatusVisible = true;
        }
        applySaveStatusVisibility();
        updateSaveStatusToggle();
    }
    function applySaveStatusVisibility() {
        if (!el.noteSaveStatus)
            return;
        el.noteSaveStatus.hidden = !saveStatusVisible;
    }
    function setNoteSaveStatus(status) {
        if (!el.noteSaveStatus)
            return;
        el.noteSaveStatus.dataset.status = status;
        const text = el.noteSaveStatus.querySelector('.note-save-text');
        if (!text)
            return;
        if (status === 'saving') {
            text.textContent = t('Сохранение…');
        }
        else if (status === 'error') {
            text.textContent = t('Не сохранено');
        }
        else if (status === 'local') {
            text.textContent = t('На устройстве');
        }
        else {
            text.textContent = t('Сохранено');
        }
    }
    function setSaveStatusVisible(visible) {
        saveStatusVisible = visible;
        try {
            localStorage.setItem(SAVE_STATUS_KEY, String(visible));
        }
        catch (e) { }
        applySaveStatusVisibility();
    }
    function debouncedAutosave() {
        clearTimeout(autosaveTimer);
        autosaveTimer = setTimeout(() => {
            persistActiveNote();
            renderNotesList();
        }, 500);
    }
    async function togglePin() {
        const note = getNote(activeNoteId);
        if (!note || note.secret)
            return;
        note.pinned = !note.pinned;
        note.updatedAt = Date.now();
        updatePinButton(note.pinned);
        renderNotesList();
        try {
            await saveNote(note);
        }
        catch (error) {
            handleFirebaseError(error);
        }
    }
    async function moveToTrash(id) {
        const index = notes.findIndex(n => n.id === id);
        if (index === -1)
            return;
        const backup = JSON.parse(JSON.stringify(notes[index]));
        backup.deletedAt = Date.now();
        notes.splice(index, 1);
        trashedNotes.unshift(backup);
        if (activeNoteId === id) {
            activeNoteId = firstOpenNoteId();
            removeTrashBanner();
            renderEditor();
        }
        renderNotesList();
        renderTrash();
        showUndoNotification(backup, index);
        try {
            await trashWrite(backup);
            await deleteDoc(doc(db, "users", currentUser.uid, "notes", id));
        }
        catch (error) {
            handleFirebaseError(error);
        }
    }
    async function openTrashedNote(id) {
        const note = getTrashedNote(id);
        if (!note)
            return;
        if (note.secret && note.locked) {
            const unlocked = await requestUnlock();
            if (!unlocked || note.locked)
                return;
        }
        await persistActiveNote();
        activeNoteId = id;
        const ghosts = captureNoteGhosts();
        if (window.innerWidth <= 760) {
            el.body.classList.add('editor-fullscreen');
        }
        updateFullscreenIcon();
        el.noteTitle.value = note.title || '';
        el.noteTitle.disabled = true;
        el.noteContent.innerHTML = note.content;
        setNoteSaveStatus('saved');
        el.noteContent.contentEditable = 'false';
        updateSecretBadge(note, true);
        updatePinButton(note.pinned);
        applyGoogleSans();
        renderTags(note);
        renderFormulas();
        updateFormatButtonsState();
        renderTrashBanner(note);
        hideCodeCopy();
        updateNoteStats();
        refreshFind(true);
        if (note.id !== lastRenderedNoteId)
            animateNoteEnter(ghosts);
        else
            discardNoteGhosts(ghosts);
        lastRenderedNoteId = note.id;
        renderNotesList();
        renderTrash();
    }
    function closeTrashedNote() {
        activeNoteId = pickNextNoteId();
        removeTrashBanner();
        el.body.classList.remove('editor-fullscreen');
        updateFullscreenIcon();
        renderEditor();
        renderNotesList();
        renderTrash();
    }
    async function restoreNote(id) {
        const idx = trashedNotes.findIndex(n => n.id === id);
        if (idx === -1)
            return;
        if (trashedNotes[idx].secret && trashedNotes[idx].locked)
            return;
        const note = { ...trashedNotes[idx] };
        delete note.deletedAt;
        trashedNotes.splice(idx, 1);
        notes.unshift(note);
        activeNoteId = note.id;
        removeTrashBanner();
        renderNotesList();
        renderTrash();
        renderEditor();
        try {
            await saveNote(note);
            await deleteDoc(doc(db, "users", currentUser.uid, "trash", id));
        }
        catch (error) {
            handleFirebaseError(error);
        }
    }
    async function permanentlyDeleteNote(id) {
        const idx = trashedNotes.findIndex(n => n.id === id);
        if (idx === -1)
            return;
        const backup = { ...trashedNotes[idx] };
        trashedNotes.splice(idx, 1);
        if (activeNoteId === id) {
            activeNoteId = pickNextNoteId();
            removeTrashBanner();
            renderEditor();
        }
        renderNotesList();
        renderTrash();
        try {
            await deleteDoc(doc(db, "users", currentUser.uid, "trash", id));
        }
        catch (error) {
            handleFirebaseError(error);
            return;
        }
        showPermanentDeleteUndoNotification(backup, idx);
    }
    const COMMAND_MAP = {
        bold: 'bold',
        italic: 'italic',
    };
    const EMPTY_FORMAT_TAGS = { bold: ['B', 'STRONG'], italic: ['I', 'EM'] };
    function applyFormat(action) {
        const command = COMMAND_MAP[action];
        if (!command)
            return;
        el.noteContent.focus();
        if (!(queryState(command) && unwrapEmptyFormatting(EMPTY_FORMAT_TAGS[action]))) {
            document.execCommand(command, false, null);
        }
        updateFormatButtonsState();
        debouncedAutosave();
    }
    function toggleCode() {
        el.noteContent.focus();
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0)
            return;
        const range = sel.getRangeAt(0);
        const pre = getAncestorTag(range.startContainer, 'PRE');
        if (pre) {
            const p = document.createElement('p');
            p.innerHTML = pre.textContent || '<br>';
            pre.replaceWith(p);
            placeCursorAtEnd(p);
            updateFormatButtonsState();
            debouncedAutosave();
            return;
        }
        let block = getAncestorBlock(range.startContainer);
        if (block && block.tagName !== 'P' && block.tagName !== 'DIV') {
            const plain = exitToParagraph(block);
            placeCursorAtEnd(plain);
        }
        const currentRange = sel.getRangeAt(0);
        const newPre = document.createElement('pre');
        const code = document.createElement('code');
        if (currentRange.collapsed) {
            code.innerHTML = '<br>';
        }
        else {
            code.appendChild(currentRange.extractContents());
        }
        newPre.appendChild(code);
        currentRange.insertNode(newPre);
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        newPre.after(p);
        const r = document.createRange();
        r.selectNodeContents(code);
        r.collapse(currentRange.collapsed);
        sel.removeAllRanges();
        sel.addRange(r);
        updateFormatButtonsState();
        debouncedAutosave();
    }
    function showFormulaPopoverForElement(formulaElement) {
        closeAllDropdowns('formula-edit');
        const savedFormula = formulaElement.dataset.formula || '';
        const popover = document.createElement('div');
        popover.className = 'link-popover formula-popover';
        popover.innerHTML = `
        <div class="notification-title">${t('Изменить формулу')}</div>

        <input
            type="text"
            class="link-popover-input formula-input"
            value="${escapeHtml(savedFormula)}"
            autocomplete="off"
            spellcheck="false"
        >

        <div class="formula-preview-label">${t('Предпросмотр')}</div>

        <div class="formula-preview">
        </div>

        <div class="notification-actions">
            <button class="notification-cancel" type="button">
                ${t('Отмена')}
            </button>

            <button class="notification-confirm apply" type="button">
                ${t('Применить')}
            </button>
        </div>
    `;
        document.body.appendChild(popover);
        const input = popover.querySelector('.formula-input');
        const preview = popover.querySelector('.formula-preview');
        input.focus();
        input.select();
        const renderPreview = () => {
            const value = input.value.trim();
            preview.textContent = '';
            if (!value) {
                preview.textContent = '';
                return;
            }
            if (window.katex) {
                try {
                    window.katex.render(value, preview, {
                        displayMode: false,
                        throwOnError: false
                    });
                }
                catch {
                    preview.textContent = value;
                }
            }
        };
        input.addEventListener('input', renderPreview);
        renderPreview();
        placeDropdown(popover, formulaElement);
        requestAnimationFrame(() => {
            popover.classList.add('visible');
        });
        function apply() {
            const value = input.value.trim();
            if (!value)
                return;
            formulaElement.dataset.formula = value;
            closeFormulaEditPopover();
            renderFormulas();
            debouncedAutosave();
        }
        popover.querySelector('.apply').addEventListener('click', apply);
        popover.querySelector('.notification-cancel').addEventListener('click', closeFormulaEditPopover);
        input.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                apply();
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                closeFormulaEditPopover();
            }
        });
        activeFormulaEditPopover = popover;
        setTimeout(() => {
            document.addEventListener('mousedown', handleFormulaEditOutsideClick);
        }, 0);
    }
    let activeFormulaEditPopover = null;
    function closeFormulaEditPopover() {
        if (!activeFormulaEditPopover)
            return;
        dismissDropdown(activeFormulaEditPopover);
        activeFormulaEditPopover = null;
        document.removeEventListener('mousedown', handleFormulaEditOutsideClick);
    }
    function handleFormulaEditOutsideClick(e) {
        if (activeFormulaEditPopover &&
            !activeFormulaEditPopover.contains(e.target)) {
            closeFormulaEditPopover();
        }
    }
    function updateLinkButtonVisibility() {
        const sel = window.getSelection();
        let show = false;
        if (sel && sel.rangeCount > 0) {
            const range = sel.getRangeAt(0);
            const inEditor = el.noteContent.contains(range.commonAncestorContainer);
            if (inEditor) {
                if (!sel.isCollapsed) {
                    show = true;
                }
                else if (getAncestorTag(range.startContainer, 'A')) {
                    show = true;
                }
            }
        }
        el.linkToolbarSection.classList.add('visible');
    }
    function getAncestorTag(node, tag) {
        tag = tag.toUpperCase();
        let cur = node.nodeType === 3 ? node.parentElement : node;
        while (cur && cur !== el.noteContent) {
            if (cur.tagName === tag) {
                return cur;
            }
            cur = cur.parentElement;
        }
        return null;
    }
    function getAncestorBlock(node) {
        let cur = node.nodeType === 3 ? node.parentElement : node;
        while (cur && cur !== el.noteContent) {
            const style = window.getComputedStyle(cur);
            if (style.display === 'block' ||
                /^H[1-6]$/.test(cur.tagName) ||
                cur.tagName === 'P' ||
                cur.tagName === 'DIV' ||
                cur.tagName === 'LI' ||
                cur.tagName === 'BLOCKQUOTE') {
                return cur;
            }
            cur = cur.parentElement;
        }
        return null;
    }
    function updateFormatButtonsState() {
        updateLinkButtonVisibility();
        el.formatButtons.forEach(btn => {
            let active = false;
            try {
                active = document.queryCommandState(COMMAND_MAP[btn.dataset.action]);
            }
            catch (e) { }
            btn.classList.toggle('active', active);
        });
        const sel = window.getSelection();
        const codeActive = sel && sel.rangeCount > 0
            ? !!getAncestorTag(sel.getRangeAt(0).startContainer, 'PRE')
            : false;
        el.codeBtn.classList.toggle('active', codeActive);
        const block = sel && sel.rangeCount
            ? getAncestorBlock(sel.getRangeAt(0).startContainer)
            : null;
        el.h1Btn.classList.toggle('active', block?.tagName === 'H1');
        el.h2Btn.classList.toggle('active', block?.tagName === 'H2');
        el.h3Btn.classList.toggle('active', block?.tagName === 'H3');
        el.quoteBtn.classList.toggle('active', block?.tagName === 'BLOCKQUOTE');
        const isChecklistBlock = block?.tagName === 'LI' && block.classList.contains('checklist-item');
        el.listULBtn.classList.toggle('active', block?.tagName === 'LI' && block.parentElement?.tagName === 'UL' && !isChecklistBlock);
        el.listOLBtn.classList.toggle('active', block?.tagName === 'LI' && block.parentElement?.tagName === 'OL');
        if (el.checklistBtn)
            el.checklistBtn.classList.toggle('active', isChecklistBlock);
        const linkActive = sel && sel.rangeCount > 0
            ? !!getAncestorTag(sel.getRangeAt(0).startContainer, 'A')
            : false;
        el.linkBtn.classList.toggle('active', linkActive);
        const activeU = selectionUnderline();
        const activeUnderlineStyle = queryState('underline')
            ? ((activeU && activeU.dataset.style) || pendingUnderlineStyle)
            : null;
        el.underlineBtns.forEach(btn => {
            btn.classList.toggle('active', btn.dataset.underlineStyle === activeUnderlineStyle);
        });
        el.strikeBtn.classList.toggle('active', queryState('strikeThrough'));
    }
    function knownTags(exclude = []) {
        const counts = new Map();
        const skip = new Set(exclude.map(t => t.toLowerCase()));
        notes.forEach(note => {
            if (note.secret && note.locked)
                return;
            (note.tags || []).forEach(tag => {
                const key = tag.toLowerCase();
                if (skip.has(key))
                    return;
                const entry = counts.get(key) || { tag, count: 0 };
                entry.count++;
                counts.set(key, entry);
            });
        });
        return [...counts.values()]
            .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, lang))
            .map(entry => entry.tag);
    }
    function addTag() {
        const note = getNote(activeNoteId);
        if (!note)
            return;
        if (el.noteTags.querySelector('.tag-input-wrap'))
            return;
        closeAllDropdowns();
        const wrap = document.createElement('span');
        wrap.className = 'tag-input-wrap';
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'tag-input';
        input.placeholder = t('название тега');
        input.maxLength = 24;
        wrap.appendChild(input);
        el.noteTags.insertBefore(wrap, el.addTagBtn);
        let done = false;
        const strip = document.createElement('div');
        strip.className = 'tag-suggest-strip';
        el.noteTags.parentElement.classList.add('tagging');
        el.noteTags.after(strip);
        let options = [];
        let highlighted = -1;
        function closeSuggest() {
            el.noteTags.parentElement.classList.remove('tagging');
            strip.remove();
            options = [];
            highlighted = -1;
        }
        function renderSuggest() {
            const query = input.value.trim().toLowerCase();
            options = knownTags(note.tags).filter(tag => !query || tag.toLowerCase().includes(query));
            highlighted = -1;
            strip.innerHTML = options
                .map((tag, i) => `<button type="button" class="tag-suggestion" data-i="${i}" style="--i:${Math.min(i, 8)}">${escapeHtml(tag)}</button>`)
                .join('');
            strip.classList.toggle('empty', !options.length);
            strip.scrollLeft = 0;
            strip.querySelectorAll('.tag-suggestion').forEach(btn => {
                btn.addEventListener('mousedown', e => e.preventDefault());
                btn.addEventListener('click', () => {
                    input.value = options[Number(btn.dataset.i)];
                    commit();
                });
            });
        }
        function moveHighlight(step) {
            if (!options.length)
                return;
            highlighted = (highlighted + step + options.length) % options.length;
            strip.querySelectorAll('.tag-suggestion').forEach((btn, i) => {
                btn.classList.toggle('active', i === highlighted);
                if (i === highlighted)
                    btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            });
        }
        function finish() {
            if (done)
                return;
            done = true;
            closeSuggest();
            wrap.remove();
        }
        async function commit() {
            if (done)
                return;
            let val = input.value.trim();
            const known = knownTags().find(tag => tag.toLowerCase() === val.toLowerCase());
            if (known)
                val = known;
            finish();
            if (!val || note.tags.some(tag => tag.toLowerCase() === val.toLowerCase()))
                return;
            note.tags.push(val);
            note.updatedAt = Date.now();
            renderTags(note);
            renderNotesList();
            try {
                await saveNote(note);
            }
            catch (error) {
                handleFirebaseError(error);
            }
        }
        input.addEventListener('keydown', e => {
            if (['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(e.key) && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || highlighted >= 0)) {
                e.preventDefault();
                moveHighlight(e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1);
            }
            if (e.key === 'Enter') {
                e.preventDefault();
                if (highlighted >= 0)
                    input.value = options[highlighted];
                commit();
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                finish();
            }
        });
        input.addEventListener('input', renderSuggest);
        input.addEventListener('blur', () => {
            setTimeout(() => commit(), 100);
        });
        input.focus();
        renderSuggest();
    }
    function getNotificationContainer() {
        let c = document.getElementById('notificationContainer');
        if (!c) {
            c = document.createElement('div');
            c.id = 'notificationContainer';
            c.className = 'notification-container';
            document.body.appendChild(c);
        }
        return c;
    }
    const MAX_NOTIFICATIONS = 2;
    function showNotification(html, onMount) {
        const n = document.createElement('div');
        n.className = 'notification';
        n.innerHTML = html;
        const container = getNotificationContainer();
        const title = (n.querySelector('.notification-title') || n).textContent.trim();
        const shown = Array.from(container.querySelectorAll('.notification:not(.leaving)'));
        shown.forEach(other => {
            const otherTitle = (other.querySelector('.notification-title') || other).textContent.trim();
            if (title && otherTitle === title && other.hideNotification)
                other.hideNotification();
        });
        const remaining = Array.from(container.querySelectorAll('.notification:not(.leaving)'));
        remaining.slice(0, Math.max(0, remaining.length - MAX_NOTIFICATIONS + 1)).forEach(other => {
            if (other.hideNotification)
                other.hideNotification();
        });
        container.appendChild(n);
        requestAnimationFrame(() => n.classList.add('visible'));
        if (onMount)
            onMount(n);
        function hide() {
            if (n.classList.contains('leaving'))
                return;
            n.classList.add('leaving');
            n.classList.remove('visible');
            setTimeout(() => n.remove(), 300);
        }
        n.hideNotification = hide;
        return { el: n, hide };
    }
    function showPermanentDeleteConfirmNotification(noteId) {
        const { el: n, hide } = showNotification(`
        <div class="notification-title">${t('Удалить заметку навсегда?')}</div>
        <div class="notification-text">
            ${t('Это действие нельзя отменить.')}
        </div>
        <div class="notification-actions">
            <button class="notification-cancel" type="button">${t('Отмена')}</button>
            <button class="notification-confirm danger" type="button">${t('Удалить')}</button>
        </div>
    `);
        n.querySelector('.notification-cancel').addEventListener('click', hide);
        n.querySelector('.notification-confirm').addEventListener('click', async () => {
            hide();
            await permanentlyDeleteNote(noteId);
        });
    }
    let clearTrashNotificationHide = null;
    function showClearTrashConfirmNotification() {
        const count = trashedNotes.length;
        if (!count || clearTrashNotificationHide)
            return;
        const hasSecret = trashedNotes.some(n => n.secret);
        const { el: n, hide } = showNotification(`
            <div class="notification-title">${t('Очистить корзину?')}</div>
            <div class="notification-text">
            ${t('Все заметки из корзины будут удалены навсегда и без возможности глянуть ещё раз 👀')}
            </div>
            <div class="notification-actions">
                <button class="notification-cancel" type="button">${t('Отмена')}</button>
                <button class="notification-confirm danger" type="button">${t('Очистить')}</button>
            </div>
        `);
        const close = () => {
            hide();
            clearTrashNotificationHide = null;
        };
        clearTrashNotificationHide = close;
        n.querySelector('.notification-cancel').addEventListener('click', close);
        n.querySelector('.notification-confirm').addEventListener('click', () => {
            close();
            emptyTrash();
        });
    }
    async function emptyTrash() {
        if (!currentUser || !trashedNotes.length)
            return;
        const ids = trashedNotes.map(n => n.id);
        const openedFromTrash = ids.includes(activeNoteId);
        trashedNotes = [];
        if (openedFromTrash) {
            activeNoteId = pickNextNoteId();
            removeTrashBanner();
            renderEditor();
        }
        renderTrash();
        renderNotesList();
        try {
            await Promise.all(ids.map(id => deleteDoc(doc(db, "users", currentUser.uid, "trash", id))));
            showToast(t('Корзина очищена'), t('Заметки отправились в далёкий путь: в вечную корзину 🫡'), 3000, 'danger');
        }
        catch (error) {
            handleFirebaseError(error);
            showErrorToast(t('Корзина очищена не полностью'), t('Оставшиеся заметки снова в корзине.'));
            try {
                await loadTrash();
                renderTrash();
            }
            catch (e) {
                console.error(e);
            }
        }
    }
    function showDeleteConfirmNotification(noteId) {
        const { el: n, hide } = showNotification(`
            <div class="notification-title">${t('Удалить заметку?')}</div>
            <div class="notification-text">${t('Заметка будет перемещена в корзину. Её можно восстановить в течение {days} {unit}.', { days: trashDays, unit: pluralDays(trashDays) })}</div>
            <div class="notification-actions">
                <button class="notification-cancel" type="button">${t('Отмена')}</button>
                <button class="notification-confirm danger" type="button">${t('Удалить')}</button>
            </div>
        `);
        n.querySelector('.notification-cancel').addEventListener('click', hide);
        n.querySelector('.notification-confirm').addEventListener('click', () => { hide(); moveToTrash(noteId); });
    }
    function showUndoNotification(noteBackup, originalIndex) {
        const DELAY = 5000;
        const { el: n, hide } = showNotification(`
            <div class="notification-title">
                ${t('Заметка удалена')}
                <span class="notification-timer">5</span>
            </div>
            <div class="notification-actions">
                <button class="notification-undo" type="button">${t('Отменить')}</button>
            </div>
            <div class="notification-progress">
                <div class="notification-progress-bar"></div>
            </div>
        `, notifEl => {
            const bar = notifEl.querySelector('.notification-progress-bar');
            requestAnimationFrame(() => {
                bar.style.transition = `width ${DELAY}ms linear`;
                requestAnimationFrame(() => { bar.style.width = '0%'; });
            });
        });
        const timerEl = n.querySelector('.notification-timer');
        let secondsLeft = 5;
        const ticker = setInterval(() => {
            secondsLeft--;
            if (timerEl)
                timerEl.textContent = secondsLeft;
            if (secondsLeft <= 0)
                clearInterval(ticker);
        }, 1000);
        function hideWithCleanup() { clearInterval(ticker); hide(); }
        n.querySelector('.notification-undo').addEventListener('click', async () => {
            const trashIdx = trashedNotes.findIndex(t => t.id === noteBackup.id);
            if (trashIdx !== -1)
                trashedNotes.splice(trashIdx, 1);
            const restored = { ...noteBackup };
            delete restored.deletedAt;
            notes.splice(Math.min(originalIndex, notes.length), 0, restored);
            activeNoteId = restored.id;
            removeTrashBanner();
            renderNotesList();
            renderTrash();
            renderEditor();
            hideWithCleanup();
            try {
                await saveNote(restored);
                await deleteDoc(doc(db, "users", currentUser.uid, "trash", noteBackup.id));
            }
            catch (error) {
                handleFirebaseError(error);
            }
        });
        setTimeout(() => { hideWithCleanup(); }, DELAY);
    }
    function showPermanentDeleteUndoNotification(noteBackup, originalIndex) {
        const DELAY = 5000;
        const { el: n, hide } = showNotification(`
        <div class="notification-title">
            ${t('Заметка удалена навсегда')}
            <span class="notification-timer">5</span>
        </div>

        <div class="notification-actions">
            <button class="notification-undo" type="button">
                ${t('Отменить')}
            </button>
        </div>

        <div class="notification-progress">
            <div class="notification-progress-bar"></div>
        </div>
    `, notifEl => {
            const bar = notifEl.querySelector('.notification-progress-bar');
            requestAnimationFrame(() => {
                bar.style.transition = `width ${DELAY}ms linear`;
                requestAnimationFrame(() => {
                    bar.style.width = '0%';
                });
            });
        });
        n.classList.add('notification-danger');
        const timerEl = n.querySelector('.notification-timer');
        let secondsLeft = 5;
        const ticker = setInterval(() => {
            secondsLeft--;
            if (timerEl) {
                timerEl.textContent = secondsLeft;
            }
            if (secondsLeft <= 0) {
                clearInterval(ticker);
            }
        }, 1000);
        function hideWithCleanup() {
            clearInterval(ticker);
            hide();
        }
        n.querySelector('.notification-undo').addEventListener('click', async () => {
            trashedNotes.splice(Math.min(originalIndex, trashedNotes.length), 0, noteBackup);
            try {
                await trashWrite(noteBackup);
            }
            catch (error) {
                handleFirebaseError(error);
                return;
            }
            activeNoteId = noteBackup.id;
            renderNotesList();
            renderTrash();
            await openTrashedNote(noteBackup.id);
            hideWithCleanup();
        });
        setTimeout(() => {
            hideWithCleanup();
        }, DELAY);
    }
    let syncNotification = null;
    function handleFirebaseError(error) {
        console.error(error);
        if (error.code === "permission-denied" ||
            error.code === "unauthenticated" ||
            error.code === "auth/user-token-expired") {
            showAuthErrorNotification();
        }
    }
    function applyHeading(tag) {
        el.noteContent.focus();
        const sel = window.getSelection();
        if (!sel.rangeCount)
            return;
        let block = getAncestorBlock(sel.getRangeAt(0).startContainer);
        if (!block) {
            block = document.createElement('p');
            block.innerHTML = '<br>';
            el.noteContent.appendChild(block);
        }
        if (block.tagName === tag) {
            const p = exitToParagraph(block);
            placeCursorAtEnd(p);
            debouncedAutosave();
            updateFormatButtonsState();
            return;
        }
        const plain = exitToParagraph(block);
        const newBlock = document.createElement(tag);
        newBlock.innerHTML = plain.innerHTML || '<br>';
        plain.replaceWith(newBlock);
        placeCursorAtEnd(newBlock);
        debouncedAutosave();
        updateFormatButtonsState();
    }
    let activeLinkPopover = null;
    function normalizeUrl(raw) {
        let url = (raw || '').trim();
        if (!url)
            return null;
        if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) {
            url = 'https://' + url;
        }
        try {
            const parsed = new URL(url);
            if (!['http:', 'https:', 'mailto:'].includes(parsed.protocol))
                return null;
            return parsed.href;
        }
        catch {
            return null;
        }
    }
    function closeLinkPopover() {
        if (!activeLinkPopover)
            return;
        dismissDropdown(activeLinkPopover);
        activeLinkPopover = null;
        document.removeEventListener('mousedown', handleLinkPopoverOutsideClick);
    }
    function handleLinkPopoverOutsideClick(e) {
        if (activeLinkPopover && !activeLinkPopover.contains(e.target) &&
            !(activeLinkPopover._anchor && activeLinkPopover._anchor.contains(e.target))) {
            closeLinkPopover();
        }
    }
    let accountPanel = null;
    const GOOGLE_ICON = '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M20.283 10.356h-8.327v3.451h4.792c-.446 2.193-2.313 3.453-4.792 3.453a5.27 5.27 0 0 1-5.279-5.28 5.27 5.27 0 0 1 5.279-5.279c1.259 0 2.397.447 3.29 1.178l2.6-2.599c-1.584-1.381-3.615-2.233-5.89-2.233a8.908 8.908 0 0 0-8.934 8.934 8.907 8.907 0 0 0 8.934 8.934c4.467 0 8.529-3.249 8.529-8.934 0-.528-.081-1.097-.202-1.625z"/></svg>';
    const GITHUB_ICON = '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M12.026 2c-5.509 0-9.974 4.465-9.974 9.974 0 4.406 2.857 8.145 6.821 9.465.499.09.679-.217.679-.481 0-.237-.008-.865-.011-1.696-2.775.602-3.361-1.338-3.361-1.338-.452-1.152-1.107-1.459-1.107-1.459-.905-.619.069-.605.069-.605 1.002.07 1.527 1.028 1.527 1.028.89 1.524 2.336 1.084 2.902.829.091-.645.351-1.085.635-1.334-2.214-.251-4.542-1.107-4.542-4.93 0-1.087.389-1.979 1.024-2.675-.101-.253-.446-1.268.099-2.64 0 0 .837-.269 2.742 1.021a9.582 9.582 0 0 1 2.496-.336 9.554 9.554 0 0 1 2.496.336c1.906-1.291 2.742-1.021 2.742-1.021.545 1.372.203 2.387.099 2.64.64.696 1.024 1.587 1.024 2.675 0 3.833-2.33 4.675-4.552 4.922.355.308.675.916.675 1.846 0 1.334-.012 2.41-.012 2.737 0 .267.178.577.687.479C19.146 20.115 22 16.379 22 11.974 22 6.465 17.535 2 12.026 2z"/></svg>';
    const DISCORD_ICON = '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M14.82 4.26a10.14 10.14 0 0 0-.53 1.1 14.66 14.66 0 0 0-4.58 0 10.14 10.14 0 0 0-.53-1.1 16 16 0 0 0-4.13 1.3 17.33 17.33 0 0 0-3 11.59 16.6 16.6 0 0 0 5.07 2.59A12.89 12.89 0 0 0 8.23 18a9.65 9.65 0 0 1-1.71-.83 3.39 3.39 0 0 0 .42-.33 11.66 11.66 0 0 0 10.12 0q.21.18.42.33a10.84 10.84 0 0 1-1.71.84 12.41 12.41 0 0 0 1.08 1.78 16.44 16.44 0 0 0 5.06-2.59 17.22 17.22 0 0 0-3-11.59 16.09 16.09 0 0 0-4.09-1.35zM8.68 14.81a1.94 1.94 0 0 1-1.8-2 1.93 1.93 0 0 1 1.8-2 1.93 1.93 0 0 1 1.8 2 1.93 1.93 0 0 1-1.8 2zm6.64 0a1.94 1.94 0 0 1-1.8-2 1.93 1.93 0 0 1 1.8-2 1.92 1.92 0 0 1 1.8 2 1.92 1.92 0 0 1-1.8 2z"/></svg>';
    const FIGMA_ICON = '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><path d="M15.332 8.668a3.333 3.333 0 0 0 0-6.663H8.668a3.333 3.333 0 0 0 0 6.663 3.333 3.333 0 0 0 0 6.665 3.333 3.333 0 0 0 0 6.664A3.334 3.334 0 0 0 12 18.664V8.668h3.332z"/><circle cx="15.332" cy="12" r="3.332"/></svg>';
    const PROVIDERS = [
        ['google', GOOGLE_ICON],
        ['github', GITHUB_ICON],
        ['discord', DISCORD_ICON],
    ];
    function providerButtonsHtml(className) {
        return PROVIDERS.map(([provider, icon]) => `
        <button type="button" class="${className}" data-provider="${provider}">
            <span class="provider-icon">${icon}</span>
            <span class="provider-label"></span>
            <span class="provider-spinner"></span>
        </button>
    `).join('');
    }
    async function loginWith(provider, scope) {
        const buttons = scope ? Array.from(scope.querySelectorAll('[data-provider]')) : [];
        const clicked = buttons.find(b => b.dataset.provider === provider);
        buttons.forEach(b => { b.disabled = true; });
        if (clicked)
            clicked.classList.add('is-loading');
        if (currentUser)
            await saveBeforeLeaving();
        try {
            await login(provider);
            closeAccountPanel();
        }
        catch (error) {
            handleFirebaseError(error);
            const code = error && error.code;
            if (code === 'auth/account-exists-with-different-credential') {
                showErrorToast(t('Вход не выполнен'), t('Почта уже привязана к другому способу входа. Нужен тот, через который создан аккаунт.'), 6000);
            }
            else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
                showErrorToast(t('Вход не выполнен'), t('Страница входа не открылась.'));
            }
        }
        finally {
            buttons.forEach(b => { b.disabled = false; });
            if (clicked)
                clicked.classList.remove('is-loading');
        }
    }
    function bindProviderButtons(scope) {
        scope.querySelectorAll('[data-provider]').forEach(btn => {
            btn.addEventListener('click', () => loginWith(btn.dataset.provider, scope));
        });
    }
    window.addEventListener('pageshow', () => {
        document.querySelectorAll('[data-provider]').forEach(btn => {
            btn.classList.remove('is-loading');
            btn.disabled = false;
        });
    });
    async function saveBeforeLeaving() {
        clearTimeout(autosaveTimer);
        try {
            await persistActiveNote();
        }
        catch (error) {
            console.error(error);
        }
    }
    function handleAccountPanelOutsideClick(e) {
        const footer = el.loginBtn.closest('.sidebar-footer');
        if (footer && footer.contains(e.target))
            return;
        closeAccountPanel();
    }
    function handleAccountPanelKeydown(e) {
        if (e.key !== 'Escape')
            return;
        e.preventDefault();
        closeAccountPanel();
        el.loginBtn.focus();
    }
    function closeAccountPanel() {
        if (!accountPanel)
            return;
        const panel = accountPanel.el;
        accountPanel = null;
        el.loginBtn.classList.remove('open');
        el.loginBtn.setAttribute('aria-expanded', 'false');
        document.removeEventListener('mousedown', handleAccountPanelOutsideClick);
        document.removeEventListener('keydown', handleAccountPanelKeydown, true);
        panel.style.pointerEvents = 'none';
        const shift = footerMotion ? new DOMMatrixReadOnly(getComputedStyle(panel.firstElementChild).transform).m42 : 0;
        if (footerMotion)
            footerMotion.finish();
        const height = footerPanelHeight(panel);
        moveFooter(panel, shift, height, height, () => panel.remove());
    }
    function toggleAccountPanel() {
        if (accountPanel) {
            closeAccountPanel();
            return;
        }
        openAccountPanel(currentUser ? 'account' : 'login');
    }
    function openAccountPanel(mode, options = {}) {
        if (el.body.classList.contains('editor-fullscreen')) {
            el.body.classList.remove('editor-fullscreen');
            updateFullscreenIcon();
        }
        let panel = accountPanel && accountPanel.el;
        const opening = !panel;
        if (!panel) {
            if (footerMotion)
                footerMotion.finish();
            panel = document.createElement('div');
            panel.className = 'account-panel open';
            panel.innerHTML = '<div class="account-panel-inner"><div class="account-panel-card"></div></div>';
            el.loginBtn.before(panel);
            document.addEventListener('mousedown', handleAccountPanelOutsideClick);
            document.addEventListener('keydown', handleAccountPanelKeydown, true);
        }
        accountPanel = { el: panel, mode };
        el.loginBtn.classList.add('open');
        el.loginBtn.setAttribute('aria-expanded', 'true');
        const card = panel.querySelector('.account-panel-card');
        if (mode === 'switch' && currentUser) {
            renderLoginCard(card, {
                title: t('Сменить аккаунт'),
                text: t('Выберите способ входа'),
                back: true
            });
        }
        else if (mode === 'login' || !currentUser)
            renderLoginCard(card, options);
        else if (mode === 'logout')
            renderLogoutCard(card);
        else
            renderAccountCard(card);
        if (opening) {
            const height = footerPanelHeight(panel);
            moveFooter(panel, height, 0, height);
        }
    }
    function renderLoginCard(card, options) {
        card.innerHTML = `
        <div class="account-panel-title"></div>
        <p class="account-panel-text"></p>
        <div class="account-panel-list account-panel-settings-list">
            <button type="button" class="account-panel-option" data-act="settings">
                <img class="account-panel-option-icon" src="settings.svg">
                <span>${t('Настройки')}</span>
            </button>
        </div>
        <div class="account-panel-providers">${providerButtonsHtml('provider-btn provider-btn-sm')}</div>
        <p class="account-panel-terms">
            ${t('Продолжая, вы соглашаетесь с')} <a href="https://cqnotes.pages.dev/terms" target="_blank" rel="noopener noreferrer">${t('условиями использования')}</a> ${t('и')} <a href="https://cqnotes.pages.dev/privacy" target="_blank" rel="noopener noreferrer">${t('политикой конфиденциальности')}</a>
        </p>
    `;
        if (options.back) {
            const actions = document.createElement('div');
            actions.className = 'notification-actions account-panel-actions account-panel-actions-top';
            actions.innerHTML = '<button type="button" class="notification-cancel" data-act="back">' + t('Назад') + '</button>';
            actions.querySelector('button').addEventListener('click', () => openAccountPanel('account'));
            card.querySelector('.account-panel-providers').after(actions);
        }
        card.querySelector('.account-panel-title').textContent = options.title || t('Вход без церемоний');
        card.querySelector('.account-panel-text').textContent =
            options.text || t('Выберите способ входа. При первом входе аккаунт создастся автоматически : без анкет и лишних шагов.');
        bindProviderButtons(card);
        card.querySelector('[data-act="settings"]').addEventListener('click', () => {
            closeAccountPanel();
            openSettings();
        });
        card.querySelector('[data-provider]').focus({ preventScroll: true });
    }
    function renderAccountCard(card) {
        card.innerHTML = `
        <div class="account-panel-user">
            <div class="account-panel-avatar" aria-hidden="true"></div>
            <div class="account-panel-info">
                <strong></strong>
                <span></span>
            </div>
        </div>
        <div class="account-panel-list">
            <button type="button" class="account-panel-option" data-act="settings">
                <img class="account-panel-option-icon" src="settings.svg">
                <span>${t('Настройки')}</span>
            </button>
            <button type="button" class="account-panel-option" data-act="switch">
                <img class="account-panel-option-icon" src="enter.svg">
                <span>${t('Сменить аккаунт')}</span>
            </button>
            <button type="button" class="account-panel-option danger" data-act="logout">
                <img class="account-panel-option-icon" src="exit.svg">
                <span>${t('Выйти из аккаунта')}</span>
            </button>
        </div>
    `;
        const name = currentUser.displayName || t('Пользователь');
        const avatar = card.querySelector('.account-panel-avatar');
        avatar.textContent = (currentUser.displayName || currentUser.email || '?').trim().charAt(0).toUpperCase();
        if (currentUser.photoURL) {
            const img = new Image();
            img.referrerPolicy = 'no-referrer';
            img.onload = () => {
                avatar.textContent = '';
                avatar.appendChild(img);
            };
            img.src = currentUser.photoURL;
        }
        card.querySelector('.account-panel-info strong').textContent = name;
        card.querySelector('.account-panel-info span').textContent = currentUser.email || '';
        card.querySelector('[data-act="settings"]').addEventListener('click', () => {
            closeAccountPanel();
            openSettings();
        });
        card.querySelector('[data-act="switch"]').addEventListener('click', () => openAccountPanel('switch'));
        card.querySelector('[data-act="logout"]').addEventListener('click', () => openAccountPanel('logout'));
        card.querySelector('[data-act="switch"]').focus({ preventScroll: true });
    }
    function renderLogoutCard(card) {
        card.innerHTML = `
        <div class="account-panel-title">${t('Выйти из аккаунта?')}</div>
        <p class="account-panel-text">${t('Заметки никуда не убегут. Войти обратно можно в любой момент.')}</p>
        <div class="notification-actions account-panel-actions">
            <button type="button" class="notification-cancel" data-act="back">${t('Остаться')}</button>
            <button type="button" class="notification-confirm danger" data-act="confirm">${t('Выйти')}</button>
        </div>
    `;
        const backBtn = card.querySelector('[data-act="back"]');
        const confirmBtn = card.querySelector('[data-act="confirm"]');
        backBtn.addEventListener('click', () => openAccountPanel('account'));
        confirmBtn.addEventListener('click', async () => {
            confirmBtn.disabled = true;
            backBtn.disabled = true;
            await saveBeforeLeaving();
            try {
                await logout();
            }
            catch (error) {
                confirmBtn.disabled = false;
                backBtn.disabled = false;
                handleFirebaseError(error);
            }
        });
        backBtn.focus();
    }
    const MENU_ICONS = {
        all: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M10 18a7.952 7.952 0 0 0 4.897-1.688l4.396 4.396 1.414-1.414-4.396-4.396A7.952 7.952 0 0 0 18 10c0-4.411-3.589-8-8-8s-8 3.589-8 8 3.589 8 8 8zm0-14c3.309 0 6 2.691 6 6s-2.691 6-6 6-6-2.691-6-6 2.691-6 6-6z"/></svg>',
        title: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 8h2V6h3.252L7.68 18H5v2h8v-2h-2.252L13.32 6H17v2h2V4H5z"/></svg>',
        content: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 19h16v2H4zm0-4h11v2H4zm0-4h16v2H4zm0-8h16v2H4zm0 4h11v2H4z"/></svg>',
        tags: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11.707 2.293A.997.997 0 0 0 11 2H6a.997.997 0 0 0-.707.293l-3 3A.996.996 0 0 0 2 6v5c0 .266.105.52.293.707l10 10a.997.997 0 0 0 1.414 0l8-8a.999.999 0 0 0 0-1.414l-10-10zM13 19.586l-9-9V6.414L6.414 4h4.172l9 9L13 19.586z"/></svg>',
        created: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 15h3v3h2v-3h3v-2h-3v-3h-2v3H8z"/><path d="M19 4h-2V2h-2v2H9V2H7v2H5c-1.103 0-2 .897-2 2v14c0 1.103.897 2 2 2h14c1.103 0 2-.897 2-2V6c0-1.103-.897-2-2-2zm.002 16H5V8h14l.002 12z"/></svg>',
        updated: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19.045 7.401c.378-.378.586-.88.586-1.414s-.208-1.036-.586-1.414l-1.586-1.586c-.378-.378-.88-.586-1.414-.586s-1.036.208-1.413.585L4 13.585V18h4.413L19.045 7.401zm-3-3 1.587 1.585-1.59 1.584-1.586-1.585 1.589-1.584zM6 16v-1.585l7.04-7.018 1.586 1.586L7.587 16H6zm-2 4h16v2H4z"/></svg>',
        alpha: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19.707 14.707A1 1 0 0 0 19 13h-7v2h4.586l-4.293 4.293A1 1 0 0 0 13 21h7v-2h-4.586l4.293-4.293zM7 3.99H5v12H2l4 4 4-4H7zM17 3h-2c-.417 0-.79.259-.937.649l-2.75 7.333h2.137L14.193 9h3.613l.743 1.981h2.137l-2.75-7.333A1 1 0 0 0 17 3zm-2.057 4 .75-2h.613l.75 2h-2.113z"/></svg>',
        down: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="m18.707 12.707-1.414-1.414L13 15.586V6h-2v9.586l-4.293-4.293-1.414 1.414L12 19.414z"/></svg>',
        up: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11 8.414V18h2V8.414l4.293 4.293 1.414-1.414L12 4.586l-6.707 6.707 1.414 1.414z"/></svg>'
    };
    let activeFilterDropdown = null;
    const SEARCH_FILTER_LABELS = {
        all: 'Везде',
        title: 'Название',
        content: 'Текст',
        tags: 'Теги',
    };
    function menuOptionHtml({ value, attr, icon, label, active }) {
        return `
            <button
                type="button"
                role="radio"
                aria-checked="${active}"
                class="search-menu-option${active ? ' active' : ''}"
                data-${attr}="${value}"
                tabindex="${active ? '0' : '-1'}">
                <span class="search-menu-icon" aria-hidden="true">${icon}</span>
                <span class="search-menu-label">${escapeHtml(label)}</span>
            </button>`;
    }
    function shiftNotesList(change) {
        const list = document.querySelector('.notes-list');
        if (!list)
            return change();
        const before = list.getBoundingClientRect().top;
        change();
        const delta = before - list.getBoundingClientRect().top;
        if (!delta || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            return;
        list.style.transition = 'none';
        list.style.transform = `translateY(${delta}px)`;
        list.getBoundingClientRect();
        list.style.transition = 'transform 0.24s var(--ease-out)';
        list.style.transform = '';
        clearTimeout(list.shiftTimer);
        list.shiftTimer = setTimeout(() => {
            list.style.transition = '';
        }, 260);
    }
    function placeSearchMenu(menu, anchorBtn) {
        const wrap = anchorBtn.closest('.search-wrap');
        if (!wrap)
            return false;
        menu.innerHTML = `<div class="search-menu-inner">${menu.innerHTML}</div>`;
        shiftNotesList(() => wrap.after(menu));
        return true;
    }
    function hideSearchMenu(menu) {
        menu.classList.remove('visible');
        menu.classList.add('leaving');
        window.setTimeout(() => shiftNotesList(() => menu.remove()), 130);
    }
    function moveMenuThumb(group, index) {
        if (!group)
            return;
        const i = Math.max(0, index);
        group.style.setProperty('--i', String(i));
        group.style.setProperty('--col', String(i % 2));
        group.style.setProperty('--r', String(Math.floor(i / 2)));
    }
    function setMenuGroupActive(buttons, activeButton) {
        buttons.forEach(option => {
            const on = option === activeButton;
            option.classList.toggle('active', on);
            option.setAttribute('aria-checked', String(on));
            option.tabIndex = on ? 0 : -1;
        });
    }
    function handleMenuArrowKeys(event, menu) {
        const current = document.activeElement;
        if (!menu.contains(current))
            return;
        const group = current.closest('[role="radiogroup"]');
        if (!group)
            return;
        const options = Array.from(group.querySelectorAll('[role="radio"]'));
        const index = options.indexOf(current);
        if (index < 0)
            return;
        const vertical = group.classList.contains('search-menu-list');
        const next = vertical ? ['ArrowDown', 'ArrowRight'] : ['ArrowRight', 'ArrowDown'];
        const prev = vertical ? ['ArrowUp', 'ArrowLeft'] : ['ArrowLeft', 'ArrowUp'];
        const grid = group.classList.contains('search-menu-grid');
        let nextIndex = index;
        if (grid && (event.key === 'ArrowDown' || event.key === 'ArrowUp'))
            nextIndex = (index + 2) % options.length;
        else if (next.includes(event.key))
            nextIndex = (index + 1) % options.length;
        else if (prev.includes(event.key))
            nextIndex = (index - 1 + options.length) % options.length;
        else if (event.key === 'Home')
            nextIndex = 0;
        else if (event.key === 'End')
            nextIndex = options.length - 1;
        else if (event.key === 'Tab') {
            const groups = Array.from(menu.querySelectorAll('[role="radiogroup"]'));
            if (groups.length < 2)
                return;
            const targetGroup = groups[(groups.indexOf(group) + (event.shiftKey ? groups.length - 1 : 1)) % groups.length];
            const target = targetGroup.querySelector('[role="radio"].active') || targetGroup.querySelector('[role="radio"]');
            if (target) {
                event.preventDefault();
                target.focus();
            }
            return;
        }
        else
            return;
        event.preventDefault();
        options[nextIndex].focus();
    }
    function closeFilterDropdown() {
        if (!activeFilterDropdown)
            return;
        const dropdown = activeFilterDropdown;
        activeFilterDropdown = null;
        hideSearchMenu(dropdown);
        el.searchFilterBtn.classList.remove('open');
        el.searchFilterBtn.setAttribute('aria-expanded', 'false');
        el.searchFilterBtn.removeAttribute('aria-controls');
        document.removeEventListener('pointerdown', handleFilterDropdownOutsideClick, true);
        document.removeEventListener('keydown', handleFilterDropdownKeydown);
    }
    function handleFilterDropdownOutsideClick(event) {
        if (activeFilterDropdown &&
            !activeFilterDropdown.contains(event.target) &&
            !el.searchFilterBtn.contains(event.target)) {
            closeFilterDropdown();
        }
    }
    function handleFilterDropdownKeydown(event) {
        if (!activeFilterDropdown)
            return;
        if (event.key === 'Escape') {
            event.preventDefault();
            closeFilterDropdown();
            el.searchFilterBtn.focus();
            return;
        }
        handleMenuArrowKeys(event, activeFilterDropdown);
    }
    function showFilterDropdown() {
        if (activeFilterDropdown) {
            closeFilterDropdown();
            return;
        }
        closeSortDropdown();
        const filterKeys = Object.keys(SEARCH_FILTER_LABELS);
        const dropdown = document.createElement('div');
        dropdown.className = 'search-menu';
        dropdown.id = 'searchFilterDropdown';
        dropdown.innerHTML = `
            <div class="search-menu-head">
                <span class="search-menu-caption">${t('Поиск по заметкам')}</span>
            </div>
            <div class="search-menu-list" role="radiogroup" style="--i:${Math.max(0, filterKeys.indexOf(searchFilter))}">
                <span class="search-menu-thumb" aria-hidden="true"></span>
                ${filterKeys.map(key => menuOptionHtml({
                    value: key,
                    attr: 'filter',
                    icon: MENU_ICONS[key],
                    label: t(SEARCH_FILTER_LABELS[key]),
                    active: key === searchFilter
                })).join('')}
            </div>
        `;
        if (!placeSearchMenu(dropdown, el.searchFilterBtn))
            return;
        activeFilterDropdown = dropdown;
        el.searchFilterBtn.classList.add('open');
        el.searchFilterBtn.setAttribute('aria-expanded', 'true');
        el.searchFilterBtn.setAttribute('aria-controls', dropdown.id);
        requestAnimationFrame(() => {
            if (activeFilterDropdown === dropdown) {
                dropdown.classList.add('visible');
                const selected = dropdown.querySelector('.search-menu-option.active');
                if (selected)
                    selected.focus({ preventScroll: true });
            }
        });
        const list = dropdown.querySelector('.search-menu-list');
        const optionButtons = Array.from(list.querySelectorAll('.search-menu-option'));
        optionButtons.forEach(button => {
            button.addEventListener('click', () => {
                const nextFilter = button.dataset.filter;
                if (!VALID_SEARCH_FILTERS.has(nextFilter))
                    return;
                searchFilter = nextFilter;
                try {
                    localStorage.setItem(SEARCH_FILTER_KEY, searchFilter);
                }
                catch (e) { }
                moveMenuThumb(list, filterKeys.indexOf(nextFilter));
                setMenuGroupActive(optionButtons, button);
                el.searchFilterBtn.classList.toggle('active', searchFilter !== 'all');
                renderNotesList();
                window.setTimeout(() => {
                    if (activeFilterDropdown === dropdown)
                        closeFilterDropdown();
                }, 280);
            });
        });
        document.addEventListener('pointerdown', handleFilterDropdownOutsideClick, true);
        document.addEventListener('keydown', handleFilterDropdownKeydown);
    }
    const SORT_LABELS = {
        created: 'Дата создания',
        updated: 'Дата изменения',
        title: 'По названию',
    };
    const SORT_ICONS = {
        created: MENU_ICONS.created,
        updated: MENU_ICONS.updated,
        title: MENU_ICONS.alpha,
    };
    function defaultSortDir(key) {
        return key === 'title' ? 'asc' : 'desc';
    }
    function isDefaultSort() {
        return sortState.key === SORT_DEFAULT.key && sortState.dir === SORT_DEFAULT.dir;
    }
    function noteComparator() {
        const { key, dir } = sortState;
        const sign = dir === 'asc' ? 1 : -1;
        const collator = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' });
        const label = n => (n.title || '').trim() || t('Заметка');
        return (x, y) => {
            let diff;
            if (key === 'title')
                diff = collator.compare(label(x), label(y));
            else if (key === 'updated')
                diff = (x.updatedAt || 0) - (y.updatedAt || 0);
            else
                diff = (x.createdAt || 0) - (y.createdAt || 0);
            return diff ? diff * sign : (y.createdAt || 0) - (x.createdAt || 0);
        };
    }
    function sortDirLabelFor(key, dir) {
        if (key === 'title')
            return dir === 'asc' ? t('А–Я') : t('Я–А');
        return dir === 'desc' ? t('сначала новые') : t('сначала старые');
    }
    function sortDirLabel() {
        return sortDirLabelFor(sortState.key, sortState.dir);
    }
    function sortDirOrder(key) {
        return key === 'title' ? ['asc', 'desc'] : ['desc', 'asc'];
    }
    function saveSortState() {
        try {
            localStorage.setItem(SORT_KEY, JSON.stringify(sortState));
        }
        catch (e) { }
    }
    function updateSortButtonState() {
        if (!el.searchSortBtn)
            return;
        el.searchSortBtn.classList.toggle('active', !isDefaultSort());
    }
    let activeSortDropdown = null;
    function closeSortDropdown() {
        if (!activeSortDropdown)
            return;
        const dropdown = activeSortDropdown;
        activeSortDropdown = null;
        hideSearchMenu(dropdown);
        el.searchSortBtn.classList.remove('open');
        el.searchSortBtn.setAttribute('aria-expanded', 'false');
        el.searchSortBtn.removeAttribute('aria-controls');
        document.removeEventListener('pointerdown', handleSortDropdownOutsideClick, true);
        document.removeEventListener('keydown', handleSortDropdownKeydown);
    }
    function handleSortDropdownOutsideClick(event) {
        if (activeSortDropdown &&
            !activeSortDropdown.contains(event.target) &&
            !el.searchSortBtn.contains(event.target)) {
            closeSortDropdown();
        }
    }
    function handleSortDropdownKeydown(event) {
        if (!activeSortDropdown)
            return;
        if (event.key === 'Escape') {
            event.preventDefault();
            closeSortDropdown();
            el.searchSortBtn.focus();
            return;
        }
        handleMenuArrowKeys(event, activeSortDropdown);
    }
    function sortOrderButtonsHtml() {
        return sortDirOrder(sortState.key).map(dir => {
            const label = sortDirLabelFor(sortState.key, dir);
            return menuOptionHtml({
                value: dir,
                attr: 'dir',
                icon: dir === 'desc' ? MENU_ICONS.down : MENU_ICONS.up,
                label: label.charAt(0).toUpperCase() + label.slice(1),
                active: dir === sortState.dir
            });
        }).join('');
    }
    function showSortDropdown() {
        if (activeSortDropdown) {
            closeSortDropdown();
            return;
        }
        closeFilterDropdown();
        const dropdown = document.createElement('div');
        dropdown.className = 'search-menu search-sort-menu';
        dropdown.id = 'searchSortDropdown';
        dropdown.innerHTML = `
            <div class="search-menu-head">
                <span class="search-menu-caption">${t('Сортировка заметок')}</span>
            </div>
            <div class="search-menu-list" role="radiogroup" style="--i:${Math.max(0, SORT_KEYS.indexOf(sortState.key))}">
                <span class="search-menu-thumb" aria-hidden="true"></span>
                ${SORT_KEYS.map(key => menuOptionHtml({
                    value: key,
                    attr: 'sort',
                    icon: SORT_ICONS[key],
                    label: t(SORT_LABELS[key]),
                    active: key === sortState.key
                })).join('')}
            </div>
            <div class="search-menu-divider" aria-hidden="true"></div>
            <div class="search-menu-list search-menu-order" role="radiogroup" style="--i:${sortDirOrder(sortState.key).indexOf(sortState.dir)}">
                <span class="search-menu-thumb" aria-hidden="true"></span>
                ${sortOrderButtonsHtml()}
            </div>
        `;
        if (!placeSearchMenu(dropdown, el.searchSortBtn))
            return;
        activeSortDropdown = dropdown;
        el.searchSortBtn.classList.add('open');
        el.searchSortBtn.setAttribute('aria-expanded', 'true');
        el.searchSortBtn.setAttribute('aria-controls', dropdown.id);
        requestAnimationFrame(() => {
            if (activeSortDropdown === dropdown) {
                dropdown.classList.add('visible');
                const selected = dropdown.querySelector('.search-menu-option.active');
                if (selected)
                    selected.focus({ preventScroll: true });
            }
        });
        const list = dropdown.querySelector('.search-menu-list');
        const seg = dropdown.querySelector('.search-menu-order');
        const optionButtons = Array.from(list.querySelectorAll('.search-menu-option'));
        const applySort = () => {
            saveSortState();
            updateSortButtonState();
            renderNotesList();
        };
        const bindOrderButtons = () => {
            const dirButtons = Array.from(seg.querySelectorAll('.search-menu-option'));
            dirButtons.forEach(button => {
                button.addEventListener('click', () => {
                    const dir = button.dataset.dir;
                    if (dir !== 'asc' && dir !== 'desc' || dir === sortState.dir)
                        return;
                    sortState = { key: sortState.key, dir };
                    moveMenuThumb(seg, sortDirOrder(sortState.key).indexOf(dir));
                    setMenuGroupActive(dirButtons, button);
                    applySort();
                });
            });
        };
        const refreshOrder = () => {
            const focused = seg.contains(document.activeElement);
            seg.querySelectorAll('.search-menu-option').forEach(button => button.remove());
            seg.insertAdjacentHTML('beforeend', sortOrderButtonsHtml());
            seg.classList.add('no-anim');
            moveMenuThumb(seg, sortDirOrder(sortState.key).indexOf(sortState.dir));
            requestAnimationFrame(() => seg.classList.remove('no-anim'));
            bindOrderButtons();
            if (focused) {
                const active = seg.querySelector('.search-menu-option.active');
                if (active)
                    active.focus({ preventScroll: true });
            }
        };
        optionButtons.forEach(button => {
            button.addEventListener('click', () => {
                const nextKey = button.dataset.sort;
                if (!SORT_KEYS.includes(nextKey) || nextKey === sortState.key)
                    return;
                sortState = { key: nextKey, dir: defaultSortDir(nextKey) };
                moveMenuThumb(list, SORT_KEYS.indexOf(nextKey));
                setMenuGroupActive(optionButtons, button);
                refreshOrder();
                applySort();
            });
        });
        bindOrderButtons();
        document.addEventListener('pointerdown', handleSortDropdownOutsideClick, true);
        document.addEventListener('keydown', handleSortDropdownKeydown);
    }
    function unwrapLink(a) {
        const parent = a.parentNode;
        while (a.firstChild)
            parent.insertBefore(a.firstChild, a);
        parent.removeChild(a);
        updateFormatButtonsState();
        debouncedAutosave();
    }
    function placeCursorAtEnd(node) {
        const sel = window.getSelection();
        const r = document.createRange();
        r.selectNodeContents(node);
        r.collapse(false);
        sel.removeAllRanges();
        sel.addRange(r);
    }
    function exitToParagraph(block) {
        if (!block)
            return null;
        if (block.tagName === 'PRE') {
            const p = document.createElement('p');
            p.textContent = block.textContent || '';
            block.replaceWith(p);
            return p;
        }
        if (block.tagName === 'LI') {
            return block.classList.contains('checklist-item')
                ? exitChecklistItem(block)
                : exitListItem(block);
        }
        if (block.tagName === 'BLOCKQUOTE' || /^H[1-6]$/.test(block.tagName)) {
            const p = document.createElement('p');
            p.innerHTML = block.innerHTML || '<br>';
            block.replaceWith(p);
            return p;
        }
        return block;
    }
    function unwrapElement(node) {
        const parent = node.parentNode;
        while (node.firstChild)
            parent.insertBefore(node.firstChild, node);
        parent.removeChild(node);
    }
    let pendingUnderlineStyle = 'solid';
    function setUnderlineClass(u, style) {
        u.dataset.style = style;
        u.className = 'u-' + style;
    }
    function normalizeUnderlines() {
        el.noteContent.querySelectorAll('u:not([data-style])').forEach(u => {
            setUnderlineClass(u, pendingUnderlineStyle);
        });
        el.noteContent.querySelectorAll('[data-style]:not(u)').forEach(node => {
            node.removeAttribute('data-style');
            node.classList.remove('u-solid', 'u-dashed', 'u-dotted', 'u-wavy');
            if (!node.getAttribute('class'))
                node.removeAttribute('class');
            if (node.getAttribute('style') === '')
                node.removeAttribute('style');
            if (node.tagName === 'SPAN' && !node.attributes.length)
                unwrapKeepingCaret(node);
        });
    }
    function unwrapKeepingCaret(node) {
        const sel = window.getSelection();
        const range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
        const hadCaret = range && node.contains(range.startContainer);
        const offset = hadCaret ? range.startOffset : 0;
        const container = hadCaret ? range.startContainer : null;
        unwrapElement(node);
        if (hadCaret && container.isConnected) {
            const r = document.createRange();
            r.setStart(container, Math.min(offset, container.length ?? container.childNodes.length));
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
        }
    }
    function unwrapEmptyFormatting(tags) {
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount || !sel.isCollapsed)
            return false;
        let wrapper = null;
        let cur = sel.getRangeAt(0).startContainer;
        cur = cur.nodeType === 3 ? cur.parentElement : cur;
        while (cur && cur !== el.noteContent) {
            if (tags.includes(cur.tagName)) {
                wrapper = cur;
                break;
            }
            cur = cur.parentElement;
        }
        if (!wrapper || wrapper.textContent.replace(/\u200B/g, '') !== '')
            return false;
        let target = wrapper.firstChild;
        while (target && target.nodeType === 1 && target.tagName !== 'BR' && target.firstChild) {
            target = target.firstChild;
        }
        const parent = wrapper.parentNode;
        const next = wrapper.nextSibling;
        unwrapElement(wrapper);
        const r = document.createRange();
        if (target && target.isConnected)
            r.setStartBefore(target);
        else if (next)
            r.setStartBefore(next);
        else
            r.setStart(parent, parent.childNodes.length);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
        return true;
    }
    function selectionUnderline() {
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount)
            return null;
        return getAncestorTag(sel.getRangeAt(0).startContainer, 'U');
    }
    function queryState(command) {
        try {
            return document.queryCommandState(command);
        }
        catch (e) {
            return false;
        }
    }
    function toggleStrike() {
        el.noteContent.focus();
        if (!(queryState('strikeThrough') && unwrapEmptyFormatting(['STRIKE', 'S']))) {
            document.execCommand('strikeThrough', false, null);
        }
        updateFormatButtonsState();
        debouncedAutosave();
    }
    function toggleUnderlineStyle(style) {
        el.noteContent.focus();
        const sel = window.getSelection();
        const u = selectionUnderline();
        const underlined = queryState('underline');
        if (underlined && u && u.dataset.style !== style &&
            (sel.isCollapsed || u.contains(sel.getRangeAt(0).endContainer))) {
            setUnderlineClass(u, style);
            pendingUnderlineStyle = style;
            updateFormatButtonsState();
            debouncedAutosave();
            return;
        }
        if (underlined && !u && pendingUnderlineStyle !== style) {
            pendingUnderlineStyle = style;
            updateFormatButtonsState();
            return;
        }
        pendingUnderlineStyle = style;
        if (!(underlined && unwrapEmptyFormatting(['U']))) {
            document.execCommand('underline', false, null);
        }
        normalizeUnderlines();
        updateFormatButtonsState();
        debouncedAutosave();
    }
    function toggleQuote() {
        el.noteContent.focus();
        const sel = window.getSelection();
        if (!sel.rangeCount)
            return;
        const range = sel.getRangeAt(0);
        if (getAncestorTag(range.startContainer, "PRE"))
            return;
        let block = getAncestorBlock(range.startContainer);
        if (!block) {
            block = document.createElement('p');
            block.innerHTML = '<br>';
            el.noteContent.appendChild(block);
        }
        if (block.tagName === 'BLOCKQUOTE') {
            const p = exitToParagraph(block);
            placeCursorAtEnd(p);
            updateFormatButtonsState();
            debouncedAutosave();
            return;
        }
        const plain = exitToParagraph(block);
        const quote = document.createElement('blockquote');
        quote.innerHTML = plain.innerHTML || '<br>';
        plain.replaceWith(quote);
        placeCursorAtEnd(quote);
        updateFormatButtonsState();
        debouncedAutosave();
    }
    function exitListItem(li) {
        const list = li.parentElement;
        const p = document.createElement('p');
        p.innerHTML = (li.innerHTML.trim() === '' || li.innerHTML.trim() === '<br>')
            ? '<br>'
            : li.innerHTML;
        const items = Array.from(list.children);
        const idx = items.indexOf(li);
        const before = items.slice(0, idx);
        const after = items.slice(idx + 1);
        const parent = list.parentElement;
        const toInsert = [];
        if (before.length) {
            const listBefore = document.createElement(list.tagName.toLowerCase());
            before.forEach(item => listBefore.appendChild(item));
            toInsert.push(listBefore);
        }
        toInsert.push(p);
        if (after.length) {
            const listAfter = document.createElement(list.tagName.toLowerCase());
            after.forEach(item => listAfter.appendChild(item));
            toInsert.push(listAfter);
        }
        toInsert.forEach(node => parent.insertBefore(node, list));
        list.remove();
        return p;
    }
    function getAncestorClass(node, className) {
        let cur = node.nodeType === 3 ? node.parentElement : node;
        while (cur && cur !== el.noteContent) {
            if (cur.classList && cur.classList.contains(className))
                return cur;
            cur = cur.parentElement;
        }
        return null;
    }
    function buildChecklistItem(innerHtml, checked) {
        const li = document.createElement('li');
        li.className = 'checklist-item';
        li.dataset.checked = checked ? 'true' : 'false';
        const text = document.createElement('span');
        text.className = 'checklist-text';
        text.innerHTML = innerHtml || '<br>';
        li.appendChild(text);
        return li;
    }
    function exitChecklistItem(li) {
        const list = li.parentElement;
        const p = document.createElement('p');
        const text = li.querySelector('.checklist-text');
        p.innerHTML = (text.innerHTML.trim() === '' || text.innerHTML.trim() === '<br>')
            ? '<br>'
            : text.innerHTML;
        const items = Array.from(list.children);
        const idx = items.indexOf(li);
        const before = items.slice(0, idx);
        const after = items.slice(idx + 1);
        const parent = list.parentElement;
        const toInsert = [];
        if (before.length) {
            const listBefore = document.createElement('ul');
            listBefore.className = 'checklist';
            before.forEach(item => listBefore.appendChild(item));
            toInsert.push(listBefore);
        }
        toInsert.push(p);
        if (after.length) {
            const listAfter = document.createElement('ul');
            listAfter.className = 'checklist';
            after.forEach(item => listAfter.appendChild(item));
            toInsert.push(listAfter);
        }
        toInsert.forEach(node => parent.insertBefore(node, list));
        list.remove();
        return p;
    }
    function saveSelection() {
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount)
            return null;
        const range = sel.getRangeAt(0);
        if (!el.noteContent.contains(range.commonAncestorContainer)) {
            return null;
        }
        return range.cloneRange();
    }
    function restoreSelection(range) {
        if (!range)
            return;
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
    }
    function closeAllDropdowns(except) {
        if (except !== 'link')
            closeLinkPopover();
        if (except !== 'table')
            closeTablePopover();
        if (except !== 'formula')
            closeFormulaPopover();
        if (except !== 'formula-edit')
            closeFormulaEditPopover();
    }
    const TOOLBAR_KEY = 'startNotes.toolbar';
    const TOOLBAR_DOCKS = new Set(['bottom', 'left', 'right']);
    const TOOLBAR_DEFAULT = { dock: 'bottom', offset: 0.5, small: false };
    let toolbarState = { ...TOOLBAR_DEFAULT };
    function loadToolbarState() {
        try {
            const raw = JSON.parse(localStorage.getItem(TOOLBAR_KEY));
            if (raw && TOOLBAR_DOCKS.has(raw.dock)) {
                const offset = Number(raw.offset);
                toolbarState = {
                    dock: raw.dock,
                    offset: Number.isFinite(offset) ? Math.max(0, Math.min(1, offset)) : 0.5,
                    small: raw.small === true
                };
            }
        }
        catch (e) { }
    }
    function saveToolbarState() {
        try {
            localStorage.setItem(TOOLBAR_KEY, JSON.stringify(toolbarState));
        }
        catch (e) { }
    }
    function applyToolbarState() {
        const root = document.documentElement;
        root.dataset.toolbarDock = toolbarState.dock;
        root.dataset.toolbarSmall = String(toolbarState.small);
        el.toolbar.style.setProperty('--toolbar-offset', String(toolbarState.offset));
    }
    function toolbarMovable() {
        return document.documentElement.dataset.editorStyle === 'focus' && window.innerWidth > 760;
    }
    function sideDockOf(anchor) {
        if (!toolbarMovable() || toolbarState.dock === 'bottom' || !anchor.closest('.toolbar'))
            return null;
        return toolbarState.dock;
    }
    function animateToolbar(frames, duration) {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            return;
        el.toolbar.animate(frames, { duration, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
    function setToolbarState(next) {
        const before = el.toolbar.getBoundingClientRect();
        toolbarState = { ...toolbarState, ...next };
        applyToolbarState();
        saveToolbarState();
        const after = el.toolbar.getBoundingClientRect();
        const dx = before.left + before.width / 2 - after.left - after.width / 2;
        const dy = before.top + before.height / 2 - after.top - after.height / 2;
        animateToolbar([
            { translate: `${dx}px ${dy}px`, scale: '0.92', opacity: 0.4 },
            { translate: '0 0', scale: '1', opacity: 1 }
        ], 280);
    }
    function setupToolbarDock() {
        const bar = el.toolbar;
        if (!bar || !el.toolbarGrip || !el.toolbarToggle)
            return;
        const editor = bar.closest('.editor');
        const footer = editor.querySelector('.editor-footer');
        const root = document.documentElement;
        const EDGE = 16;
        let drag = null;
        loadToolbarState();
        applyToolbarState();
        const limits = () => {
            const styles = getComputedStyle(editor);
            return {
                box: editor.getBoundingClientRect(),
                top: parseFloat(styles.getPropertyValue('--toolbar-top')) || 64,
                bottom: parseFloat(styles.getPropertyValue('--toolbar-bottom')) || 72
            };
        };
        const dockAt = (x, y, box) => {
            if (y > box.bottom - 150)
                return 'bottom';
            const part = (x - box.left) / box.width;
            if (part < 0.35)
                return 'left';
            return part > 0.65 ? 'right' : 'bottom';
        };
        const clamp = (value, min, max) => Math.max(min, Math.min(value, Math.max(min, max)));
        const follow = event => {
            const { box, top, bottom } = limits();
            drag.dock = dockAt(event.clientX, event.clientY, box);
            root.dataset.toolbarDock = drag.dock;
            bar.style.maxWidth = drag.dock === 'bottom' ? `${box.width - EDGE * 2}px` : '';
            const width = bar.offsetWidth;
            const height = bar.offsetHeight;
            const handle = toolbarState.small ? null : el.toolbarGrip;
            const hx = handle ? handle.offsetLeft + handle.offsetWidth / 2 : width / 2;
            const hy = handle ? handle.offsetTop + handle.offsetHeight / 2 : height / 2;
            const left = clamp(event.clientX - hx, box.left + 8, box.right - width - 8);
            const y = clamp(event.clientY - hy, box.top + 8, box.bottom - height - 8);
            bar.style.left = `${left}px`;
            bar.style.top = `${y}px`;
            const room = drag.dock === 'bottom' ? box.width - EDGE * 2 - width : box.height - top - bottom - height;
            const shift = drag.dock === 'bottom' ? left - box.left - EDGE : y - box.top - top;
            let offset = room > 0 ? clamp(shift / room, 0, 1) : 0.5;
            if (Math.abs(offset - 0.5) < 0.08)
                offset = 0.5;
            drag.offset = offset;
            const spot = drag.drop.style;
            spot.width = `${width}px`;
            spot.height = `${height}px`;
            if (drag.dock === 'bottom') {
                spot.left = `${box.left + EDGE + Math.max(0, room) * offset}px`;
                spot.top = `${footer.getBoundingClientRect().top - 6 - height}px`;
            }
            else {
                spot.left = `${drag.dock === 'left' ? box.left + EDGE : box.right - EDGE - width}px`;
                spot.top = `${box.top + top + Math.max(0, room) * offset}px`;
            }
        };
        const start = event => {
            drag.moved = true;
            closeAllDropdowns();
            hideCodeCopy();
            drag.drop = document.createElement('span');
            drag.drop.className = 'toolbar-drop';
            drag.drop.style.borderRadius = getComputedStyle(bar).borderRadius;
            editor.appendChild(drag.drop);
            bar.classList.add('dragging');
            bar.setPointerCapture(event.pointerId);
        };
        const finish = keep => {
            if (!drag)
                return;
            const done = drag;
            drag = null;
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onCancel);
            window.removeEventListener('keydown', onKey, true);
            if (!done.moved)
                return;
            const from = bar.getBoundingClientRect();
            done.drop.remove();
            bar.classList.remove('dragging');
            bar.style.left = '';
            bar.style.top = '';
            bar.style.maxWidth = '';
            if (keep) {
                toolbarState = { ...toolbarState, dock: done.dock, offset: done.offset };
                saveToolbarState();
            }
            applyToolbarState();
            const to = bar.getBoundingClientRect();
            animateToolbar([
                { translate: `${from.left - to.left}px ${from.top - to.top}px` },
                { translate: '0 0' }
            ], 260);
            const swallow = event => {
                event.preventDefault();
                event.stopPropagation();
            };
            window.addEventListener('click', swallow, { capture: true, once: true });
            setTimeout(() => window.removeEventListener('click', swallow, true), 0);
        };
        const onMove = event => {
            if (!drag || event.pointerId !== drag.id)
                return;
            if (!drag.moved) {
                if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6)
                    return;
                start(event);
            }
            follow(event);
        };
        const onUp = event => {
            if (drag && event.pointerId === drag.id)
                finish(true);
        };
        const onCancel = event => {
            if (drag && event.pointerId === drag.id)
                finish(false);
        };
        const onKey = event => {
            if (event.key !== 'Escape' || !drag || !drag.moved)
                return;
            event.preventDefault();
            event.stopPropagation();
            finish(false);
        };
        bar.addEventListener('pointerdown', event => {
            if (!toolbarMovable() || event.button !== 0 || drag)
                return;
            const button = event.target.closest('button');
            const handle = button === el.toolbarGrip || (toolbarState.small && button === el.toolbarToggle);
            if (button && !handle)
                return;
            if (!handle && event.pointerType !== 'mouse')
                return;
            drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, dock: toolbarState.dock, offset: toolbarState.offset };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onCancel);
            window.addEventListener('keydown', onKey, true);
        });
        el.toolbarGrip.addEventListener('dblclick', () => setToolbarState({ dock: 'bottom', offset: 0.5 }));
        el.toolbarGrip.addEventListener('keydown', event => {
            const dock = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'bottom' }[event.key];
            if (!dock)
                return;
            event.preventDefault();
            setToolbarState({ dock, offset: 0.5 });
        });
        el.toolbarToggle.addEventListener('click', () => {
            closeAllDropdowns();
            setToolbarState({ small: !toolbarState.small });
        });
    }
    function placeDropdown(popover, anchor) {
        popover.classList.add('tool-dropdown');
        const margin = 12;
        const gap = 10;
        const a = anchor.getBoundingClientRect();
        const p = popover.getBoundingClientRect();
        const center = a.left + a.width / 2;
        let left = center - Math.min(28, p.width / 2);
        left = Math.max(margin, Math.min(left, window.innerWidth - p.width - margin));
        let top = a.bottom + gap;
        let above = false;
        if (top + p.height > window.innerHeight - margin && a.top - p.height - gap > margin) {
            top = a.top - p.height - gap;
            above = true;
        }
        const side = sideDockOf(anchor);
        if (side) {
            const bar = el.toolbar.getBoundingClientRect();
            const middle = a.top + a.height / 2;
            above = false;
            left = side === 'left' ? bar.right + gap : bar.left - p.width - gap;
            top = Math.max(margin, Math.min(middle - Math.min(28, p.height / 2), window.innerHeight - p.height - margin));
            popover.style.setProperty('--arrow-y', `${Math.max(16, Math.min(middle - top, p.height - 16))}px`);
        }
        popover.classList.toggle('beside-left', side === 'left');
        popover.classList.toggle('beside-right', side === 'right');
        const arrow = Math.max(16, Math.min(center - left, p.width - 16));
        popover.style.left = `${left}px`;
        popover.style.top = `${top}px`;
        popover.style.setProperty('--arrow-x', `${arrow}px`);
        popover.classList.toggle('above', above);
        if (anchor.tagName === 'BUTTON') {
            anchor.classList.add('open');
            popover._anchor = anchor;
        }
    }
    function dismissDropdown(popover) {
        if (!popover)
            return;
        if (popover._anchor)
            popover._anchor.classList.remove('open');
        popover.classList.remove('visible');
        popover.classList.add('leaving');
        setTimeout(() => popover.remove(), 160);
    }
    function showLinkPopover({ url = '', withText = false, editing = false, anchor = el.linkBtn, onConfirm, onRemove }) {
        closeAllDropdowns();
        const popover = document.createElement('div');
        popover.className = 'link-popover';
        popover.innerHTML = `
        <div class="notification-title">${editing ? t('Изменить ссылку') : t('Добавить ссылку')}</div>
        ${withText ? '<input type="text" class="link-popover-input link-text-input" placeholder="' + t('Текст ссылки') + '">' : ''}
        <input type="text" class="link-popover-input link-url-input" placeholder="example.com" inputmode="url" autocapitalize="off" spellcheck="false">
        <div class="notification-actions">
            ${editing
            ? '<button class="notification-cancel link-remove" type="button">' + t('Удалить') + '</button>'
            : '<button class="notification-cancel" type="button">' + t('Отмена') + '</button>'}
            <button class="notification-confirm apply" type="button">${t('Применить')}</button>
        </div>
    `;
        document.body.appendChild(popover);
        placeDropdown(popover, anchor);
        requestAnimationFrame(() => popover.classList.add('visible'));
        const urlInput = popover.querySelector('.link-url-input');
        const textInput = popover.querySelector('.link-text-input');
        urlInput.value = url;
        const first = textInput || urlInput;
        first.focus();
        first.select();
        function confirm() {
            const value = normalizeUrl(urlInput.value);
            if (!value) {
                urlInput.focus();
                urlInput.classList.add('invalid');
                return;
            }
            const text = textInput ? textInput.value.trim() : '';
            closeLinkPopover();
            onConfirm(value, text);
        }
        popover.querySelector('.apply').addEventListener('click', confirm);
        if (editing) {
            popover.querySelector('.link-remove').addEventListener('click', () => {
                closeLinkPopover();
                onRemove();
            });
        }
        else {
            popover.querySelector('.notification-cancel').addEventListener('click', closeLinkPopover);
        }
        popover.querySelectorAll('.link-popover-input').forEach(input => {
            input.addEventListener('input', () => input.classList.remove('invalid'));
            input.addEventListener('keydown', e => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    if (input === textInput)
                        urlInput.focus();
                    else
                        confirm();
                }
                if (e.key === 'Escape') {
                    e.preventDefault();
                    closeLinkPopover();
                }
            });
        });
        setTimeout(() => document.addEventListener('mousedown', handleLinkPopoverOutsideClick), 0);
        activeLinkPopover = popover;
    }
    function linkHref(a) {
        return normalizeUrl(a.getAttribute('href') || '') || '';
    }
    function openLink(a) {
        const href = linkHref(a);
        if (href)
            window.open(href, '_blank', 'noopener,noreferrer');
    }
    function editLink(a) {
        showLinkPopover({
            url: a.getAttribute('href') || '',
            editing: true,
            anchor: a,
            onConfirm: url => {
                a.setAttribute('href', url);
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
                debouncedAutosave();
            },
            onRemove: () => unwrapLink(a)
        });
    }
    function showLinkBubble(a) {
        closeAllDropdowns();
        const href = linkHref(a);
        const popover = document.createElement('div');
        popover.className = 'link-popover link-bubble';
        popover.innerHTML = `
        <a class="link-bubble-url" target="_blank" rel="noopener noreferrer"></a>
        <div class="notification-actions">
            <button class="notification-cancel" type="button" data-act="edit">${t('Изменить')}</button>
            <button class="notification-confirm" type="button" data-act="open">${t('Открыть')}</button>
        </div>
    `;
        const urlEl = popover.querySelector('.link-bubble-url');
        urlEl.textContent = href.replace(/^https?:\/\//, '').replace(/\/$/, '') || a.getAttribute('href') || '';
        if (href)
            urlEl.href = href;
        document.body.appendChild(popover);
        placeDropdown(popover, a);
        requestAnimationFrame(() => popover.classList.add('visible'));
        popover.querySelector('[data-act="open"]').addEventListener('click', () => {
            closeLinkPopover();
            openLink(a);
        });
        popover.querySelector('[data-act="edit"]').addEventListener('click', () => editLink(a));
        urlEl.addEventListener('click', () => closeLinkPopover());
        setTimeout(() => document.addEventListener('mousedown', handleLinkPopoverOutsideClick), 0);
        activeLinkPopover = popover;
    }
    function handleNoteLinkClick(e) {
        const a = e.target.closest('a');
        if (!a || !el.noteContent.contains(a))
            return;
        if (!el.noteContent.isContentEditable) {
            e.preventDefault();
            openLink(a);
            return;
        }
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            openLink(a);
            return;
        }
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed)
            return;
        showLinkBubble(a);
    }
    function toggleLink() {
        if (activeLinkPopover && activeLinkPopover._anchor === el.linkBtn) {
            closeLinkPopover();
            return;
        }
        const sel = window.getSelection();
        let range = sel && sel.rangeCount ? sel.getRangeAt(0) : null;
        if (!range || !el.noteContent.contains(range.commonAncestorContainer)) {
            if (!el.noteContent.isContentEditable)
                return;
            range = document.createRange();
            range.selectNodeContents(el.noteContent);
            range.collapse(false);
        }
        const existingLink = getAncestorTag(range.startContainer, 'A');
        if (existingLink) {
            editLink(existingLink);
            return;
        }
        const savedRange = range.cloneRange();
        const collapsed = savedRange.collapsed;
        showLinkPopover({
            withText: collapsed,
            onConfirm: (url, text) => {
                const a = document.createElement('a');
                a.href = url;
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
                if (collapsed) {
                    a.textContent = text || url.replace(/^https?:\/\//, '').replace(/\/$/, '');
                }
                else {
                    try {
                        a.appendChild(savedRange.extractContents());
                    }
                    catch {
                        return;
                    }
                }
                el.noteContent.focus({ preventScroll: true });
                savedRange.insertNode(a);
                const s = window.getSelection();
                const r = document.createRange();
                r.setStartAfter(a);
                r.collapse(true);
                s.removeAllRanges();
                s.addRange(r);
                updateFormatButtonsState();
                debouncedAutosave();
            }
        });
    }
    function showTablePopover() {
        if (activeTablePopover) {
            closeTablePopover();
            return;
        }
        closeAllDropdowns('table');
        const savedRange = saveSelection();
        const popover = document.createElement('div');
        popover.className = 'link-popover table-popover';
        popover.innerHTML = `
        <div class="notification-title">${t('Вставить таблицу')}</div>

        <div class="table-size-grid" id="tableSizeGrid">
            ${Array.from({ length: 36 }, (_, index) => {
            const row = Math.floor(index / 6) + 1;
            const col = index % 6 + 1;
            return `
                    <button
                        type="button"
                        class="table-size-cell"
                        data-rows="${row}"
                        data-cols="${col}"
                    ></button>
                `;
        }).join('')}
        </div>

        <div class="table-size-label" id="tableSizeLabel">
            1 × 1
        </div>
    `;
        document.body.appendChild(popover);
        requestAnimationFrame(() => {
            popover.classList.add('visible');
        });
        const grid = popover.querySelector('#tableSizeGrid');
        const cells = [...popover.querySelectorAll('.table-size-cell')];
        const touch = window.matchMedia('(hover: none)').matches;
        let size = { rows: 0, cols: 0 };
        function select(rows, cols) {
            size = { rows, cols };
            popover.querySelector('#tableSizeLabel').textContent = `${rows} × ${cols}`;
            cells.forEach(item => {
                item.classList.toggle('selected', Number(item.dataset.rows) <= rows && Number(item.dataset.cols) <= cols);
            });
        }
        function insert(rows, cols) {
            closeTablePopover();
            restoreSelection(savedRange);
            insertTable(rows, cols);
        }
        if (touch) {
            popover.classList.add('touch');
            popover.querySelector('#tableSizeLabel').classList.add('hidden-label');
            grid.insertAdjacentHTML('beforebegin', `
                <div class="table-steppers">
                    ${[['rows', t('Строки')], ['cols', t('Столбцы')]].map(([key, title]) => `
                        <div class="table-stepper" data-key="${key}">
                            <span class="table-stepper-title">${title}</span>
                            <div class="table-stepper-controls">
                                <button type="button" data-step="-1">−</button>
                                <span class="table-stepper-value" id="tableSize${key}"></span>
                                <button type="button" data-step="1">+</button>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `);
            popover.insertAdjacentHTML('beforeend', `
                <button type="button" class="notification-confirm table-size-insert">${t('Вставить')}</button>
            `);
            function refresh() {
                popover.querySelector('#tableSizerows').textContent = size.rows;
                popover.querySelector('#tableSizecols').textContent = size.cols;
                popover.querySelectorAll('.table-stepper').forEach(stepper => {
                    const value = size[stepper.dataset.key];
                    stepper.querySelector('[data-step="-1"]').disabled = value <= 1;
                    stepper.querySelector('[data-step="1"]').disabled = value >= 6;
                });
            }
            popover.querySelectorAll('.table-stepper').forEach(stepper => {
                stepper.querySelectorAll('button').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const next = { ...size };
                        next[stepper.dataset.key] = Math.min(6, Math.max(1, next[stepper.dataset.key] + Number(btn.dataset.step)));
                        select(next.rows, next.cols);
                        refresh();
                    });
                });
            });
            popover.querySelector('.table-size-insert').addEventListener('click', () => insert(size.rows, size.cols));
            select(3, 3);
            refresh();
        }
        else {
            cells.forEach(cell => {
                cell.addEventListener('mouseenter', () => select(Number(cell.dataset.rows), Number(cell.dataset.cols)));
                cell.addEventListener('click', () => insert(Number(cell.dataset.rows), Number(cell.dataset.cols)));
            });
        }
        placeDropdown(popover, el.tableBtn);
        setTimeout(() => {
            document.addEventListener('pointerdown', handleTablePopoverOutsideClick);
        }, 0);
        activeTablePopover = popover;
    }
    let activeTablePopover = null;
    function closeTablePopover() {
        if (!activeTablePopover)
            return;
        dismissDropdown(activeTablePopover);
        activeTablePopover = null;
        document.removeEventListener('pointerdown', handleTablePopoverOutsideClick);
    }
    function handleTablePopoverOutsideClick(e) {
        if (activeTablePopover &&
            !activeTablePopover.contains(e.target) &&
            !el.tableBtn.contains(e.target)) {
            closeTablePopover();
        }
    }
    function insertTable(rows, cols) {
        el.noteContent.focus();
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount)
            return;
        const range = sel.getRangeAt(0);
        if (!el.noteContent.contains(range.commonAncestorContainer)) {
            return;
        }
        const table = document.createElement('table');
        table.className = 'note-table';
        const tbody = document.createElement('tbody');
        for (let row = 0; row < rows; row++) {
            const tr = document.createElement('tr');
            for (let col = 0; col < cols; col++) {
                const td = document.createElement('td');
                td.innerHTML = '<br>';
                tr.appendChild(td);
            }
            tbody.appendChild(tr);
        }
        table.appendChild(tbody);
        range.deleteContents();
        range.insertNode(table);
        const paragraph = document.createElement('p');
        paragraph.innerHTML = '<br>';
        table.after(paragraph);
        const newRange = document.createRange();
        newRange.selectNodeContents(table.rows[0].cells[0]);
        newRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(newRange);
        debouncedAutosave();
    }
    function showFormulaPopover() {
        if (activeFormulaPopover) {
            closeFormulaPopover();
            return;
        }
        closeAllDropdowns('formula');
        const savedRange = saveSelection();
        const popover = document.createElement('div');
        popover.className = 'link-popover formula-popover';
        popover.innerHTML = `
        <div class="notification-title">${t('Вставить формулу')}</div>

        <input
            type="text"
            class="link-popover-input formula-input"
            placeholder="x^2 + y^2 = z^2"
            autocomplete="off"
            spellcheck="false"
        >

        <div class="formula-preview-label">${t('Предпросмотр')}</div>

        <div class="formula-preview">
        </div>

        <div class="notification-actions">
            <button class="notification-cancel" type="button">
                ${t('Отмена')}
            </button>

            <button class="notification-confirm apply" type="button">
                ${t('Вставить')}
            </button>
        </div>
    `;
        document.body.appendChild(popover);
        const input = popover.querySelector('.formula-input');
        const preview = popover.querySelector('.formula-preview');
        placeDropdown(popover, el.formulaBtn);
        const renderPreview = () => {
            const value = input.value.trim();
            preview.innerHTML = '';
            if (!value) {
                preview.textContent = '';
                return;
            }
            if (!window.katex) {
                preview.textContent = value;
                return;
            }
            window.katex.render(value, preview, {
                displayMode: false,
                throwOnError: false,
                output: 'htmlAndMathml'
            });
        };
        function confirm() {
            const formula = input.value.trim();
            if (!formula) {
                input.focus();
                return;
            }
            closeFormulaPopover();
            restoreSelection(savedRange);
            insertFormula(formula);
        }
        input.addEventListener('input', renderPreview);
        popover.querySelector('.apply').addEventListener('click', confirm);
        popover
            .querySelector('.notification-cancel')
            .addEventListener('click', closeFormulaPopover);
        input.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                confirm();
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                closeFormulaPopover();
            }
        });
        activeFormulaPopover = popover;
        setTimeout(() => {
            document.addEventListener('mousedown', handleFormulaPopoverOutsideClick);
        }, 0);
        requestAnimationFrame(() => {
            popover.classList.add('visible');
            input.focus();
        });
        renderPreview();
    }
    let activeFormulaPopover = null;
    function closeFormulaPopover() {
        if (!activeFormulaPopover)
            return;
        dismissDropdown(activeFormulaPopover);
        activeFormulaPopover = null;
        document.removeEventListener('mousedown', handleFormulaPopoverOutsideClick);
    }
    function handleFormulaPopoverOutsideClick(e) {
        if (activeFormulaPopover &&
            !activeFormulaPopover.contains(e.target) &&
            !el.formulaBtn.contains(e.target)) {
            closeFormulaPopover();
        }
    }
    function insertFormula(formula) {
        el.noteContent.focus();
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount)
            return;
        const range = sel.getRangeAt(0);
        if (!el.noteContent.contains(range.commonAncestorContainer)) {
            return;
        }
        const formulaElement = document.createElement('span');
        formulaElement.className = 'note-formula';
        formulaElement.dataset.formula = formula;
        formulaElement.contentEditable = 'false';
        formulaElement.textContent = '';
        range.deleteContents();
        range.insertNode(formulaElement);
        const after = document.createTextNode('\u200B');
        formulaElement.after(after);
        const newRange = document.createRange();
        newRange.setStartAfter(after);
        newRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(newRange);
        renderFormulas();
        debouncedAutosave();
    }
    function renderFormulas() {
        if (!window.katex || !el.noteContent)
            return;
        const formulas = el.noteContent.querySelectorAll('.note-formula');
        formulas.forEach(formulaElement => {
            const formula = formulaElement.dataset.formula;
            if (!formula)
                return;
            try {
                window.katex.render(formula, formulaElement, {
                    displayMode: false,
                    throwOnError: false
                });
            }
            catch {
                formulaElement.textContent = formula;
            }
        });
    }
    function toggleChecklist() {
        el.noteContent.focus();
        const sel = window.getSelection();
        if (!sel.rangeCount)
            return;
        const range = sel.getRangeAt(0);
        if (getAncestorTag(range.startContainer, "PRE"))
            return;
        const item = getAncestorTag(range.startContainer, "LI");
        if (item && item.classList.contains('checklist-item')) {
            const p = exitChecklistItem(item);
            placeCursorAtEnd(p);
            updateFormatButtonsState();
            debouncedAutosave();
            return;
        }
        if (item) {
            const list = item.parentElement;
            const checklist = document.createElement('ul');
            checklist.className = 'checklist';
            Array.from(list.children).forEach(li => {
                checklist.appendChild(buildChecklistItem(li.innerHTML, false));
            });
            list.replaceWith(checklist);
            const firstText = checklist.querySelector('.checklist-text');
            if (firstText)
                placeCursorAtEnd(firstText);
            updateFormatButtonsState();
            debouncedAutosave();
            return;
        }
        let block = getAncestorBlock(range.startContainer);
        if (!block) {
            block = document.createElement('p');
            block.innerHTML = '<br>';
            el.noteContent.appendChild(block);
        }
        const plain = exitToParagraph(block);
        const checklist = document.createElement('ul');
        checklist.className = 'checklist';
        const newItem = buildChecklistItem(plain.innerHTML || '<br>', false);
        checklist.appendChild(newItem);
        plain.replaceWith(checklist);
        placeCursorAtEnd(newItem.querySelector('.checklist-text'));
        updateFormatButtonsState();
        debouncedAutosave();
    }
    function toggleList(tag) {
        el.noteContent.focus();
        const sel = window.getSelection();
        if (!sel.rangeCount)
            return;
        const range = sel.getRangeAt(0);
        if (getAncestorTag(range.startContainer, "PRE"))
            return;
        const li = getAncestorTag(range.startContainer, "LI");
        if (li) {
            const list = li.parentElement;
            const isChecklist = li.classList.contains('checklist-item');
            if (!isChecklist && list.tagName === tag) {
                const p = exitListItem(li);
                placeCursorAtEnd(p);
            }
            else {
                const newList = document.createElement(tag.toLowerCase());
                Array.from(list.children).forEach(oldItem => {
                    const newLi = document.createElement('li');
                    const textSpan = oldItem.querySelector('.checklist-text');
                    newLi.innerHTML = textSpan ? textSpan.innerHTML : oldItem.innerHTML;
                    newList.appendChild(newLi);
                });
                list.replaceWith(newList);
                placeCursorAtEnd(newList.querySelector('li') || newList);
            }
            updateFormatButtonsState();
            debouncedAutosave();
            return;
        }
        let block = getAncestorBlock(range.startContainer);
        if (!block) {
            block = document.createElement('p');
            block.innerHTML = '<br>';
            el.noteContent.appendChild(block);
        }
        const plain = exitToParagraph(block);
        const list = document.createElement(tag.toLowerCase());
        const newLi = document.createElement('li');
        newLi.innerHTML = plain.innerHTML || '<br>';
        list.appendChild(newLi);
        plain.replaceWith(list);
        placeCursorAtEnd(newLi);
        updateFormatButtonsState();
        debouncedAutosave();
    }
    function handleMarkdownShortcuts() {
        const sel = window.getSelection();
        if (!sel.rangeCount)
            return;
        const range = sel.getRangeAt(0);
        if (!range.collapsed)
            return;
        if (getAncestorTag(range.startContainer, "PRE"))
            return;
        let block = getAncestorBlock(range.startContainer);
        if (!block) {
            block = ensureBlockWrapping(range);
            if (!block)
                return;
        }
        if (['LI', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4'].includes(block.tagName))
            return;
        const preRange = document.createRange();
        preRange.selectNodeContents(block);
        preRange.setEnd(range.startContainer, range.startOffset);
        const text = preRange.toString();
        if (/^[-*]\s$/.test(text)) {
            convertBlockToList('UL', block, range);
            return;
        }
        if (/^\d+\.\s$/.test(text)) {
            convertBlockToList('OL', block, range);
        }
    }
    function ensureBlockWrapping(range) {
        let top = range.startContainer;
        while (top.parentElement && top.parentElement !== el.noteContent && top !== el.noteContent) {
            top = top.parentElement;
        }
        if (top === el.noteContent || top.parentElement !== el.noteContent)
            return null;
        const p = document.createElement('p');
        el.noteContent.insertBefore(p, top);
        p.appendChild(top);
        return p;
    }
    function convertBlockToList(tag, block, caretRange) {
        const markerRange = document.createRange();
        markerRange.selectNodeContents(block);
        markerRange.setEnd(caretRange.startContainer, caretRange.startOffset);
        markerRange.deleteContents();
        const list = document.createElement(tag.toLowerCase());
        const li = document.createElement('li');
        while (block.firstChild)
            li.appendChild(block.firstChild);
        if (!li.hasChildNodes())
            li.innerHTML = '<br>';
        list.appendChild(li);
        block.replaceWith(list);
        const sel = window.getSelection();
        const r = document.createRange();
        r.selectNodeContents(li);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
        updateFormatButtonsState();
        debouncedAutosave();
    }
    function handleEditorKeydown(e) {
        if (e.key === "Enter" && !e.shiftKey) {
            const sel = window.getSelection();
            if (!sel.rangeCount)
                return;
            const range = sel.getRangeAt(0);
            const checkText = getAncestorClass(range.startContainer, 'checklist-text');
            if (checkText) {
                e.preventDefault();
                const li = checkText.closest('.checklist-item');
                if (checkText.innerHTML.trim() === '' || checkText.innerHTML.trim() === '<br>') {
                    const p = exitChecklistItem(li);
                    const r = document.createRange();
                    r.selectNodeContents(p);
                    r.collapse(true);
                    sel.removeAllRanges();
                    sel.addRange(r);
                    updateFormatButtonsState();
                    debouncedAutosave();
                    return;
                }
                const afterRange = range.cloneRange();
                afterRange.setEnd(checkText, checkText.childNodes.length);
                const afterFragment = afterRange.extractContents();
                const newItem = buildChecklistItem('', false);
                const newText = newItem.querySelector('.checklist-text');
                newText.innerHTML = '';
                newText.appendChild(afterFragment);
                if (!newText.hasChildNodes())
                    newText.innerHTML = '<br>';
                li.after(newItem);
                const r = document.createRange();
                r.selectNodeContents(newText);
                r.collapse(true);
                sel.removeAllRanges();
                sel.addRange(r);
                updateFormatButtonsState();
                debouncedAutosave();
                return;
            }
            const block = getAncestorBlock(range.startContainer);
            if (block?.tagName === "BLOCKQUOTE") {
                e.preventDefault();
                const p = document.createElement("p");
                p.innerHTML = "<br>";
                block.after(p);
                const newRange = document.createRange();
                newRange.setStart(p, 0);
                newRange.collapse(true);
                sel.removeAllRanges();
                sel.addRange(newRange);
                debouncedAutosave();
                updateFormatButtonsState();
            }
            return;
        }
        if (e.key === "Backspace") {
            const sel = window.getSelection();
            if (!sel.rangeCount)
                return;
            const range = sel.getRangeAt(0);
            if (!range.collapsed)
                return;
            const li = getAncestorTag(range.startContainer, "LI");
            if (!li)
                return;
            const isChecklist = li.classList.contains('checklist-item');
            const measureNode = isChecklist ? li.querySelector('.checklist-text') : li;
            const preRange = document.createRange();
            preRange.selectNodeContents(measureNode);
            preRange.setEnd(range.startContainer, range.startOffset);
            if (preRange.toString().length > 0)
                return;
            e.preventDefault();
            const p = isChecklist ? exitChecklistItem(li) : exitListItem(li);
            const r = document.createRange();
            r.selectNodeContents(p);
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
            updateFormatButtonsState();
            debouncedAutosave();
        }
    }
    function insertPlainText(text) {
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount)
            return;
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const lines = text.split(/\r\n|\r|\n/);
        const fragment = document.createDocumentFragment();
        lines.forEach((line, i) => {
            fragment.appendChild(document.createTextNode(line));
            if (i < lines.length - 1)
                fragment.appendChild(document.createElement('br'));
        });
        const lastNode = fragment.lastChild;
        range.insertNode(fragment);
        if (lastNode) {
            const newRange = document.createRange();
            newRange.setStartAfter(lastNode);
            newRange.collapse(true);
            sel.removeAllRanges();
            sel.addRange(newRange);
        }
    }
    function handlePaste(e) {
        e.preventDefault();
        const text = (e.clipboardData || window.clipboardData).getData('text/plain');
        if (!text)
            return;
        insertPlainText(text);
        updateFormatButtonsState();
        debouncedAutosave();
    }
    function showSyncNotification() {
        if (syncNotification)
            return;
        const { el: n, hide } = showNotification(`
        <div class="notification-title">${t('Нет подключения к интернету.')}</div>
        <div class="notification-text">
            ${t('Показаны заметки, сохранённые на устройстве.')}
            ${t('Изменения отправятся на сервер, когда связь вернётся.')}
        </div>
        <div class="notification-actions">
            <button class="notification-confirm sync-reload-btn" type="button">
                ${t('Обновить страницу')}
            </button>
        </div>
    `);
        n.classList.add('notification-auth');
        syncNotification = { el: n, hide };
        n.querySelector('.sync-reload-btn').addEventListener('click', () => {
            window.location.reload();
        });
    }
    function hideSyncNotification() {
        if (!syncNotification)
            return;
        syncNotification.hide();
        syncNotification = null;
    }
    function applyUIStyle(style, persist = true) {
        const next = UI_STYLE_KEYS.has(style) ? style : 'updated';
        activeUIStyle = next;
        document.documentElement.dataset.uiStyle = next;
        el.uiStyleOptions.forEach(option => {
            const selected = option.dataset.uiStyleChoice === next;
            option.classList.toggle('active', selected);
            option.setAttribute('aria-checked', String(selected));
        });
        if (next === 'minimal')
            el.footerRow.appendChild(el.settingsBtn);
        else
            el.sidebarHeader.insertBefore(el.settingsBtn, el.newNoteBtn);
        if (persist) {
            try {
                localStorage.setItem(UI_STYLE_KEY, next);
            }
            catch (e) { }
        }
    }
    function applyEditorStyle(style, persist = true) {
        const next = EDITOR_STYLE_KEYS.has(style) ? style : 'classic';
        document.documentElement.dataset.editorStyle = next;
        el.editorStyleOptions.forEach(option => {
            const selected = option.dataset.editorStyleChoice === next;
            option.classList.toggle('active', selected);
            option.setAttribute('aria-checked', String(selected));
        });
        closeAllDropdowns();
        hideCodeCopy();
        if (persist) {
            try {
                localStorage.setItem(EDITOR_STYLE_KEY, next);
            }
            catch (e) { }
        }
    }
    let footerMotion = null;
    function syncFooterHeight(height = el.sidebarFooter.offsetHeight) {
        el.sidebarShell.style.setProperty('--sidebar-footer-height', `${height}px`);
    }
    function moveFooter(panel, from, to, height, after) {
        const footer = el.sidebarFooter;
        const inner = panel.firstElementChild;
        const options = { duration: 240, easing: 'cubic-bezier(0.22, 0.8, 0.28, 1)', fill: 'both' };
        const frames = [{ transform: `translateY(${from}px)` }, { transform: `translateY(${to}px)` }];
        const motions = [
            footer.animate(frames, { ...options, pseudoElement: '::before' }),
            inner.animate(frames, options)
        ];
        const motion = {
            finish() {
                if (footerMotion !== motion)
                    return;
                footerMotion = null;
                motions.forEach(item => item.cancel());
                footer.style.marginTop = '';
                if (after)
                    after();
                syncFooterHeight();
            }
        };
        footerMotion = motion;
        footer.style.marginTop = `${-height}px`;
        syncFooterHeight(footer.offsetHeight - height);
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            motion.finish();
        else
            motions[1].onfinish = motion.finish;
    }
    function footerPanelHeight(panel) {
        return panel.offsetHeight + (parseFloat(getComputedStyle(el.footerRow).rowGap) || 0);
    }
    function setupSettingsPanelBounds() {
        if (!el.sidebarShell || !el.sidebarFooter)
            return;
        const sync = () => {
            if (!footerMotion)
                syncFooterHeight();
        };
        sync();
        if (typeof ResizeObserver !== 'undefined') {
            settingsFooterResizeObserver = new ResizeObserver(sync);
            settingsFooterResizeObserver.observe(el.sidebarFooter);
        }
        else {
            window.addEventListener('resize', sync, { passive: true });
        }
    }
    function openSettings() {
        closeAccountPanel();
        closeFilterDropdown();
        closeSortDropdown();
        el.settingsPanel.classList.add('open');
        el.body.classList.add('settings-open');
        el.settingsBtn.setAttribute('aria-expanded', 'true');
    }
    function closeSettings() {
        if (!el.settingsPanel.classList.contains('open'))
            return;
        hideTrashDaysConfirm();
        el.settingsPanel.classList.remove('open');
        el.body.classList.remove('settings-open');
        el.settingsBtn.setAttribute('aria-expanded', 'false');
    }
    function syncSelectorThumb(selector, activeOption) {
        if (!selector || !activeOption)
            return;
        const options = Array.from(selector.querySelectorAll('.theme-option'));
        const index = options.indexOf(activeOption);
        if (index < 0)
            return;
        selector.style.setProperty('--selector-count', String(options.length));
        selector.style.setProperty('--selector-index', String(index));
    }
    function syncAllSelectorThumbs() {
        document.querySelectorAll('.theme-selector').forEach(selector => {
            syncSelectorThumb(selector, selector.querySelector('.theme-option.active'));
        });
    }
    let themeTransitionTimer = null;
    function applyTheme(theme, transition = false) {
        const root = document.documentElement;
        const actualTheme = theme === "system"
            ? (window.matchMedia("(prefers-color-scheme: dark)").matches
                ? "dark"
                : "light")
            : theme;
        const shouldTransition = transition &&
            !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
            root.getAttribute('data-theme') !== actualTheme;
        clearTimeout(themeTransitionTimer);
        const update = () => {
            root.setAttribute("data-theme", actualTheme);
            el.themeOptions.forEach(btn => btn.classList.toggle("active", btn.dataset.theme === theme));
            const themeSelector = document.querySelector('.theme-selector:not(.lang-selector):not(.trash-days-selector)');
            syncSelectorThumb(themeSelector, themeSelector?.querySelector('.theme-option.active'));
            try {
                localStorage.setItem(THEME_KEY, theme);
            }
            catch (e) { }
            const themeColor = document.querySelector('meta[name="theme-color"]');
            if (themeColor) {
                const panel = getComputedStyle(root).getPropertyValue('--panel').trim();
                themeColor.content = panel || (actualTheme === 'dark' ? '#000000' : '#ffffff');
            }
            updateWelcomeThemeIcon();
        };
        if (!shouldTransition) {
            root.classList.remove('theme-transition');
            update();
            return;
        }
        if (typeof document.startViewTransition === 'function') {
            root.classList.remove('theme-transition');
            try {
                document.startViewTransition(update);
                return;
            }
            catch (e) { }
        }
        root.classList.add('theme-transition');
        update();
        themeTransitionTimer = setTimeout(() => root.classList.remove('theme-transition'), 190);
    }
    function loadTheme() {
        applyTheme(themeSetting());
    }
    const THEME_LABELS = { light: 'Светлая тема', dark: 'Тёмная тема', system: 'Системная тема' };
    const THEME_ICONS = { light: 'sun.svg', dark: 'moon.svg', system: 'device.svg' };
    function themeSetting() {
        try {
            const saved = localStorage.getItem(THEME_KEY);
            return THEME_LABELS[saved] ? saved : 'system';
        }
        catch (e) {
            return 'system';
        }
    }
    function updateWelcomeThemeIcon() {
        const menu = $('#welcomeTheme');
        if (!menu)
            return;
        const theme = themeSetting();
        menu.querySelector('.theme-menu-icon').src = THEME_ICONS[theme];
        menu.querySelector('.theme-menu-label-text').textContent = t(THEME_LABELS[theme]);
        menu.querySelectorAll('[data-theme-choice]').forEach(option => {
            option.classList.toggle('active', option.dataset.themeChoice === theme);
        });
    }
    function closeMenuOnOutside(menu, close) {
        const onDown = e => { if (!menu.contains(e.target))
            close(); };
        const onKey = e => { if (e.key === 'Escape')
            close(); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }
    function setupWelcomeThemeMenu() {
        const menu = $('#welcomeTheme');
        if (!menu)
            return;
        const button = menu.querySelector('.theme-menu-btn');
        const list = menu.querySelector('.theme-menu-list');
        let detach = null;
        const positionArrow = () => {
            const buttonRect = button.getBoundingClientRect();
            const listRect = list.getBoundingClientRect();
            const center = buttonRect.left + buttonRect.width / 2 - listRect.left;
            const offset = Math.max(16, Math.min(listRect.width - 16, center));
            list.style.setProperty('--arrow-x', `${offset}px`);
        };
        button.addEventListener('transitionend', event => {
            if (event.target.classList.contains('theme-menu-label'))
                positionArrow();
        });
        window.addEventListener('resize', () => {
            if (menu.classList.contains('open'))
                positionArrow();
        });
        const close = () => {
            menu.classList.remove('open');
            if (detach) {
                detach();
                detach = null;
            }
        };
        button.addEventListener('click', () => {
            if (menu.classList.contains('open')) {
                close();
                return;
            }
            menu.classList.add('open');
            positionArrow();
            window.requestAnimationFrame(positionArrow);
            detach = closeMenuOnOutside(menu, close);
        });
        menu.querySelectorAll('[data-theme-choice]').forEach(option => {
            option.addEventListener('click', () => {
                applyTheme(option.dataset.themeChoice, true);
                close();
            });
        });
        updateWelcomeThemeIcon();
    }
    function setupTechInfo() {
        document.querySelectorAll('[data-app-version]').forEach(n => { n.textContent = APP_VERSION; });
        document.querySelectorAll('[data-app-build]').forEach(n => { n.textContent = appBuildDate(); });
        const wrap = $('#techInfo');
        if (!wrap)
            return;
        let detach = null;
        const close = () => {
            wrap.classList.remove('open');
            if (detach) {
                detach();
                detach = null;
            }
        };
        wrap.querySelector('.tech-info-btn').addEventListener('click', () => {
            if (wrap.classList.contains('open')) {
                close();
                return;
            }
            wrap.classList.add('open');
            detach = closeMenuOnOutside(wrap, close);
        });
    }
    function applyFontSize(size) {
        document.documentElement.style.setProperty('--font-size-base', size + 'px');
        if (el.fontPreview)
            el.fontPreview.style.fontSize = size + 'px';
        if (el.fontSize)
            el.fontSize.value = size;
        try {
            localStorage.setItem(FONT_KEY, String(size));
        }
        catch (e) { }
    }
    function loadFontSize() {
        let size = 16;
        try {
            const s = localStorage.getItem(FONT_KEY);
            if (s)
                size = Number(s);
        }
        catch (e) { }
        applyFontSize(size);
    }
    onUserChanged(async (user) => {
        closeAccountPanel();
        if ((user ? user.uid : null) !== (currentUser ? currentUser.uid : null))
            resetVaultState();
        currentUser = user;
        plainTexts.clear();
        noteCards.clear();
        spaceSettingsPromise = null;
        separateBySignIn = false;
        savedSeparateBySignIn = false;
        trashDays = 15;
        updateSpaceSetting();
        updateTrashDaysControls();
        const img = el.loginBtn.querySelector('img');
        const title = el.loginBtn.querySelector('strong');
        if (user) {
            el.welcomeScreen.classList.remove('visible');
            stopWelcomeIntro();
            el.body.classList.add('app-loading');
            isLoading = true;
            renderNotesList();
            document.documentElement.classList.remove('auth-pending');
            playAppEnter();
            img.src = 'exit.svg';
            title.textContent = user.displayName || t('Пользователь');
            updateProviderIcon();
            try {
                await Promise.all([
                    loadNotes(),
                    loadTrash(),
                    loadVaultMeta().catch(metaError => console.error(metaError))
                ]);
            }
            catch (error) {
                handleFirebaseError(error);
            }
            finally {
                isLoading = false;
                clearNotesLoader();
            }
            if (currentUser !== user)
                return;
            activeNoteId = pickNextNoteId();
            await importWelcomeDraft();
            revealApp();
            checkLegalUpdates(user);
        }
        else {
            notes = [];
            trashedNotes = [];
            otherNotes = [];
            otherTrash = [];
            activeNoteId = null;
            isLoading = false;
            clearNotesLoader();
            selectedNoteIds.clear();
            img.src = 'enter.svg';
            title.textContent = t('Войти');
            updateProviderIcon();
            el.body.classList.remove('app-loading');
            el.welcomeScreen.classList.add('visible');
            startWelcomeIntro();
            document.documentElement.classList.remove('auth-pending');
        }
        renderNotesList();
        renderTrash();
        renderEditor();
        renderSelectionBar();
    });
    function toggleFullscreen() {
        el.body.classList.toggle('editor-fullscreen');
        updateFullscreenIcon();
    }
    function updateFullscreenIcon() {
        if (!el.fullscreenIcon)
            return;
        const isMobile = window.innerWidth <= 760;
        const isFullscreen = el.body.classList.contains('editor-fullscreen');
        if (isMobile) {
            el.fullscreenIcon.src = 'left.svg';
        }
        else {
            el.fullscreenIcon.src = isFullscreen
                ? 'minimize.svg'
                : 'maximize.svg';
        }
    }
    const FIND_LIMIT = 5000;
    const FIND_BLOCK_TAGS = new Set(['P', 'DIV', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'TD', 'TH', 'TR', 'BR', 'UL', 'OL', 'TABLE']);
    const findHighlights = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight === 'function';
    const findState = { open: false, matches: [], index: -1, caseSensitive: false };
    let findRefreshTimer = null;
    function escapeRegExp(str) {
        return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
    function buildFindIndex() {
        let text = '';
        const segments = [];
        const walker = document.createTreeWalker(el.noteContent, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
            acceptNode(node) {
                return node.nodeType === 1 && node.classList.contains('note-formula')
                    ? NodeFilter.FILTER_REJECT
                    : NodeFilter.FILTER_ACCEPT;
            }
        });
        let node;
        while ((node = walker.nextNode())) {
            if (node.nodeType === 1) {
                if (FIND_BLOCK_TAGS.has(node.tagName))
                    text += '\n';
                continue;
            }
            segments.push({ node, start: text.length, end: text.length + node.data.length });
            text += node.data;
        }
        return { text, segments };
    }
    function findBoundary(segments, offset, isEnd) {
        for (const seg of segments) {
            if (isEnd ? (offset > seg.start && offset <= seg.end) : (offset >= seg.start && offset < seg.end)) {
                return [seg.node, offset - seg.start];
            }
        }
        return null;
    }
    function canReplace() {
        return !!(getNote(activeNoteId) && el.noteContent.isContentEditable);
    }
    function paintFind() {
        const { matches, index } = findState;
        if (findHighlights) {
            CSS.highlights.delete('find-match');
            CSS.highlights.delete('find-current');
            if (findState.open && matches.length) {
                CSS.highlights.set('find-match', new Highlight(...matches.filter((_, i) => i !== index)));
                if (matches[index])
                    CSS.highlights.set('find-current', new Highlight(matches[index]));
            }
        }
        const query = el.findInput.value;
        el.findCount.classList.toggle('empty', !!query && !matches.length);
        el.findCount.textContent = matches.length
            ? t('{n} из {total}', { n: index + 1, total: `${matches.length}${matches.length >= FIND_LIMIT ? '+' : ''}` })
            : (query ? t('нет совпадений') : '');
        const replaceable = canReplace();
        el.replaceInput.disabled = !replaceable;
        el.replaceBtn.disabled = !replaceable || !matches.length;
        el.replaceAllBtn.disabled = !replaceable || !matches.length;
        el.findPrevBtn.disabled = matches.length < 2;
        el.findNextBtn.disabled = matches.length < 2;
    }
    function scrollToMatch(range) {
        if (!range)
            return;
        const rect = range.getBoundingClientRect();
        const box = el.noteContent.getBoundingClientRect();
        if (rect.top < box.top + 16 || rect.bottom > box.bottom - 16) {
            el.noteContent.scrollTop += rect.top - box.top - box.height / 3;
        }
    }
    function collectMatches() {
        const query = el.findInput.value;
        const matches = [];
        if (query && (getNote(activeNoteId) || getTrashedNote(activeNoteId))) {
            const { text, segments } = buildFindIndex();
            const re = new RegExp(escapeRegExp(query), findState.caseSensitive ? 'gu' : 'giu');
            let m;
            while ((m = re.exec(text)) && matches.length < FIND_LIMIT) {
                if (!m[0].length) {
                    re.lastIndex++;
                    continue;
                }
                const start = findBoundary(segments, m.index, false);
                const end = findBoundary(segments, m.index + m[0].length, true);
                if (!start || !end)
                    continue;
                const range = document.createRange();
                range.setStart(start[0], start[1]);
                range.setEnd(end[0], end[1]);
                matches.push(range);
            }
        }
        return matches;
    }
    function refreshFind(reset = false, after = null) {
        clearTimeout(findRefreshTimer);
        if (!findState.open)
            return;
        const previous = findState.index;
        findState.matches = collectMatches();
        const total = findState.matches.length;
        if (!total) {
            findState.index = -1;
        }
        else if (after) {
            const next = findState.matches.findIndex(r => r.compareBoundaryPoints(Range.START_TO_START, after) >= 0);
            findState.index = next === -1 ? 0 : next;
        }
        else {
            findState.index = reset || previous < 0 ? 0 : Math.min(previous, total - 1);
        }
        paintFind();
        if (reset || after)
            scrollToMatch(findState.matches[findState.index]);
    }
    function scheduleFindRefresh() {
        if (!findState.open)
            return;
        clearTimeout(findRefreshTimer);
        findRefreshTimer = setTimeout(() => refreshFind(), 150);
    }
    function stepFind(delta) {
        const total = findState.matches.length;
        if (!total)
            return;
        findState.index = (findState.index + delta + total) % total;
        paintFind();
        scrollToMatch(findState.matches[findState.index]);
    }
    function openFind(replace = false) {
        if (!getNote(activeNoteId) && !getTrashedNote(activeNoteId))
            return;
        const sel = window.getSelection();
        if (sel && sel.rangeCount && !sel.isCollapsed && el.noteContent.contains(sel.getRangeAt(0).commonAncestorContainer)) {
            const picked = sel.toString();
            if (picked.trim() && picked.length <= 200 && !/\n/.test(picked))
                el.findInput.value = picked;
        }
        findState.open = true;
        el.findBar.hidden = false;
        el.findHeaderBtn.classList.add('active');
        refreshFind(true);
        const target = replace && canReplace() ? el.replaceInput : el.findInput;
        target.focus();
        target.select();
    }
    function closeFind(selectCurrent = false) {
        if (!findState.open)
            return;
        const current = findState.matches[findState.index];
        findState.open = false;
        findState.matches = [];
        findState.index = -1;
        clearTimeout(findRefreshTimer);
        el.findBar.hidden = true;
        el.findHeaderBtn.classList.remove('active');
        if (findHighlights) {
            CSS.highlights.delete('find-match');
            CSS.highlights.delete('find-current');
        }
        if (selectCurrent && current && window.innerWidth > 760) {
            el.noteContent.focus({ preventScroll: true });
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(current);
        }
    }
    function selectRangeInEditor(range) {
        el.noteContent.focus({ preventScroll: true });
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
    }
    function insertReplacement(value) {
        if (value)
            document.execCommand('insertText', false, value);
        else
            document.execCommand('delete', false, null);
    }
    function replaceCurrent() {
        const range = findState.matches[findState.index];
        if (!range || !canReplace())
            return;
        selectRangeInEditor(range);
        insertReplacement(el.replaceInput.value);
        const sel = window.getSelection();
        const caret = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
        refreshFind(false, caret);
        el.replaceInput.focus();
    }
    function replaceAll() {
        const matches = findState.matches.slice();
        if (!matches.length || !canReplace())
            return;
        const value = el.replaceInput.value;
        for (let i = matches.length - 1; i >= 0; i--) {
            selectRangeInEditor(matches[i]);
            insertReplacement(value);
        }
        refreshFind(true);
        el.replaceInput.focus();
    }
    function findShortcutAllowed(e) {
        if (!currentUser || (!getNote(activeNoteId) && !getTrashedNote(activeNoteId)))
            return false;
        if (e.target instanceof Element && e.target.closest('.sidebar, .notification, .link-popover'))
            return false;
        if (window.innerWidth <= 760 && !el.body.classList.contains('editor-fullscreen'))
            return false;
        return true;
    }
    function setupFind() {
        el.findHeaderBtn.addEventListener('click', () => {
            if (findState.open)
                closeFind();
            else
                openFind();
        });
        el.findInput.addEventListener('input', () => refreshFind(true));
        el.findInput.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                stepFind(e.shiftKey ? -1 : 1);
            }
        });
        el.replaceInput.addEventListener('keydown', e => {
            if (e.key !== 'Enter')
                return;
            e.preventDefault();
            if (e.metaKey || e.ctrlKey)
                replaceAll();
            else
                replaceCurrent();
        });
        el.findCaseBtn.addEventListener('click', () => {
            findState.caseSensitive = !findState.caseSensitive;
            el.findCaseBtn.classList.toggle('active', findState.caseSensitive);
            refreshFind(true);
        });
        el.findPrevBtn.addEventListener('click', () => stepFind(-1));
        el.findNextBtn.addEventListener('click', () => stepFind(1));
        el.replaceBtn.addEventListener('click', replaceCurrent);
        el.replaceAllBtn.addEventListener('click', replaceAll);
        el.findCloseBtn.addEventListener('click', () => closeFind());
        el.findBar.addEventListener('keydown', e => {
            if (e.key === 'Escape') {
                e.preventDefault();
                closeFind(true);
            }
        });
        document.addEventListener('keydown', e => {
            const mod = e.metaKey || e.ctrlKey;
            if (!mod)
                return;
            const isReplace = (e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.code === 'KeyH') ||
                (e.metaKey && e.altKey && !e.shiftKey && e.code === 'KeyF');
            const isFind = !isReplace && !e.altKey && !e.shiftKey && e.code === 'KeyF';
            const isNext = findState.open && !e.altKey && e.code === 'KeyG';
            if (isNext) {
                e.preventDefault();
                stepFind(e.shiftKey ? -1 : 1);
                return;
            }
            if ((isFind || isReplace) && findShortcutAllowed(e)) {
                e.preventDefault();
                openFind(isReplace);
            }
        });
        el.noteContent.addEventListener('keydown', e => {
            if (e.key === 'Escape' && findState.open) {
                e.preventDefault();
                closeFind();
            }
        });
    }
    const CIPHER_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let welcomeTimers = [];
    function welcomeLater(fn, ms) {
        welcomeTimers.push(setTimeout(fn, ms));
    }
    function stopWelcomeIntro() {
        welcomeTimers.forEach(clearTimeout);
        welcomeTimers = [];
    }
    function randomCipher(length) {
        const bytes = crypto.getRandomValues(new Uint8Array(length));
        return Array.from(bytes, b => CIPHER_CHARS[b % CIPHER_CHARS.length]).join('');
    }
    let securityKey = null;
    let securitySeq = 0;
    function securityBase64(bytes) {
        let binary = '';
        bytes.forEach(b => { binary += String.fromCharCode(b); });
        return btoa(binary);
    }
    function securityRandomFallback(text) {
        return text ? randomCipher(Math.ceil((new TextEncoder().encode(text).length + 28) * 4 / 3)) : '';
    }
    async function encryptSecurityDemo(text) {
        if (!text)
            return '';
        if (!(window.crypto && crypto.subtle))
            return securityRandomFallback(text);
        const data = new TextEncoder().encode(text);
        if (!securityKey)
            securityKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt']);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, securityKey, data));
        const box = new Uint8Array(iv.length + sealed.length);
        box.set(iv);
        box.set(sealed, iv.length);
        return securityBase64(box);
    }
    const SECURITY_LIMIT = 80;
    const SECURITY_KEY = 'startNotes.welcomeSecret';
    const SECURITY_PAUSE = 650;
    let securityIdle = null;
    async function updateSecurityCipher() {
        const root = document.getElementById('welcomeSecurity');
        if (!root)
            return;
        const input = root.querySelector('.cipher-input');
        const output = root.querySelector('.cipher-output');
        const arrow = root.querySelector('.cipher-arrow');
        const seq = ++securitySeq;
        let cipher = '';
        try {
            cipher = await encryptSecurityDemo(input.value);
        }
        catch (error) {
            cipher = securityRandomFallback(input.value);
        }
        if (seq !== securitySeq)
            return;
        output.textContent = cipher;
        output.classList.remove('stale');
        arrow.classList.remove('busy');
        [output, arrow].forEach(node => {
            node.classList.remove('tick', 'pulse');
            void node.offsetWidth;
        });
        if (cipher) {
            output.classList.add('tick');
            arrow.classList.add('pulse');
        }
    }
    function scheduleSecurityCipher() {
        const root = document.getElementById('welcomeSecurity');
        clearTimeout(securityIdle);
        securitySeq++;
        const output = root.querySelector('.cipher-output');
        root.querySelector('.cipher-arrow').classList.add('busy');
        if (output.textContent)
            output.classList.add('stale');
        securityIdle = setTimeout(updateSecurityCipher, SECURITY_PAUSE);
    }
    function updateSecurityLimit() {
        const root = document.getElementById('welcomeSecurity');
        const input = root.querySelector('.cipher-input');
        root.querySelector('.cipher-limit').hidden = input.value.length < SECURITY_LIMIT;
    }
    function setupWelcomeSecurity() {
        const root = document.getElementById('welcomeSecurity');
        if (!root)
            return;
        const input = root.querySelector('.cipher-input');
        input.maxLength = SECURITY_LIMIT;
        try {
            const saved = localStorage.getItem(SECURITY_KEY);
            if (saved)
                input.value = saved.slice(0, SECURITY_LIMIT);
        }
        catch (e) { }
        updateSecurityLimit();
        if (input.value)
            updateSecurityCipher();
        input.addEventListener('input', () => {
            updateSecurityLimit();
            scheduleSecurityCipher();
            try {
                if (input.value)
                    localStorage.setItem(SECURITY_KEY, input.value);
                else
                    localStorage.removeItem(SECURITY_KEY);
            }
            catch (e) { }
        });
    }
    function setupWelcomeReveal() {
        const screen = el.welcomeScreen;
        const items = [...screen.querySelectorAll('.welcome-feature, .welcome-demo-head, .welcome-demo-card, .welcome-security > .welcome-section-kicker, .welcome-security > .welcome-section-title, .welcome-security > .welcome-section-text, .cipher-pane, .cipher-arrow, .cipher-note')];
        items.forEach(node => node.classList.add('reveal'));
        if (!('IntersectionObserver' in window)) {
            items.forEach(node => node.classList.add('revealed'));
            return;
        }
        const started = performance.now();
        const observer = new IntersectionObserver(entries => {
            const shown = entries
                .filter(entry => entry.isIntersecting)
                .map(entry => entry.target)
                .sort((x, y) => {
                    const a = x.getBoundingClientRect();
                    const b = y.getBoundingClientRect();
                    return a.top - b.top || a.left - b.left;
                });
            const wait = Math.max(0, 1250 - (performance.now() - started));
            shown.forEach((node, i) => {
                node.style.setProperty('--rd', `${Math.round(wait + i * 90)}ms`);
                node.classList.add('revealed');
                observer.unobserve(node);
            });
        }, { root: screen, threshold: 0.15, rootMargin: '0px 0px -6% 0px' });
        items.forEach(node => observer.observe(node));
    }
    const DRAFT_KEY = 'startNotes.welcomeDraft';
    const DEMO_LIMIT = 25;
    const DRAFT_TAGS = new Set(['P', 'DIV', 'BR', 'B', 'STRONG', 'I', 'EM', 'S', 'STRIKE', 'U', 'UL', 'OL', 'LI', 'SPAN', 'PRE', 'CODE']);
    function sanitizeDraft(html) {
        const doc = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html');
        doc.body.querySelectorAll('.welcome-demo-code-copy').forEach(button => button.remove());
        const clean = node => {
            [...node.childNodes].forEach(child => {
                if (child.nodeType === Node.TEXT_NODE)
                    return;
                if (child.nodeType !== Node.ELEMENT_NODE || !DRAFT_TAGS.has(child.tagName)) {
                    if (child.nodeType === Node.ELEMENT_NODE) {
                        clean(child);
                        child.replaceWith(...child.childNodes);
                    }
                    else {
                        child.remove();
                    }
                    return;
                }
                const keepClass = (child.tagName === 'UL' && child.classList.contains('checklist')) ? 'checklist'
                    : (child.tagName === 'LI' && child.classList.contains('checklist-item')) ? 'checklist-item'
                        : (child.tagName === 'SPAN' && child.classList.contains('checklist-text')) ? 'checklist-text' : '';
                const checked = child.tagName === 'LI' && child.dataset.checked === 'true';
                [...child.attributes].forEach(attr => child.removeAttribute(attr.name));
                if (keepClass)
                    child.className = keepClass;
                if (keepClass === 'checklist-item')
                    child.dataset.checked = checked ? 'true' : 'false';
                clean(child);
            });
        };
        clean(doc.body);
        return doc.body.innerHTML;
    }
    function readWelcomeDraft() {
        try {
            const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
            if (draft && typeof draft === 'object')
                return { title: String(draft.title || ''), content: sanitizeDraft(draft.content) };
        }
        catch (e) { }
        return null;
    }
    function draftIsEmpty(draft) {
        return !draft || (!draft.title.trim() && !stripHtml(draft.content).trim() && !/<li/i.test(draft.content));
    }
    async function importWelcomeDraft() {
        const draft = readWelcomeDraft();
        if (draftIsEmpty(draft) || !currentUser)
            return;
        const note = {
            id: uid(),
            title: draft.title.trim(),
            content: draft.content,
            pinned: false,
            tags: [],
            createdAt: Date.now(),
            updatedAt: Date.now()
        };
        if (currentSpace())
            note.space = currentSpace();
        try {
            await saveNote(note);
        }
        catch (error) {
            handleFirebaseError(error);
            return;
        }
        notes.unshift(note);
        activeNoteId = note.id;
        try {
            localStorage.removeItem(DRAFT_KEY);
        }
        catch (e) { }
        resetWelcomeDemo();
        showToast(t('Черновик стал заметкой'), t('Заметка с главной страницы теперь в вашем списке.'));
    }
    let demoSaveTimer = null;
    function demoBodyLength(body) {
        return (body.textContent || '').length;
    }
    function clampDemoBody(body) {
        let extra = demoBodyLength(body) - DEMO_LIMIT;
        if (extra <= 0)
            return false;
        const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode())
            nodes.push(walker.currentNode);
        for (let i = nodes.length - 1; i >= 0 && extra > 0; i--) {
            const value = nodes[i].nodeValue;
            const cut = Math.min(extra, value.length);
            nodes[i].nodeValue = value.slice(0, value.length - cut);
            extra -= cut;
        }
        return true;
    }
    function syncDemoLimit(root) {
        const body = root.querySelector('.welcome-demo-body');
        const status = root.querySelector('.welcome-demo-status:not(.welcome-demo-limit)');
        const note = root.querySelector('.welcome-demo-limit');
        const reached = demoBodyLength(body) >= DEMO_LIMIT;
        root.classList.toggle('at-limit', reached);
        [[status, !reached], [note, reached]].forEach(([node, shown]) => {
            if (!node)
                return;
            node.hidden = !shown;
            node.style.display = shown ? '' : 'none';
        });
    }
    function resetWelcomeDemo() {
        const root = $('#welcomeDemo');
        if (!root)
            return;
        root.querySelector('.welcome-demo-name').value = '';
        root.querySelector('.welcome-demo-body').innerHTML = '';
        root.classList.remove('has-draft');
        syncDemoLimit(root);
    }
    function setupWelcomeDemo() {
        const root = $('#welcomeDemo');
        if (!root)
            return;
        const name = root.querySelector('.welcome-demo-name');
        const body = root.querySelector('.welcome-demo-body');
        const cipherInput = $('#welcomeSecurity .cipher-input');
        const addDemoCodeCopy = pre => {
            if (pre.querySelector('.welcome-demo-code-copy'))
                return;
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'welcome-demo-code-copy';
            button.contentEditable = 'false';
            button.innerHTML = '<span class="code-copy-icon"></span>';
            button.addEventListener('mousedown', event => event.preventDefault());
            button.addEventListener('click', async event => {
                event.preventDefault();
                event.stopPropagation();
                const code = pre.querySelector('code');
                const ok = await copyPlainText(code ? code.textContent : pre.textContent);
                button.classList.toggle('copied', ok);
                button.classList.toggle('failed', !ok);
                clearTimeout(button.copyResetTimer);
                button.copyResetTimer = setTimeout(() => button.classList.remove('copied', 'failed'), 1500);
            });
            pre.appendChild(button);
        };
        const syncDemoCodeCopy = () => body.querySelectorAll('pre').forEach(addDemoCodeCopy);
        const isWelcomeEditing = target =>
            target === name || target === body || target === cipherInput;
        const setDemoEditing = editing => {
            el.welcomeScreen.classList.toggle('demo-editing', editing);
        };
        el.welcomeScreen.addEventListener('focusin', event => {
            if (isWelcomeEditing(event.target))
                setDemoEditing(true);
        });
        el.welcomeScreen.addEventListener('focusout', event => {
            if (!isWelcomeEditing(event.target))
                return;
            requestAnimationFrame(() => {
                setDemoEditing(isWelcomeEditing(document.activeElement));
            });
        });
        const draft = readWelcomeDraft();
        if (!draftIsEmpty(draft)) {
            name.value = draft.title;
            body.innerHTML = draft.content;
            syncDemoCodeCopy();
            clampDemoBody(body);
            root.classList.add('has-draft');
        }
        syncDemoLimit(root);
        const save = () => {
            clearTimeout(demoSaveTimer);
            demoSaveTimer = setTimeout(() => {
                const next = { title: name.value, content: sanitizeDraft(body.innerHTML) };
                const empty = draftIsEmpty(next);
                try {
                    if (empty)
                        localStorage.removeItem(DRAFT_KEY);
                    else
                        localStorage.setItem(DRAFT_KEY, JSON.stringify(next));
                }
                catch (e) { }
                root.classList.toggle('has-draft', !empty);
            }, 300);
        };
        const updateButtons = () => {
            const sel = window.getSelection();
            const inside = sel.rangeCount && body.contains(sel.anchorNode);
            root.querySelectorAll('[data-demo]').forEach(btn => {
                const cmd = btn.dataset.demo;
                let active = false;
                if (inside) {
                    if (cmd === 'checklist')
                        active = !!(sel.anchorNode.parentElement || sel.anchorNode).closest('.checklist-item');
                    else if (cmd === 'insertUnorderedList')
                        active = !!(sel.anchorNode.parentElement || sel.anchorNode).closest('ul:not(.checklist)');
                    else if (cmd === 'code')
                        active = !!(sel.anchorNode.parentElement || sel.anchorNode).closest('pre');
                    else {
                        try {
                            active = document.queryCommandState(cmd);
                        }
                        catch (e) { }
                    }
                }
                btn.classList.toggle('active', active);
            });
        };
        const toggleDemoChecklist = () => {
            const sel = window.getSelection();
            if (!sel.rangeCount || !body.contains(sel.anchorNode))
                return;
            const start = sel.anchorNode.nodeType === Node.TEXT_NODE ? sel.anchorNode.parentElement : sel.anchorNode;
            const item = start.closest('.checklist-item');
            if (item) {
                const p = document.createElement('p');
                const text = item.querySelector('.checklist-text');
                p.innerHTML = (text ? text.innerHTML : item.innerHTML) || '<br>';
                const list = item.parentElement;
                list.replaceWith(...[...list.children].map(li => li === item ? p : (() => {
                    const ul = document.createElement('ul');
                    ul.className = 'checklist';
                    ul.appendChild(li);
                    return ul;
                })()));
                placeCursorAtEnd(p);
                return;
            }
            let block = start === body ? null : start.closest('p, div, li');
            if (!block || !body.contains(block) || block === body) {
                block = document.createElement('p');
                const loose = sel.anchorNode.nodeType === Node.TEXT_NODE && sel.anchorNode.parentElement === body ? sel.anchorNode : null;
                if (loose) {
                    loose.before(block);
                    block.appendChild(loose);
                }
                else {
                    block.innerHTML = '<br>';
                    body.appendChild(block);
                }
            }
            const list = document.createElement('ul');
            list.className = 'checklist';
            const li = buildChecklistItem(block.innerHTML || '<br>', false);
            list.appendChild(li);
            block.replaceWith(list);
            placeCursorAtEnd(li.querySelector('.checklist-text'));
        };
        const toggleDemoCode = () => {
            const sel = window.getSelection();
            if (!sel || !sel.rangeCount || !body.contains(sel.anchorNode))
                return;
            const anchor = sel.anchorNode.nodeType === Node.TEXT_NODE ? sel.anchorNode.parentElement : sel.anchorNode;
            const existing = anchor.closest('pre');
            if (existing && body.contains(existing)) {
                const paragraph = document.createElement('p');
                paragraph.textContent = existing.textContent || '';
                if (!paragraph.textContent)
                    paragraph.innerHTML = '<br>';
                existing.replaceWith(paragraph);
                placeCursorAtEnd(paragraph);
                return;
            }
            let block = anchor === body ? null : anchor.closest('p, div');
            if (!block || !body.contains(block) || block === body) {
                block = document.createElement('p');
                const loose = sel.anchorNode.nodeType === Node.TEXT_NODE && sel.anchorNode.parentElement === body ? sel.anchorNode : null;
                if (loose) {
                    loose.before(block);
                    block.appendChild(loose);
                }
                else {
                    block.innerHTML = '<br>';
                    body.appendChild(block);
                }
            }
            const pre = document.createElement('pre');
            const code = document.createElement('code');
            code.innerHTML = block.innerHTML || '<br>';
            pre.appendChild(code);
            block.replaceWith(pre);
            const next = document.createElement('p');
            next.innerHTML = '<br>';
            pre.after(next);
            placeCursorAtEnd(code);
        };
        root.querySelectorAll('[data-demo]').forEach(btn => {
            btn.addEventListener('mousedown', e => e.preventDefault());
            btn.addEventListener('click', () => {
                const sel = window.getSelection();
                if (!sel || !sel.rangeCount || !body.contains(sel.anchorNode))
                    placeCursorAtEnd(body.lastElementChild || body);
                body.focus();
                const cmd = btn.dataset.demo;
                if (cmd === 'checklist')
                    toggleDemoChecklist();
                else if (cmd === 'code')
                    toggleDemoCode();
                else
                    document.execCommand(cmd, false, null);
                syncDemoCodeCopy();
                updateButtons();
                save();
            });
        });
        body.addEventListener('focus', () => {
            try {
                document.execCommand('defaultParagraphSeparator', false, 'p');
            }
            catch (e) { }
        });
        body.addEventListener('paste', e => {
            e.preventDefault();
            const text = (e.clipboardData || window.clipboardData).getData('text/plain');
            if (text)
                document.execCommand('insertText', false, text);
        });
        body.addEventListener('click', e => {
            const item = e.target.closest('.checklist-item');
            if (!item || e.clientX - item.getBoundingClientRect().left > 26)
                return;
            e.preventDefault();
            item.dataset.checked = item.dataset.checked === 'true' ? 'false' : 'true';
            save();
        });
        body.addEventListener('keydown', e => {
            if (e.key !== 'Enter' || e.shiftKey || e.isComposing)
                return;
            const sel = window.getSelection();
            if (!sel.rangeCount)
                return;
            const start = sel.anchorNode.nodeType === Node.TEXT_NODE ? sel.anchorNode.parentElement : sel.anchorNode;
            const item = start && start.closest('.checklist-item');
            if (!item || !body.contains(item))
                return;
            e.preventDefault();
            const text = item.querySelector('.checklist-text') || item;
            const list = item.parentElement;
            if (!text.textContent.trim()) {
                const p = document.createElement('p');
                p.innerHTML = '<br>';
                const rest = [...list.children].slice([...list.children].indexOf(item) + 1);
                list.after(p);
                if (rest.length) {
                    const tail = document.createElement('ul');
                    tail.className = 'checklist';
                    rest.forEach(li => tail.appendChild(li));
                    p.after(tail);
                }
                item.remove();
                if (!list.children.length)
                    list.remove();
                placeCursorAtEnd(p);
            }
            else {
                const range = sel.getRangeAt(0);
                range.deleteContents();
                range.setEnd(text, text.childNodes.length);
                const moved = range.extractContents();
                const next = buildChecklistItem('', false);
                const nextText = next.querySelector('.checklist-text');
                if (moved.textContent) {
                    nextText.innerHTML = '';
                    nextText.appendChild(moved);
                }
                if (!text.textContent)
                    text.innerHTML = '<br>';
                item.after(next);
                const caret = document.createRange();
                caret.setStart(nextText, 0);
                caret.collapse(true);
                sel.removeAllRanges();
                sel.addRange(caret);
            }
            save();
        });
        body.addEventListener('beforeinput', e => {
            if (!e.inputType || !e.inputType.startsWith('insert'))
                return;
            const sel = window.getSelection();
            const selected = sel.rangeCount && body.contains(sel.anchorNode) ? sel.toString().length : 0;
            const room = DEMO_LIMIT - demoBodyLength(body) + selected;
            const data = typeof e.data === 'string' ? e.data : '';
            if (e.inputType === 'insertText' && data) {
                if (data.length <= room)
                    return;
                e.preventDefault();
                if (room > 0)
                    document.execCommand('insertText', false, data.slice(0, room));
            }
            else if (room <= 0 && e.cancelable) {
                e.preventDefault();
            }
        });
        body.addEventListener('input', () => {
            if (clampDemoBody(body))
                placeCursorAtEnd(body.lastElementChild || body);
            syncDemoLimit(root);
            save();
        });
        name.addEventListener('input', save);
        name.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                body.focus();
                placeCursorAtEnd(body.lastElementChild || body);
            }
        });
        document.addEventListener('selectionchange', updateButtons);
        root.querySelector('.welcome-demo-clear').addEventListener('click', () => {
            resetWelcomeDemo();
            try {
                localStorage.removeItem(DRAFT_KEY);
            }
            catch (e) { }
            name.focus();
        });
    }
    function setupWelcomeHeader() {
        const screen = el.welcomeScreen;
        const auth = $('.welcome-auth-side');
        const login = $('#welcomeHeaderLogin');
        screen.addEventListener('scroll', () => {
            screen.classList.toggle('scrolled', screen.scrollTop > 8);
        }, { passive: true });
        if (auth && 'IntersectionObserver' in window) {
            new IntersectionObserver(([entry]) => {
                screen.classList.toggle('auth-passed', !entry.isIntersecting && entry.boundingClientRect.top < 0);
            }, { root: screen }).observe(auth);
        }
        if (login && auth) {
            login.addEventListener('click', () => auth.scrollIntoView({ behavior: 'smooth', block: 'start' }));
        }
    }
    function startWelcomeIntro() {
        el.welcomeScreen.scrollTop = 0;
        el.welcomeScreen.classList.remove('scrolled', 'auth-passed');
        runPreviewAnimation(1500);
    }
    function runPreviewAnimation(typeStart) {
        stopWelcomeIntro();
        const root = $('#welcomePreview');
        if (!root)
            return;
        const titleEl = root.querySelector('[data-type]');
        const secretEl = root.querySelector('[data-secret]');
        const secretBox = root.querySelector('.preview-secret');
        const title = titleEl.dataset.type;
        const plain = lang === 'en' ? secretEl.dataset.secretEn : secretEl.dataset.secret;
        const cipher = randomCipher(plain.length);
        root.classList.add('preview-reset');
        root.classList.remove('is-checked', 'is-typing');
        secretBox.classList.remove('encrypted');
        titleEl.textContent = '';
        secretEl.textContent = plain;
        void root.offsetWidth;
        root.classList.remove('preview-reset');
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            titleEl.textContent = title;
            root.classList.add('is-checked');
            secretEl.textContent = cipher;
            secretBox.classList.add('encrypted');
            return;
        }
        const typeStep = 90;
        welcomeLater(() => root.classList.add('is-typing'), typeStart - 300);
        [...title].forEach((_, i) => {
            welcomeLater(() => {
                titleEl.textContent = title.slice(0, i + 1);
            }, typeStart + i * typeStep);
        });
        const typed = typeStart + title.length * typeStep;
        welcomeLater(() => root.classList.remove('is-typing'), typed + 500);
        welcomeLater(() => root.classList.add('is-checked'), typed + 300);
        const scrambleStart = typed + 2100;
        const frames = 22;
        for (let f = 1; f <= frames; f++) {
            welcomeLater(() => {
                const done = Math.floor(plain.length * f / frames);
                secretEl.textContent =
                    cipher.slice(0, done) +
                    randomCipher(plain.length - done);
                if (f === frames)
                    secretBox.classList.add('encrypted');
            }, scrambleStart + f * 40);
        }
        const cycleEnd = scrambleStart + frames * 40;
        welcomeLater(() => {
            root.classList.add('preview-reset');
            root.classList.remove('is-checked', 'is-typing');
            secretBox.classList.remove('encrypted');
            titleEl.textContent = '';
            secretEl.textContent = plain;
            void root.offsetWidth;
            root.classList.remove('preview-reset');
            runPreviewAnimation(900);
        }, cycleEnd + 1800);
    }
    const GOOGLE_SANS_KEY = 'startNotes.googleSans';
    const GOOGLE_FONTS = [
        ['https://fonts.googleapis.com/css2?family=Google+Sans+Flex:wght@100..1000&display=swap', 'https://fonts.googleapis.com/css2?family=Google+Sans+Flex&display=swap'],
        ['https://fonts.googleapis.com/css2?family=Google+Sans:ital,wght@0,400;0,500;0,700;1,400;1,700&display=swap', 'https://fonts.googleapis.com/css2?family=Google+Sans&display=swap']
    ];
    let googleSans = loadGoogleSansSettings();
    let googleSansLoaded = false;
    function loadGoogleSansSettings() {
        try {
            const raw = JSON.parse(localStorage.getItem(GOOGLE_SANS_KEY));
            if (raw && typeof raw === 'object')
                return { allowed: raw.allowed !== false };
        }
        catch (e) { }
        return { allowed: true };
    }
    function saveGoogleSansSettings() {
        try {
            localStorage.setItem(GOOGLE_SANS_KEY, JSON.stringify(googleSans));
        }
        catch (e) { }
    }
    function loadGoogleSansFont() {
        if (googleSansLoaded)
            return;
        googleSansLoaded = true;
        GOOGLE_FONTS.forEach(([href, fallback]) => {
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = href;
            link.addEventListener('error', () => {
                if (link.href !== fallback)
                    link.href = fallback;
            });
            document.head.appendChild(link);
        });
    }
    function shownNote() {
        return getNote(activeNoteId) || getTrashedNote(activeNoteId);
    }
    function applyGoogleSans() {
        const note = shownNote();
        const on = !!(googleSans.allowed && note && note.font === 'google-sans');
        if (on)
            loadGoogleSansFont();
        el.body.classList.toggle('google-sans', on);
        el.body.classList.toggle('google-sans-hidden', !googleSans.allowed);
        if (el.googleSansBtn)
            el.googleSansBtn.classList.toggle('active', on);
        if (el.googleSansToggle) {
            el.googleSansToggle.classList.toggle('active', googleSans.allowed);
            el.googleSansToggle.setAttribute('aria-pressed', String(googleSans.allowed));
        }
    }
    function setupGoogleSans() {
        applyGoogleSans();
        if (el.googleSansBtn) {
            el.googleSansBtn.addEventListener('mousedown', e => e.preventDefault());
            el.googleSansBtn.addEventListener('click', async () => {
                const note = getNote(activeNoteId);
                if (!note || (note.secret && (note.locked || !vaultKey)))
                    return;
                if (note.font === 'google-sans')
                    delete note.font;
                else
                    note.font = 'google-sans';
                applyGoogleSans();
                await persistActiveNote(true);
            });
        }
        if (el.spaceToggle) {
            el.spaceToggle.addEventListener('click', toggleSeparateBySignIn);
        }
        if (el.googleSansToggle) {
            el.googleSansToggle.addEventListener('click', () => {
                googleSans.allowed = !googleSans.allowed;
                saveGoogleSansSettings();
                applyGoogleSans();
            });
        }
    }
    function updateTrashDaysControls(selected = trashDays) {
        (el.trashDaysOptions || []).forEach(btn => {
            const days = Number(btn.dataset.trashDays);
            btn.classList.toggle('active', days === selected);
            btn.textContent = `${days} ${pluralDays(days)}`;
        });
        const selector = document.querySelector('.trash-days-selector');
        syncSelectorThumb(selector, selector?.querySelector('.theme-option.active'));
    }
    function trashTouchStored(note) {
        if (note.secret && (note.locked || !vaultKey)) {
            if (!note.enc)
                return null;
            return {
                id: note.id,
                secret: true,
                pinned: false,
                createdAt: note.createdAt,
                updatedAt: note.updatedAt,
                ...(note.font ? { font: note.font } : {}),
                ...(note.space ? { space: note.space } : {}),
                enc: note.enc,
                deletedAt: note.deletedAt
            };
        }
        return toStoredNote(note);
    }
    async function restartTrashCountdown(list) {
        const now = Date.now();
        let failed = 0;
        for (const note of list) {
            const previous = note.deletedAt;
            note.deletedAt = now;
            try {
                const stored = await trashTouchStored(note);
                if (!stored)
                    throw new Error('no-stored-copy');
                await setDoc(doc(db, "users", currentUser.uid, "trash", note.id), stored);
            }
            catch (error) {
                note.deletedAt = previous;
                failed++;
                console.error(error);
            }
        }
        return failed;
    }
    async function applyTrashDays(days) {
        const previous = trashDays;
        trashDays = days;
        updateTrashDaysControls();
        try {
            await setDoc(doc(db, "users", currentUser.uid, "vault", "settings"), { separateBySignIn, trashDays });
        }
        catch (error) {
            trashDays = previous;
            updateTrashDaysControls();
            handleFirebaseError(error);
            return false;
        }
        try {
            await loadTrash();
        }
        catch (error) {
            handleFirebaseError(error);
        }
        renderTrash();
        const trashed = getTrashedNote(activeNoteId);
        if (trashed && document.getElementById('trashBanner'))
            renderTrashBanner(trashed);
        else if (document.getElementById('trashBanner') && !trashed) {
            activeNoteId = pickNextNoteId();
            renderEditor();
            renderNotesList();
        }
        return true;
    }
    let trashDaysConfirmCloseTimer = null;
    function hideTrashDaysConfirm() {
        const box = $('#trashDaysConfirm');
        if (!box || box.hidden) {
            updateTrashDaysControls();
            return;
        }
        if (trashDaysConfirmCloseTimer !== null)
            window.clearTimeout(trashDaysConfirmCloseTimer);
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            box.hidden = true;
            box.classList.remove('is-closing');
            box.style.height = '';
            box.innerHTML = '';
            trashDaysConfirmCloseTimer = null;
            updateTrashDaysControls();
            return;
        }
        box.style.height = `${box.offsetHeight}px`;
        box.offsetHeight;
        box.classList.add('is-closing');
        box.style.height = '0px';
        trashDaysConfirmCloseTimer = window.setTimeout(() => {
            if (box.classList.contains('is-closing')) {
                box.hidden = true;
                box.classList.remove('is-closing');
                box.style.height = '';
                box.innerHTML = '';
                updateTrashDaysControls();
            }
            trashDaysConfirmCloseTimer = null;
        }, 300);
    }
    function showTrashDaysConfirm(days, doomed) {
        const box = $('#trashDaysConfirm');
        if (!box)
            return;
        if (trashDaysConfirmCloseTimer !== null) {
            window.clearTimeout(trashDaysConfirmCloseTimer);
            trashDaysConfirmCloseTimer = null;
        }
        const wasHidden = box.hidden;
        const wasClosing = box.classList.contains('is-closing');
        const currentHeight = wasHidden ? 0 : box.offsetHeight;
        updateTrashDaysControls(days);
        const unit = pluralDays(days);
        box.innerHTML = `
            <p class="trash-days-confirm-text">${escapeHtml(t('В корзине есть заметки старше {days} {unit}: {count}. Что с ними сделать?', { days, unit, count: doomed.length }))}</p>
            <div class="trash-days-confirm-actions">
                <button type="button" class="trash-days-keep">${escapeHtml(t('Дать им ещё {days} {unit}', { days, unit }))}</button>
                <button type="button" class="trash-days-purge">${escapeHtml(t('Удалить сразу'))}</button>
            </div>
            <button type="button" class="trash-days-cancel">${escapeHtml(t('Оставить как было'))}</button>
            <p class="trash-days-confirm-error" hidden></p>
        `;
        box.hidden = false;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            box.classList.remove('is-closing');
            box.style.height = '';
        }
        else {
            if (wasHidden) {
                box.style.height = '0px';
                box.classList.add('is-closing');
                box.offsetHeight;
                const expandedHeight = box.scrollHeight + 26;
                box.style.height = `${expandedHeight}px`;
                box.classList.remove('is-closing');
            }
            else {
                box.style.height = `${currentHeight}px`;
                box.offsetHeight;
                const expandedHeight = box.scrollHeight + (wasClosing ? 26 : 2);
                box.classList.remove('is-closing');
                box.style.height = `${expandedHeight}px`;
            }
            trashDaysConfirmCloseTimer = window.setTimeout(() => {
                if (!box.classList.contains('is-closing'))
                    box.style.height = '';
                trashDaysConfirmCloseTimer = null;
            }, 300);
        }
        const buttons = box.querySelectorAll('button');
        const busy = on => buttons.forEach(btn => { btn.disabled = on; });
        const fail = text => {
            const error = box.querySelector('.trash-days-confirm-error');
            error.textContent = text;
            error.hidden = false;
            busy(false);
        };
        box.querySelector('.trash-days-cancel').addEventListener('click', hideTrashDaysConfirm);
        box.querySelector('.trash-days-keep').addEventListener('click', async () => {
            busy(true);
            const failed = await restartTrashCountdown(doomed);
            if (failed) {
                fail(t('Не у всех заметок получилось обновить срок. Настройка не изменилась.'));
                return;
            }
            if (!await applyTrashDays(days)) {
                fail(t('Настройка не сохранилась. Вернулось прежнее значение.'));
                return;
            }
            hideTrashDaysConfirm();
        });
        box.querySelector('.trash-days-purge').addEventListener('click', async () => {
            busy(true);
            if (!await applyTrashDays(days)) {
                fail(t('Настройка не сохранилась. Вернулось прежнее значение.'));
                return;
            }
            hideTrashDaysConfirm();
        });
    }
    async function setTrashDays(days) {
        if (!currentUser || !TRASH_DAY_OPTIONS.includes(days))
            return;
        if (days === trashDays) {
            hideTrashDaysConfirm();
            return;
        }
        await ensureSpaceSettings();
        const ttl = days * DAY_MS;
        const doomed = [...trashedNotes, ...otherTrash].filter(note => Date.now() - note.deletedAt > ttl);
        if (!doomed.length) {
            hideTrashDaysConfirm();
            if (!await applyTrashDays(days))
                showErrorToast(t('Настройка не сохранена'), t('Вернулось прежнее значение.'));
            return;
        }
        showTrashDaysConfirm(days, doomed);
    }
    function updateLanguageControls() {
        if (!$('#trashDaysConfirm') || $('#trashDaysConfirm').hidden)
            updateTrashDaysControls();
        document.querySelectorAll('.lang-option').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.lang === lang);
        });
        const languageSelector = document.querySelector('.lang-selector');
        syncSelectorThumb(languageSelector, languageSelector?.querySelector('.theme-option.active'));
        const welcomeLabel = document.querySelector('#welcomeLang .welcome-lang-label-text');
        if (welcomeLabel)
            welcomeLabel.textContent = lang === 'ru' ? 'Switch to English' : 'Переключиться на русский';
    }
    const LANG_FADE_MS = 150;
    let languageSwitching = false;
    function switchLanguage(next) {
        if (next === lang || languageSwitching)
            return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setLanguage(next);
            return;
        }
        languageSwitching = true;
        el.body.classList.add('lang-fade', 'lang-out');
        setTimeout(() => {
            setLanguage(next);
            requestAnimationFrame(() => requestAnimationFrame(() => {
                el.body.classList.remove('lang-out');
                setTimeout(() => {
                    el.body.classList.remove('lang-fade');
                    languageSwitching = false;
                }, LANG_FADE_MS + 40);
            }));
        }, LANG_FADE_MS);
    }
    function relabelNotesList() {
        const lists = [el.pinnedNotes, el.notesList];
        if (isLoading || el.searchInput.value.trim() || lists.some(list => list.querySelector('.empty-state'))) {
            renderNotesList();
            return;
        }
        lists.forEach(list => {
            list.querySelectorAll('.note-card[data-id]').forEach(card => {
                const note = getNote(card.dataset.id);
                if (!note)
                    return;
                const date = card.querySelector('.note-card-date');
                if (date)
                    date.textContent = formatDate(note.updatedAt);
                const title = card.querySelector('.note-card-title');
                if (title && !note.title.trim())
                    title.textContent = t('Заметка');
            });
        });
        renderSecretSection();
    }
    function applyLanguage() {
        updateLanguageControls();
        closeAllDropdowns();
        closeAccountPanel();
        updateWelcomeThemeIcon();
        updateAutoLockSummary(false);
        renderAutoLockPresets();
        document.querySelectorAll('[data-app-build]').forEach(n => { n.textContent = appBuildDate(); });
        updateSpaceSetting();
        closeSortDropdown();
        closeFilterDropdown();
        updateSortButtonState();
        updateNoteStats();
        hideCodeCopy();
        const title = el.loginBtn.querySelector('strong');
        if (!currentUser)
            title.textContent = t('Войти');
        else if (!currentUser.displayName)
            title.textContent = t('Пользователь');
        if (el.noteSaveStatus && el.noteSaveStatus.dataset.status)
            setNoteSaveStatus(el.noteSaveStatus.dataset.status);
        if (currentUser) {
            relabelNotesList();
            renderTrash();
            renderSelectionBar();
            const trashed = getTrashedNote(activeNoteId);
            if (document.getElementById('trashBanner') && trashed)
                renderTrashBanner(trashed);
        }
        else if (el.welcomeScreen.classList.contains('visible')) {
            runPreviewAnimation(300);
        }
    }
    let noteStatsEnabled = true;
    let noteStatsTimer = null;
    let noteStatsSelecting = false;
    const WORD_RE = /[\p{L}\p{N}]+(?:['’\-‑][\p{L}\p{N}]+)*/gu;
    const PROVIDER_ICON_KEY = 'startNotes.providerIcon';
    const PROVIDER_ICONS = { google: 'google.svg', github: 'github.svg', discord: 'discord.svg' };
    let providerIconEnabled = true;
    function loadProviderIconSetting() {
        try {
            providerIconEnabled = localStorage.getItem(PROVIDER_ICON_KEY) !== 'false';
        }
        catch (e) {
            providerIconEnabled = true;
        }
        updateProviderIcon();
    }
    function updateProviderIcon() {
        if (el.providerIconToggle) {
            el.providerIconToggle.classList.toggle('active', providerIconEnabled);
            el.providerIconToggle.setAttribute('aria-pressed', String(providerIconEnabled));
        }
        const badge = el.loginBtn && el.loginBtn.querySelector('.login-provider');
        if (!badge)
            return;
        const provider = currentUser && currentUser.provider;
        const icon = PROVIDER_ICONS[provider];
        badge.hidden = !icon || !providerIconEnabled;
        if (icon) {
            badge.dataset.provider = provider;
            badge.style.setProperty('--provider-icon', `url('${icon}')`);
        }
    }
    function setProviderIconEnabled(enabled) {
        providerIconEnabled = enabled;
        try {
            localStorage.setItem(PROVIDER_ICON_KEY, String(enabled));
        }
        catch (e) { }
        updateProviderIcon();
    }
    function loadNoteStatsSetting() {
        try {
            noteStatsEnabled = localStorage.getItem(NOTE_STATS_KEY) !== 'false';
        }
        catch (e) {
            noteStatsEnabled = true;
        }
        updateNoteStatsToggle();
        updateNoteStats();
    }
    function updateNoteStatsToggle() {
        if (!el.noteStatsToggle)
            return;
        el.noteStatsToggle.classList.toggle('active', noteStatsEnabled);
        el.noteStatsToggle.setAttribute('aria-pressed', String(noteStatsEnabled));
    }
    function setNoteStatsEnabled(enabled) {
        noteStatsEnabled = enabled;
        try {
            localStorage.setItem(NOTE_STATS_KEY, String(enabled));
        }
        catch (e) { }
        updateNoteStatsToggle();
        updateNoteStats();
    }
    function editorPlainText(root, skipSelector = '') {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                if (node.nodeType === 1) {
                    if (node.classList.contains('note-formula') || (skipSelector && node.matches(skipSelector)))
                        return NodeFilter.FILTER_REJECT;
                    return node.tagName === 'BR' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
                }
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        const blockSelector = 'p,div,li,h1,h2,h3,h4,h5,h6,blockquote,pre,td,th,tr';
        let out = '';
        let prevBlock = null;
        while (walker.nextNode()) {
            const node = walker.currentNode;
            if (node.nodeType === 1) {
                out += ' ';
                continue;
            }
            const block = node.parentElement ? node.parentElement.closest(blockSelector) : null;
            if (prevBlock && block !== prevBlock)
                out += ' ';
            out += node.nodeValue;
            prevBlock = block;
        }
        return out;
    }
    function countWords(text) {
        const found = String(text || '').match(WORD_RE);
        return found ? found.length : 0;
    }
    function pluralWords(n) {
        if (lang !== 'ru')
            return n === 1 ? 'word' : 'words';
        if (n % 10 === 1 && n % 100 !== 11)
            return 'слово';
        if ([2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100))
            return 'слова';
        return 'слов';
    }
    const READING_ALOUD_CPM_RU = 986;
    const READING_ALOUD_CPM_MEAN = 863;
    const READING_SILENT_FACTOR = 238 / 183;
    const READING_CPM_CYRILLIC = READING_ALOUD_CPM_RU * READING_SILENT_FACTOR;
    const READING_CPM_OTHER = READING_ALOUD_CPM_MEAN * READING_SILENT_FACTOR;
    const READING_CODE_SLOWDOWN = 1.5;
    const READING_FORMULA_SECONDS = 4;
    const CYRILLIC_RE = /\p{Script=Cyrillic}/u;
    const READ_CHAR_RE = /[\p{L}\p{N}]/gu;
    function readingSecondsFor(text, slowdown = 1) {
        let cyrillic = 0;
        let other = 0;
        const words = String(text || '').match(WORD_RE);
        if (!words)
            return 0;
        for (const word of words) {
            const letters = (word.match(READ_CHAR_RE) || []).length;
            if (CYRILLIC_RE.test(word))
                cyrillic += letters;
            else
                other += letters;
        }
        const minutes = cyrillic / READING_CPM_CYRILLIC + other / READING_CPM_OTHER;
        return minutes * 60 * slowdown;
    }
    function editorReadingSeconds(root) {
        let seconds = 0;
        const codeText = Array.from(root.querySelectorAll('pre')).map(pre => pre.textContent || '').join(' ');
        const plain = editorPlainText(root, 'pre');
        seconds += readingSecondsFor(plain);
        seconds += readingSecondsFor(codeText, READING_CODE_SLOWDOWN);
        seconds += root.querySelectorAll('.note-formula').length * READING_FORMULA_SECONDS;
        return seconds;
    }
    function roundReadingSeconds(seconds) {
        if (seconds < 60)
            return Math.max(5, Math.ceil(seconds / 5) * 5);
        if (seconds < 600)
            return Math.round(seconds / 10) * 10;
        return Math.round(seconds / 60) * 60;
    }
    function formatReadingDuration(totalSeconds) {
        const rounded = roundReadingSeconds(totalSeconds);
        if (rounded < 60)
            return t('{s} сек', { s: rounded });
        const minutes = Math.floor(rounded / 60);
        const seconds = rounded % 60;
        if (minutes < 10 && seconds)
            return t('{m} мин {s} сек', { m: minutes, s: seconds });
        return formatDuration(minutes);
    }
    function readingTimeLabel(seconds) {
        return t('{d} чтения', { d: formatReadingDuration(seconds) });
    }
    function updateNoteStats() {
        if (!el.noteStats)
            return;
        if (!noteStatsEnabled || el.noteTitle.disabled || !getNote(activeNoteId)) {
            el.noteStats.hidden = true;
            noteStatsSelecting = false;
            return;
        }
        const total = countWords(editorPlainText(el.noteContent));
        const sel = window.getSelection();
        let selected = 0;
        if (sel && sel.rangeCount && !sel.isCollapsed &&
            el.noteContent.contains(sel.anchorNode) && el.noteContent.contains(sel.focusNode)) {
            selected = countWords(sel.toString());
        }
        noteStatsSelecting = selected > 0;
        if (selected) {
            el.noteStats.textContent = t('Выделено {n} из {total} {unit}', { n: selected, total, unit: pluralWords(total) });
        }
        else if (!total) {
            el.noteStats.textContent = `0 ${pluralWords(0)}`;
        }
        else {
            el.noteStats.textContent = `${total} ${pluralWords(total)} · ${readingTimeLabel(editorReadingSeconds(el.noteContent))}`;
        }
        el.noteStats.hidden = false;
    }
    function scheduleNoteStats(delay = 250) {
        if (!noteStatsEnabled)
            return;
        clearTimeout(noteStatsTimer);
        noteStatsTimer = setTimeout(updateNoteStats, delay);
    }
    function handleStatsSelectionChange() {
        if (!noteStatsEnabled)
            return;
        const sel = window.getSelection();
        const inside = !!(sel && sel.rangeCount && el.noteContent.contains(sel.anchorNode));
        if (inside || noteStatsSelecting)
            scheduleNoteStats(120);
    }
    const codeCopy = { btn: null, hoverPre: null, caretPre: null, hideTimer: null, resetTimer: null };
    function codeBlockText(pre) {
        const clone = pre.cloneNode(true);
        clone.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
        return (clone.textContent || '')
            .replace(/\u00a0/g, ' ')
            .replace(/\u200b/g, '')
            .replace(/\n$/, '');
    }
    async function copyPlainText(text) {
        try {
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(text);
                return true;
            }
        }
        catch (e) { }
        const sel = window.getSelection();
        const saved = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
        const wasFocused = document.activeElement === el.noteContent;
        let ok = false;
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
        document.body.appendChild(area);
        try {
            area.select();
            ok = document.execCommand('copy');
        }
        catch (e) {
            ok = false;
        }
        area.remove();
        if (saved && sel) {
            if (wasFocused)
                el.noteContent.focus({ preventScroll: true });
            sel.removeAllRanges();
            sel.addRange(saved);
        }
        return ok;
    }
    function ensureCodeCopyButton() {
        if (codeCopy.btn)
            return codeCopy.btn;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'code-copy-btn';
        btn.innerHTML = '<span class="code-copy-icon"></span>';
        btn.addEventListener('mousedown', e => e.preventDefault());
        btn.addEventListener('mouseenter', () => clearTimeout(codeCopy.hideTimer));
        btn.addEventListener('mouseleave', () => {
            codeCopy.hoverPre = null;
            scheduleHideCodeCopy(200);
        });
        btn.addEventListener('click', async () => {
            const pre = codeCopy.hoverPre || codeCopy.caretPre || codeCopy.pre;
            if (!pre || !pre.isConnected)
                return;
            const ok = await copyPlainText(codeBlockText(pre));
            clearTimeout(codeCopy.resetTimer);
            btn.classList.toggle('copied', ok);
            btn.classList.toggle('failed', !ok);
            codeCopy.resetTimer = setTimeout(() => {
                btn.classList.remove('copied', 'failed');
                placeCodeCopy();
            }, 1500);
            placeCodeCopy();
        });
        document.body.appendChild(btn);
        codeCopy.btn = btn;
        return btn;
    }
    function showCodeCopy(pre) {
        clearTimeout(codeCopy.hideTimer);
        codeCopy.pre = pre;
        const btn = ensureCodeCopyButton();
        placeCodeCopy();
    }
    function placeCodeCopy() {
        const btn = codeCopy.btn;
        const pre = codeCopy.pre;
        if (!btn)
            return;
        if (!pre || !pre.isConnected || !el.noteContent.contains(pre)) {
            btn.classList.remove('visible');
            return;
        }
        const box = pre.getBoundingClientRect();
        const view = el.noteContent.getBoundingClientRect();
        const top = Math.max(box.top, view.top) + 6;
        if (box.bottom < view.top + 12 || box.top > view.bottom - 12 || top > box.bottom - 30) {
            btn.classList.remove('visible');
            return;
        }
        btn.style.top = `${Math.round(top)}px`;
        btn.style.left = `${Math.round(Math.min(box.right, view.right) - btn.offsetWidth - 8)}px`;
        btn.classList.add('visible');
    }
    function hideCodeCopy() {
        clearTimeout(codeCopy.hideTimer);
        codeCopy.pre = null;
        codeCopy.hoverPre = null;
        codeCopy.caretPre = null;
        if (codeCopy.btn)
            codeCopy.btn.classList.remove('visible');
    }
    function scheduleHideCodeCopy(delay) {
        clearTimeout(codeCopy.hideTimer);
        codeCopy.hideTimer = setTimeout(() => {
            const target = codeCopy.hoverPre || codeCopy.caretPre;
            if (target) {
                codeCopy.pre = target;
                placeCodeCopy();
                return;
            }
            codeCopy.pre = null;
            if (codeCopy.btn)
                codeCopy.btn.classList.remove('visible');
        }, delay);
    }
    function setupCodeCopy() {
        el.noteContent.addEventListener('mouseover', e => {
            const pre = e.target.closest ? e.target.closest('pre') : null;
            if (pre && el.noteContent.contains(pre)) {
                codeCopy.hoverPre = pre;
                showCodeCopy(pre);
            }
        });
        el.noteContent.addEventListener('mouseleave', () => {
            codeCopy.hoverPre = null;
            scheduleHideCodeCopy(250);
        });
        document.addEventListener('selectionchange', () => {
            const sel = window.getSelection();
            const inside = !!(sel && sel.rangeCount && el.noteContent.contains(sel.anchorNode));
            const pre = inside ? getAncestorTag(sel.anchorNode, 'PRE') : null;
            codeCopy.caretPre = pre;
            if (pre)
                showCodeCopy(pre);
            else if (codeCopy.pre && !codeCopy.hoverPre)
                scheduleHideCodeCopy(200);
        });
        el.noteContent.addEventListener('scroll', placeCodeCopy, { passive: true });
        el.noteContent.addEventListener('input', placeCodeCopy);
        window.addEventListener('resize', placeCodeCopy);
    }
    function init() {
        loadTheme();
        applyUIStyle(activeUIStyle, false);
        applyEditorStyle(readEditorStyle(), false);
        loadFontSize();
        loadSaveStatusVisibility();
        loadNoteStatsSetting();
        loadProviderIconSetting();
        window.matchMedia("(prefers-color-scheme: dark)")
            .addEventListener("change", () => {
            if (themeSetting() === "system") {
                applyTheme("system", true);
            }
        });
        window.addEventListener("offline", showSyncNotification);
        window.addEventListener("online", hideSyncNotification);
        activeNoteId = pickNextNoteId();
        renderNotesList();
        renderTrash();
        renderEditor();
        renderSelectionBar();
        el.newNoteBtn.addEventListener('click', () => createNote());
        if (el.secretNoteBtn)
            el.secretNoteBtn.addEventListener('click', toggleActiveNoteSecret);
        el.searchInput.addEventListener('input', () => renderNotesList());
        el.searchFilterBtn.classList.toggle('active', searchFilter !== 'all');
        el.searchFilterBtn.addEventListener('click', showFilterDropdown);
        updateSortButtonState();
        el.searchSortBtn.addEventListener('click', showSortDropdown);
        el.trashHeader.addEventListener('click', e => {
            if (e.target.closest('button'))
                return;
            el.trashHeader.classList.toggle('collapsed');
            el.trashList.classList.toggle('collapsed');
        });
        el.uiStyleOptions.forEach(btn => btn.addEventListener('click', () => applyUIStyle(btn.dataset.uiStyleChoice)));
        el.editorStyleOptions.forEach(btn => btn.addEventListener('click', () => applyEditorStyle(btn.dataset.editorStyleChoice)));
        el.themeOptions.forEach(btn => btn.addEventListener('click', () => applyTheme(btn.dataset.theme, true)));
        document.querySelectorAll('.lang-option').forEach(btn => {
            btn.addEventListener('click', () => switchLanguage(btn.dataset.lang));
        });
        (el.trashDaysOptions || []).forEach(btn => {
            btn.addEventListener('click', () => setTrashDays(Number(btn.dataset.trashDays)));
        });
        const welcomeLang = $('#welcomeLang');
        if (welcomeLang)
            welcomeLang.addEventListener('click', () => switchLanguage(lang === 'ru' ? 'en' : 'ru'));
        updateLanguageControls();
        document.addEventListener(LANGUAGE_EVENT, applyLanguage);
        el.fontSize.addEventListener('input', e => applyFontSize(e.target.value));
        el.noteTitle.addEventListener('input', debouncedAutosave);
        el.noteTitle.addEventListener('blur', saveOnBlur);
        el.noteContent.addEventListener('input', normalizeUnderlines);
        el.noteContent.addEventListener('input', debouncedAutosave);
        el.noteContent.addEventListener('input', scheduleFindRefresh);
        el.noteContent.addEventListener('input', () => scheduleNoteStats());
        document.addEventListener('selectionchange', handleStatsSelectionChange);
        setupCodeCopy();
        el.toolbar.addEventListener('mousedown', e => e.preventDefault());
        el.noteContent.addEventListener('click', handleNoteLinkClick);
        el.noteContent.addEventListener('click', e => {
            const formula = e.target.closest('.note-formula');
            if (formula) {
                e.preventDefault();
                showFormulaPopoverForElement(formula);
            }
        });
        el.noteContent.addEventListener('blur', saveOnBlur);
        el.noteContent.addEventListener('keyup', updateFormatButtonsState);
        el.noteContent.addEventListener('mouseup', updateFormatButtonsState);
        el.formatButtons.forEach(btn => btn.addEventListener('click', () => applyFormat(btn.dataset.action)));
        el.underlineBtns.forEach(btn => btn.addEventListener('click', () => toggleUnderlineStyle(btn.dataset.underlineStyle)));
        el.strikeBtn.addEventListener('click', toggleStrike);
        el.codeBtn.addEventListener('click', toggleCode);
        el.h1Btn.addEventListener('click', () => applyHeading('H1'));
        el.h2Btn.addEventListener('click', () => applyHeading('H2'));
        el.h3Btn.addEventListener('click', () => applyHeading('H3'));
        el.quoteBtn.addEventListener('click', toggleQuote);
        el.noteContent.addEventListener('keydown', handleEditorKeydown);
        el.listULBtn.addEventListener('click', () => toggleList('UL'));
        el.listOLBtn.addEventListener('click', () => toggleList('OL'));
        el.checklistBtn.addEventListener('click', toggleChecklist);
        el.tableBtn.addEventListener('click', showTablePopover);
        el.formulaBtn.addEventListener('click', showFormulaPopover);
        el.noteContent.addEventListener('input', handleMarkdownShortcuts);
        el.noteContent.addEventListener('paste', handlePaste);
        el.noteContent.addEventListener('click', e => {
            const item = e.target.closest('.checklist-item');
            if (!item)
                return;
            const rect = item.getBoundingClientRect();
            const clickX = e.clientX - rect.left;
            if (clickX > 26)
                return;
            e.preventDefault();
            item.dataset.checked = item.dataset.checked === 'true' ? 'false' : 'true';
            debouncedAutosave();
        });
        el.linkBtn.addEventListener('click', toggleLink);
        document.addEventListener('selectionchange', updateLinkButtonVisibility);
        el.pinNoteBtn.addEventListener('click', togglePin);
        el.deleteNoteBtn.addEventListener('click', () => {
            if (activeNoteId)
                showDeleteConfirmNotification(activeNoteId);
        });
        el.loginBtn.addEventListener('click', toggleAccountPanel);
        el.settingsBtn.addEventListener('click', () => {
            if (el.settingsPanel.classList.contains('open'))
                closeSettings();
            else
                openSettings();
        });
        if (el.closeSettingsBtn)
            el.closeSettingsBtn.addEventListener('click', closeSettings);
        syncAllSelectorThumbs();
        [setupSettingsPanelBounds, setupToolbarDock, setupAutoLockSettings, setupGoogleSans, setupFind].forEach(setup => {
            try {
                setup();
            }
            catch (error) {
                console.error(error);
            }
        });
        passkeyPrfSupport().then(supported => {
            try {
                if (localStorage.getItem(PASSKEY_PRF_KEY) === 'no')
                    supported = false;
            }
            catch (e) { }
            if (supported === passkeySupport)
                return;
            passkeySupport = supported;
            renderSecretSection();
        });
        setupCollapsibleSections();
        el.welcomeActionArea.innerHTML = providerButtonsHtml('provider-btn');
        bindProviderButtons(el.welcomeActionArea);
        setupWelcomeThemeMenu();
        setupWelcomeHeader();
        setupWelcomeDemo();
        setupWelcomeSecurity();
        setupWelcomeReveal();
        setupTechInfo();
        el.fullscreenBtn.addEventListener('click', toggleFullscreen);
        el.secretLockBtn.addEventListener('click', () => lockVault());
        document.addEventListener('pointerdown', bumpAutoLock, { passive: true, capture: true });
        document.addEventListener('keydown', bumpAutoLock, true);
        el.addTagBtn.addEventListener('click', addTag);
        el.saveStatusToggle.addEventListener('click', toggleSaveStatusVisibility);
        el.noteStatsToggle.addEventListener('click', () => setNoteStatsEnabled(!noteStatsEnabled));
        if (el.providerIconToggle)
            el.providerIconToggle.addEventListener('click', () => setProviderIconEnabled(!providerIconEnabled));
        el.noteSaveRetry.addEventListener('click', () => {
            persistActiveNote(true);
        });
        window.addEventListener('beforeunload', () => { persistActiveNote(); });
        window.addEventListener('online', async () => {
            if (!currentUser)
                return;
            const keepId = activeNoteId;
            try {
                await persistActiveNote();
                await loadNotes();
                await loadTrash();
                if (!vaultMetaLoaded) {
                    try {
                        await loadVaultMeta();
                    }
                    catch (metaError) {
                        console.error(metaError);
                    }
                }
                activeNoteId = getNote(keepId) ? keepId : pickNextNoteId();
            }
            catch (error) {
                handleFirebaseError(error);
            }
            finally {
                renderNotesList();
                renderTrash();
                renderEditor();
            }
        });
    }
    document.addEventListener('DOMContentLoaded', init);
    if ('serviceWorker' in navigator && window.isSecureContext) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('sw.js').catch(error => console.error(error));
        });
    }
    updateFullscreenIcon();
    window.addEventListener('resize', updateFullscreenIcon);
    const mobileLayout = window.matchMedia('(max-width: 760px)');
    mobileLayout.addEventListener('change', event => {
        if (!event.matches && activeVaultModal && activeVaultModal.screen)
            activeVaultModal.close(false);
    });
})();
