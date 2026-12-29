// ==UserScript==
// @name         Markdown Viewer
// @namespace    http://tampermonkey.net/
// @version      3.4.0
// @description  Automatically renders .md files in a clean, readable layout directly in your browser.
// @description:en Automatically renders .md files in a clean, readable layout directly in your browser.
// @description:de Rendert .md-Dateien automatisch in einem klaren, gut lesbaren Layout direkt im Browser.
// @author       https://github.com/anga83
// @updateURL    https://github.com/anga83/userscripts/raw/refs/heads/main/Markdown_Viewer.user.js
// @match        *://*/*.md
// @match        *://*/*.markdown
// @include      file://*/*.md
// @include      file://*/*.markdown
// @exclude      https://github.com/*
// @exclude      http://github.com/*
// @require      https://cdn.jsdelivr.net/npm/marked@18.4.1/lib/marked.umd.min.js
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// ==/UserScript==

(function () {
    'use strict';

    const FONT_STYLE_KEY = 'markdownViewer_fontStyle';
    const THEME_KEY = 'markdownViewer_theme';
    const DOMAIN_BLACKLIST_KEY = 'markdownViewer_excludedDomains';

    const STYLE_ELEMENT_ID_FONT = 'userscript-markdown-font-style';
    const STYLE_ELEMENT_ID_THEME = 'userscript-markdown-theme-style';
    const STYLE_ELEMENT_ID_BASE = 'userscript-markdown-base-style';
    const THEME_TOGGLE_INPUT_ID = 'userscript-markdown-theme-toggle';
    const THEME_TOGGLE_MODE_LABEL_ID = 'userscript-markdown-theme-toggle-mode';

    const FONT_SETTINGS = {
        serif: '"Iowan Old Style", "Palatino Linotype", "Book Antiqua", "Source Serif 4", Georgia, "Times New Roman", serif',
        'sans-serif': '"Aptos", "Segoe UI", "SF Pro Text", "Helvetica Neue", Ubuntu, Arial, sans-serif'
    };

    const PLAY_BUTTON_LABEL = '➡️ Play it right now in your browser';
    const PLAY_BUTTON_PATTERN = /play it right now in your browser/i;

    let systemThemeQuery = null;
    let systemThemeHandler = null;

    function removeExistingStyleElement(id) {
        const existingStyle = document.getElementById(id);
        if (existingStyle) {
            existingStyle.remove();
        }
    }

    function addStyleElement(id, css) {
        removeExistingStyleElement(id);
        const style = document.createElement('style');
        style.id = id;
        style.textContent = css;
        (document.head || document.documentElement).appendChild(style);
    }

    function escapeAttribute(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function stripHtml(value) {
        const helper = document.createElement('div');
        helper.innerHTML = value;
        return helper.textContent || '';
    }

    function getStoredFont() {
        const font = GM_getValue(FONT_STYLE_KEY, 'serif');
        return FONT_SETTINGS[font] ? font : 'serif';
    }

    function getStoredTheme() {
        const theme = GM_getValue(THEME_KEY, 'system');
        if (theme === 'light' || theme === 'dark' || theme === 'system') {
            return theme;
        }
        return 'system';
    }

    function getExcludedDomains() {
        const domains = GM_getValue(DOMAIN_BLACKLIST_KEY, []);
        return Array.isArray(domains) ? domains.filter(domain => typeof domain === 'string') : [];
    }

    function isCurrentMarkdownDomainExcluded() {
        const domain = location.hostname.toLowerCase();
        return Boolean(domain)
            && location.pathname.toLowerCase().endsWith('.md')
            && getExcludedDomains().includes(domain);
    }

    function resolveTheme() {
        const storedTheme = getStoredTheme();
        if (storedTheme === 'system') {
            return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        }
        return storedTheme;
    }

    function applyFontStyle() {
        const selectedFont = getStoredFont();
        const fontFamily = FONT_SETTINGS[selectedFont] || FONT_SETTINGS.serif;
        addStyleElement(
            STYLE_ELEMENT_ID_FONT,
            `.markdown-body { font-family: ${fontFamily}; }`
        );
    }

    function applyThemeStyle(themeOverride) {
        const resolvedTheme = themeOverride || resolveTheme();
        document.documentElement.setAttribute('data-md-theme', resolvedTheme);
        addStyleElement(STYLE_ELEMENT_ID_THEME, '');
        syncThemeToggleUI(resolvedTheme);
    }

    function syncThemeToggleUI(theme) {
        const toggleInput = document.getElementById(THEME_TOGGLE_INPUT_ID);
        if (toggleInput) {
            toggleInput.checked = theme === 'dark';
            toggleInput.setAttribute('aria-checked', toggleInput.checked ? 'true' : 'false');
        }

        const modeLabel = document.getElementById(THEME_TOGGLE_MODE_LABEL_ID);
        if (modeLabel) {
            modeLabel.textContent = theme === 'dark' ? 'Dark' : 'Light';
        }
    }

    function addMediaQueryListener(query, listener) {
        if (typeof query.addEventListener === 'function') {
            query.addEventListener('change', listener);
            return;
        }
        if (typeof query.addListener === 'function') {
            query.addListener(listener);
        }
    }

    function removeMediaQueryListener(query, listener) {
        if (typeof query.removeEventListener === 'function') {
            query.removeEventListener('change', listener);
            return;
        }
        if (typeof query.removeListener === 'function') {
            query.removeListener(listener);
        }
    }

    function syncSystemThemeListener() {
        if (!systemThemeQuery) {
            systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
        }

        if (!systemThemeHandler) {
            systemThemeHandler = () => {
                if (getStoredTheme() === 'system') {
                    applyThemeStyle();
                }
            };
        }

        removeMediaQueryListener(systemThemeQuery, systemThemeHandler);
        if (getStoredTheme() === 'system') {
            addMediaQueryListener(systemThemeQuery, systemThemeHandler);
        }
    }

    function registerMenuCommands() {
        const currentDomain = location.hostname.toLowerCase();
        const excludedDomains = getExcludedDomains();
        const isCurrentDomainExcluded = excludedDomains.includes(currentDomain);

        if (currentDomain) {
            if (isCurrentDomainExcluded) {
                GM_registerMenuCommand(`Remove Markdown Viewer exclusion for ${currentDomain}`, () => {
                    GM_setValue(
                        DOMAIN_BLACKLIST_KEY,
                        excludedDomains.filter(domain => domain !== currentDomain)
                    );
                    location.reload();
                });
            } else {
                GM_registerMenuCommand(`Exclude ${currentDomain} from Markdown Viewer`, () => {
                    GM_setValue(DOMAIN_BLACKLIST_KEY, [...new Set([...excludedDomains, currentDomain])]);
                    location.reload();
                });
            }
        }

        if (isCurrentMarkdownDomainExcluded()) {
            return;
        }

        const activeFont = getStoredFont();
        const activeTheme = getStoredTheme();

        GM_registerMenuCommand(`Font: Serif${activeFont === 'serif' ? ' ✓' : ''}`, () => {
            GM_setValue(FONT_STYLE_KEY, 'serif');
            applyFontStyle();
        });

        GM_registerMenuCommand(`Font: Sans-serif${activeFont === 'sans-serif' ? ' ✓' : ''}`, () => {
            GM_setValue(FONT_STYLE_KEY, 'sans-serif');
            applyFontStyle();
        });

        GM_registerMenuCommand(`Theme: System${activeTheme === 'system' ? ' ✓' : ''}`, () => {
            GM_setValue(THEME_KEY, 'system');
            applyThemeStyle();
            syncSystemThemeListener();
        });

        GM_registerMenuCommand(`Theme: Light${activeTheme === 'light' ? ' ✓' : ''}`, () => {
            GM_setValue(THEME_KEY, 'light');
            applyThemeStyle();
            syncSystemThemeListener();
        });

        GM_registerMenuCommand(`Theme: Dark${activeTheme === 'dark' ? ' ✓' : ''}`, () => {
            GM_setValue(THEME_KEY, 'dark');
            applyThemeStyle();
            syncSystemThemeListener();
        });
    }

    function applyBaseStyles() {
        addStyleElement(
            STYLE_ELEMENT_ID_BASE,
            `
            :root {
                color-scheme: light;
                --md-bg: #f7f7f5;
                --md-surface: #ffffff;
                --md-text: #242424;
                --md-muted: #666b70;
                --md-border: #dededb;
                --md-inline-code-bg: #f1f1ef;
                --md-inline-code-border: #e4e4e1;
                --md-code-bg: #f6f6f4;
                --md-code-border: #e1e1de;
                --md-link: #2457a6;
                --md-link-hover: #173c78;
                --md-quote-border: #b9bdc2;
                --md-quote-text: #555b61;
                --md-toggle-track: #dededb;
                --md-toggle-track-active: #555b61;
                --md-toggle-thumb: #fff;
            }

            :root[data-md-theme="dark"] {
                color-scheme: dark;
                --md-bg: #171819;
                --md-surface: #1d1f20;
                --md-text: #e5e5e2;
                --md-muted: #a4a6a7;
                --md-border: #3a3c3d;
                --md-inline-code-bg: #292b2c;
                --md-inline-code-border: #414344;
                --md-code-bg: #191b1c;
                --md-code-border: #3a3c3d;
                --md-link: #9abcf0;
                --md-link-hover: #c1d5f5;
                --md-quote-border: #55595b;
                --md-quote-text: #c0c2c2;
                --md-toggle-track: #393c3e;
                --md-toggle-track-active: #8caee3;
                --md-toggle-thumb: #f4f4f1;
            }

            html, body { margin: 0; min-height: 100%; }
            body {
                background: var(--md-bg);
                color: var(--md-text);
                -webkit-font-smoothing: antialiased;
                text-rendering: optimizeLegibility;
            }
            .markdown-shell {
                box-sizing: border-box;
                width: 100%;
                display: flex;
                justify-content: center;
                padding: clamp(20px, 5vh, 56px) 24px 64px;
            }
            .viewer-stage { width: min(65vw, 1120px); }
            .viewer-toolbar {
                display: flex;
                justify-content: flex-end;
                align-items: center;
                margin: 0 0 12px;
                min-height: 28px;
            }
            .markdown-body {
                box-sizing: border-box;
                width: 100%;
                color: var(--md-text);
                background: var(--md-surface);
                border: 1px solid var(--md-border);
                border-radius: 4px;
                padding: clamp(28px, 6vw, 64px);
                font-size: 17px;
                line-height: 1.72;
                overflow-wrap: break-word;
            }
            .markdown-body > *:first-child { margin-top: 0; }
            .markdown-body > *:last-child { margin-bottom: 0; }
            .theme-toggle {
                display: inline-flex;
                align-items: center;
                gap: 9px;
                cursor: pointer;
                user-select: none;
                color: var(--md-muted);
                font: 12px/1.2 system-ui, sans-serif;
            }
            .theme-toggle-input { position: absolute; opacity: 0; pointer-events: none; }
            .theme-toggle-track {
                position: relative; width: 36px; height: 20px; box-sizing: border-box;
                border: 1px solid var(--md-border); border-radius: 20px;
                background: var(--md-toggle-track); transition: background-color .15s ease;
            }
            .theme-toggle-thumb {
                position: absolute; top: 2px; left: 2px; width: 14px; height: 14px;
                border-radius: 50%; background: var(--md-toggle-thumb);
                transition: transform .15s ease;
            }
            .theme-toggle-input:checked + .theme-toggle-track { background: var(--md-toggle-track-active); }
            .theme-toggle-input:checked + .theme-toggle-track .theme-toggle-thumb { transform: translateX(16px); }
            .theme-toggle-input:focus-visible + .theme-toggle-track { outline: 2px solid var(--md-link); outline-offset: 3px; }
            .theme-toggle-icon { display: none; }
            .markdown-body p { margin: 1.1em 0; }
            .markdown-body h1, .markdown-body h2, .markdown-body h3,
            .markdown-body h4, .markdown-body h5, .markdown-body h6 {
                position: relative; line-height: 1.3; color: var(--md-text);
                scroll-margin-top: 20px; margin: 1.8em 0 .65em;
            }
            .markdown-body h1 { font-size: 2em; letter-spacing: -.025em; }
            .markdown-body h2 { font-size: 1.5em; letter-spacing: -.015em; }
            .markdown-body h3 { font-size: 1.22em; }
            .markdown-body h4 { font-size: 1.08em; }
            .markdown-body h5 { font-size: 1em; }
            .markdown-body h6 { font-size: .94em; color: var(--md-muted); }
            .markdown-body h1 + h2, .markdown-body h2 + h3, .markdown-body h3 + h4 { margin-top: 1.2em; }
            .heading-anchor { color: inherit; text-decoration: none !important; transition: color .12s ease; }
            .markdown-body .heading-anchor:hover, .markdown-body .heading-anchor:focus-visible { color: var(--md-muted); }
            .markdown-body a { color: var(--md-link); text-decoration: underline; text-decoration-thickness: .06em; text-underline-offset: .15em; }
            .markdown-body a:hover { color: var(--md-link-hover); }
            .markdown-body img { display: block; max-width: 100%; height: auto; margin: 1.5em auto; }
            .markdown-body hr { border: 0; border-top: 1px solid var(--md-border); margin: 2em 0; }
            .markdown-body blockquote { margin: 1.25em 0; padding: .05em 1em; border-left: 2px solid var(--md-quote-border); color: var(--md-quote-text); }
            .markdown-body ul, .markdown-body ol { padding-left: 1.55em; }
            .markdown-body li + li { margin-top: .25em; }
            .markdown-body code, .markdown-body kbd, .markdown-body samp, .markdown-body pre { font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; }
            .markdown-body code:not(pre code) { background: var(--md-inline-code-bg); border: 1px solid var(--md-inline-code-border); border-radius: 3px; padding: .12em .32em; font-size: .86em; }
            .markdown-body pre { overflow: auto; margin: 1.35em 0; padding: 16px; background: var(--md-code-bg); border: 1px solid var(--md-code-border); border-radius: 4px; line-height: 1.55; }
            .markdown-body pre code { display: block; padding: 0; border: 0; background: transparent; font-size: .86em; }
            .markdown-body kbd { border: 1px solid var(--md-inline-code-border); border-radius: 3px; padding: .1em .35em; font-size: .84em; }
            .table-wrapper { width: 100%; overflow: auto; margin: 1.2em 0; }
            .markdown-body table { border-collapse: collapse; min-width: max-content; width: 100%; font-size: .92em; }
            .markdown-body th, .markdown-body td { border-bottom: 1px solid var(--md-border); padding: 9px 12px; text-align: left; vertical-align: top; }
            .markdown-body th { border-top: 1px solid var(--md-border); font-weight: 600; }
            .yaml-preface { margin: 0 0 1.6em; padding: 0 0 1.2em; border-bottom: 1px solid var(--md-border); color: var(--md-muted); }
            .yaml-preface-title { margin: 0 0 .55em; color: var(--md-muted); font: 600 11px/1.4 system-ui, sans-serif; letter-spacing: .06em; text-transform: uppercase; }
            .yaml-preface-grid { display: grid; grid-template-columns: minmax(110px, 150px) 1fr; column-gap: 18px; }
            .yaml-preface-key, .yaml-preface-value { margin: 0; padding: .38em 0; border-top: 1px solid var(--md-border); }
            .yaml-preface-grid > :nth-child(1), .yaml-preface-grid > :nth-child(2) { border-top: 0; }
            .yaml-preface-key { color: var(--md-muted); font-weight: 500; }
            .yaml-preface-list { display: flex; flex-wrap: wrap; gap: .35em; margin: 0; padding: 0; list-style: none; }
            .yaml-preface-list li { margin: 0; padding: .08em .4em; border: 1px solid var(--md-border); border-radius: 3px; font-size: .88em; }
            .yaml-preface-value code { background: var(--md-inline-code-bg); border: 1px solid var(--md-inline-code-border); border-radius: 3px; padding: .1em .3em; font-size: .88em; }
            .custom-play-button { display: inline-flex; align-items: center; margin: .6em 0; padding: .45em .75em; border: 1px solid var(--md-border); border-radius: 4px; background: var(--md-inline-code-bg); color: var(--md-text) !important; font: 500 .9em system-ui, sans-serif; text-decoration: none !important; }
            .custom-play-button:hover, .custom-play-button:focus-visible { border-color: var(--md-muted); }
            @media (max-width: 640px) {
                .markdown-shell { padding: 12px 0 28px; }
                .viewer-stage { width: 100%; }
                .viewer-toolbar { margin: 0 16px 10px; }
                .markdown-body { border-left: 0; border-right: 0; border-radius: 0; padding: 26px 20px 36px; font-size: 16px; }
                .yaml-preface-grid { grid-template-columns: 1fr; }
                .yaml-preface-key { border-top: 0; padding-bottom: 0; }
                .yaml-preface-value { padding-top: .15em; }
            }
            `
        );
    }

    function extractMarkdownFromPage() {
        if (!document.body) {
            return '';
        }

        const body = document.body;
        const firstChild = body.firstElementChild;
        const isSinglePre = body.children.length === 1 && firstChild && firstChild.tagName === 'PRE';

        if (isSinglePre) {
            return firstChild.textContent || '';
        }

        if (document.contentType && document.contentType.includes('markdown')) {
            return body.textContent || '';
        }

        if (location.protocol === 'file:') {
            const pre = body.querySelector('pre');
            if (pre && pre.textContent) {
                return pre.textContent;
            }
        }

        return body.textContent || '';
    }

    function hasUnsafeProtocol(url) {
        if (!url) {
            return false;
        }

        try {
            const parsedUrl = new URL(url, location.href);
            return parsedUrl.protocol === 'javascript:' || parsedUrl.protocol === 'vbscript:';
        } catch (error) {
            return /^\s*(javascript|vbscript)\s*:/i.test(url);
        }
    }

    function sanitizeContainer(container) {
        const blockedElementsSelector = [
            'script',
            'iframe',
            'object',
            'embed',
            'form',
            'input',
            'textarea',
            'button',
            'select',
            'meta[http-equiv]',
            'base'
        ].join(',');

        container.querySelectorAll(blockedElementsSelector).forEach((element) => element.remove());

        container.querySelectorAll('*').forEach((element) => {
            Array.from(element.attributes).forEach((attribute) => {
                const attrName = attribute.name.toLowerCase();
                const attrValue = attribute.value || '';

                if (attrName.startsWith('on')) {
                    element.removeAttribute(attribute.name);
                    return;
                }

                if ((attrName === 'href' || attrName === 'src' || attrName === 'xlink:href') && hasUnsafeProtocol(attrValue)) {
                    element.removeAttribute(attribute.name);
                    return;
                }

                if (attrName === 'style' && /expression\s*\(|javascript\s*:/i.test(attrValue)) {
                    element.removeAttribute(attribute.name);
                }
            });
        });
    }

    function slugifyHeading(text, usedIds) {
        const baseId = text
            .normalize('NFKD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9\s-]/g, '')
            .replace(/\s+/g, '-')
            .replace(/-+/g, '-') || 'section';

        let finalId = baseId;
        let count = 2;
        while (usedIds.has(finalId)) {
            finalId = `${baseId}-${count}`;
            count += 1;
        }
        usedIds.add(finalId);
        return finalId;
    }

    function addHeadingAnchors(container) {
        const headings = container.querySelectorAll('h1, h2, h3, h4, h5, h6');
        const usedIds = new Set();

        headings.forEach((heading) => {
            if (heading.id) {
                usedIds.add(heading.id);
            }
        });

        headings.forEach((heading) => {
            if (!heading.id) {
                heading.id = slugifyHeading(heading.textContent || '', usedIds);
            }

            if (!heading.querySelector('.heading-anchor')) {
                const anchor = document.createElement('a');
                anchor.className = 'heading-anchor';
                anchor.href = `#${heading.id}`;
                anchor.textContent = heading.textContent;
                heading.replaceChildren(anchor);
            }
        });
    }

    function normalizeLinks(container) {
        container.querySelectorAll('a[href]').forEach((link) => {
            const rawHref = link.getAttribute('href') || '';
            if (!rawHref || rawHref.startsWith('#')) {
                return;
            }

            try {
                const resolvedUrl = new URL(rawHref, location.href);
                if (resolvedUrl.protocol === 'http:' || resolvedUrl.protocol === 'https:') {
                    link.target = '_blank';
                    link.rel = 'noopener noreferrer';
                }
            } catch (error) {
                // Relative oder nicht standardisierte URLs unverändert lassen.
            }
        });
    }

    function wrapTables(container) {
        container.querySelectorAll('table').forEach((table) => {
            if (table.parentElement && table.parentElement.classList.contains('table-wrapper')) {
                return;
            }
            const wrapper = document.createElement('div');
            wrapper.className = 'table-wrapper';
            table.parentNode.insertBefore(wrapper, table);
            wrapper.appendChild(table);
        });
    }

    function createMarkedRenderer() {
        const renderer = new marked.Renderer();
        const defaultLinkRenderer = renderer.link.bind(renderer);

        renderer.link = function (...args) {
            let href = '';
            let title = '';
            let text = '';

            if (args.length === 1 && args[0] && typeof args[0] === 'object') {
                const token = args[0];
                href = token.href || '';
                title = token.title || '';

                if (typeof token.text === 'string') {
                    text = token.text;
                } else if (Array.isArray(token.tokens) && this.parser && typeof this.parser.parseInline === 'function') {
                    text = this.parser.parseInline(token.tokens);
                }
            } else {
                href = args[0] || '';
                title = args[1] || '';
                text = args[2] || '';
            }

            if (PLAY_BUTTON_PATTERN.test(stripHtml(text).trim())) {
                const safeHref = escapeAttribute(href);
                const safeTitle = title ? ` title="${escapeAttribute(title)}"` : '';
                return `<a href="${safeHref}"${safeTitle} class="custom-play-button" target="_blank" rel="noopener noreferrer">${PLAY_BUTTON_LABEL}</a>`;
            }

            return defaultLinkRenderer(...args);
        };

        return renderer;
    }

    function renderMarkdownToHtml(markdownSource) {
        if (typeof marked === 'undefined' || typeof marked.parse !== 'function') {
            throw new Error('Marked.js wurde nicht korrekt geladen.');
        }

        return marked.parse(markdownSource, {
            renderer: createMarkedRenderer(),
            gfm: true,
            breaks: false
        });
    }

    function createThemeToggleControl() {
        const label = document.createElement('label');
        label.className = 'theme-toggle';
        label.setAttribute('for', THEME_TOGGLE_INPUT_ID);

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.className = 'theme-toggle-input';
        input.id = THEME_TOGGLE_INPUT_ID;
        input.setAttribute('role', 'switch');
        input.setAttribute('aria-label', 'Zwischen Light Mode und Dark Mode wechseln');

        const track = document.createElement('span');
        track.className = 'theme-toggle-track';

        const sunIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        sunIcon.setAttribute('viewBox', '0 0 24 24');
        sunIcon.setAttribute('aria-hidden', 'true');
        sunIcon.classList.add('theme-toggle-icon', 'theme-toggle-icon-sun');
        sunIcon.innerHTML = '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2"></path><path d="M12 20v2"></path><path d="m4.93 4.93 1.41 1.41"></path><path d="m17.66 17.66 1.41 1.41"></path><path d="M2 12h2"></path><path d="M20 12h2"></path><path d="m6.34 17.66-1.41 1.41"></path><path d="m19.07 4.93-1.41 1.41"></path>';

        const moonIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        moonIcon.setAttribute('viewBox', '0 0 24 24');
        moonIcon.setAttribute('aria-hidden', 'true');
        moonIcon.classList.add('theme-toggle-icon', 'theme-toggle-icon-moon');
        moonIcon.innerHTML = '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9"></path>';

        const thumb = document.createElement('span');
        thumb.className = 'theme-toggle-thumb';

        track.appendChild(sunIcon);
        track.appendChild(moonIcon);
        track.appendChild(thumb);

        const modeLabel = document.createElement('span');
        modeLabel.id = THEME_TOGGLE_MODE_LABEL_ID;
        modeLabel.textContent = 'Light';

        const initialTheme = resolveTheme();
        input.checked = initialTheme === 'dark';
        input.setAttribute('aria-checked', input.checked ? 'true' : 'false');
        modeLabel.textContent = initialTheme === 'dark' ? 'Dark' : 'Light';

        input.addEventListener('change', () => {
            const selectedTheme = input.checked ? 'dark' : 'light';
            GM_setValue(THEME_KEY, selectedTheme);
            applyThemeStyle(selectedTheme);
            syncSystemThemeListener();
        });

        label.appendChild(input);
        label.appendChild(track);
        label.appendChild(modeLabel);

        return label;
    }

    function parseYamlScalar(value) {
        if (typeof value !== 'string') {
            return value;
        }

        const trimmed = value.trim();
        if (!trimmed) {
            return '';
        }

        if ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'"))) {
            return trimmed.slice(1, -1);
        }

        const inlineListMatch = trimmed.match(/^\[(.*)\]$/);
        if (inlineListMatch) {
            const listContent = inlineListMatch[1].trim();
            if (!listContent) {
                return [];
            }
            return listContent.split(',').map((item) => parseYamlScalar(item.trim()));
        }

        if (/^(true|false)$/i.test(trimmed)) {
            return trimmed.toLowerCase() === 'true';
        }

        if (/^(null|~)$/i.test(trimmed)) {
            return null;
        }

        if (/^[+-]?\d+(\.\d+)?$/.test(trimmed)) {
            const numericValue = Number(trimmed);
            if (Number.isFinite(numericValue)) {
                return numericValue;
            }
        }

        return trimmed;
    }

    function parseYamlPreface(yamlSource) {
        const entries = [];
        const lines = yamlSource.split(/\r?\n/);
        let currentListEntry = null;

        for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) {
                continue;
            }

            const keyValueMatch = line.match(/^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/);
            if (keyValueMatch) {
                const key = keyValueMatch[1];
                const rawValue = keyValueMatch[2] || '';

                if (!rawValue.trim()) {
                    currentListEntry = { key, value: [] };
                    entries.push(currentListEntry);
                } else {
                    entries.push({ key, value: parseYamlScalar(rawValue) });
                    currentListEntry = null;
                }
                continue;
            }

            const listItemMatch = line.match(/^\s*-\s+(.*)$/);
            if (listItemMatch && currentListEntry) {
                currentListEntry.value.push(parseYamlScalar(listItemMatch[1]));
            }
        }

        return entries;
    }

    function extractYamlPreface(markdownSource) {
        const frontmatterMatch = markdownSource.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/);
        if (!frontmatterMatch) {
            return {
                markdownContent: markdownSource,
                prefaceEntries: []
            };
        }

        return {
            markdownContent: markdownSource.slice(frontmatterMatch[0].length),
            prefaceEntries: parseYamlPreface(frontmatterMatch[1])
        };
    }

    function formatPrefaceKey(rawKey) {
        return String(rawKey)
            .replace(/[._-]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .replace(/\b\w/g, (letter) => letter.toUpperCase());
    }

    function renderPrefaceValue(value) {
        if (Array.isArray(value)) {
            if (!value.length) {
                const empty = document.createElement('span');
                empty.textContent = '-';
                return empty;
            }

            const list = document.createElement('ul');
            list.className = 'yaml-preface-list';

            value.forEach((item) => {
                const listItem = document.createElement('li');
                listItem.textContent = item === null ? 'null' : String(item);
                list.appendChild(listItem);
            });

            return list;
        }

        const span = document.createElement('span');

        if (typeof value === 'boolean') {
            span.textContent = value ? 'true' : 'false';
            return span;
        }

        if (value === null || value === undefined || value === '') {
            span.textContent = '-';
            return span;
        }

        if (typeof value === 'number') {
            const code = document.createElement('code');
            code.textContent = String(value);
            return code;
        }

        span.textContent = String(value);
        return span;
    }

    function createPrefaceSection(prefaceEntries) {
        if (!Array.isArray(prefaceEntries) || !prefaceEntries.length) {
            return null;
        }

        const section = document.createElement('section');
        section.className = 'yaml-preface';

        const title = document.createElement('div');
        title.className = 'yaml-preface-title';
        title.textContent = 'Dokument-Metadaten';
        section.appendChild(title);

        const grid = document.createElement('dl');
        grid.className = 'yaml-preface-grid';

        prefaceEntries.forEach((entry) => {
            const key = document.createElement('dt');
            key.className = 'yaml-preface-key';
            key.textContent = formatPrefaceKey(entry.key);

            const value = document.createElement('dd');
            value.className = 'yaml-preface-value';
            value.appendChild(renderPrefaceValue(entry.value));

            grid.appendChild(key);
            grid.appendChild(value);
        });

        section.appendChild(grid);
        return section;
    }

    function showRenderingError(errorMessage) {
        const shell = document.createElement('main');
        shell.className = 'markdown-shell';

        const body = document.createElement('div');
        body.className = 'markdown-body';
        body.innerHTML = `<p style="color:#b42318; font-family: 'Aptos', 'Segoe UI', sans-serif;"><strong>Markdown Viewer:</strong> ${escapeAttribute(errorMessage)}</p>`;

        shell.appendChild(body);
        document.body.replaceChildren(shell);
    }

    function initializeViewer() {
        applyBaseStyles();
        applyThemeStyle();
        applyFontStyle();
        syncSystemThemeListener();

        const markdownSource = extractMarkdownFromPage();
        if (!markdownSource.trim()) {
            showRenderingError('Kein verwertbarer Markdown-Inhalt gefunden.');
            return;
        }

        try {
            const { markdownContent, prefaceEntries } = extractYamlPreface(markdownSource);
            const htmlContent = renderMarkdownToHtml(markdownContent);
            const shell = document.createElement('main');
            shell.className = 'markdown-shell';

            const viewerStage = document.createElement('div');
            viewerStage.className = 'viewer-stage';

            const viewerToolbar = document.createElement('div');
            viewerToolbar.className = 'viewer-toolbar';
            viewerToolbar.appendChild(createThemeToggleControl());
            viewerStage.appendChild(viewerToolbar);

            const markdownBody = document.createElement('article');
            markdownBody.className = 'markdown-body';

            const prefaceSection = createPrefaceSection(prefaceEntries);
            if (prefaceSection) {
                markdownBody.appendChild(prefaceSection);
            }

            markdownBody.insertAdjacentHTML('beforeend', htmlContent);

            sanitizeContainer(markdownBody);
            addHeadingAnchors(markdownBody);
            normalizeLinks(markdownBody);
            wrapTables(markdownBody);

            viewerStage.appendChild(markdownBody);
            shell.appendChild(viewerStage);
            document.body.replaceChildren(shell);
        } catch (error) {
            console.error('Markdown Viewer: Fehler beim Rendern von Markdown.', error);
            showRenderingError(`Fehler beim Rendern: ${error.message || 'Unbekannter Fehler'}`);
        }
    }

    registerMenuCommands();

    if (isCurrentMarkdownDomainExcluded()) {
        return;
    }

    if (document.readyState === 'complete' || document.readyState === 'interactive') {
        initializeViewer();
    } else {
        document.addEventListener('DOMContentLoaded', initializeViewer, { once: true });
    }
})();
