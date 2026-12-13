// ==UserScript==
// @name         Markdown Viewer
// @namespace    http://tampermonkey.net/
// @version      3.3.0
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
                --md-bg: #f2f4f7;
                --md-bg-alt: #eaedf2;
                --md-surface: #ffffff;
                --md-text: #20262d;
                --md-muted: #66717c;
                --md-border: #d6dce4;
                --md-inline-code-bg: #f3f5f8;
                --md-inline-code-border: #dce2e9;
                --md-code-bg: #f5f7fa;
                --md-code-border: #dce2e9;
                --md-link: #0c5ab8;
                --md-link-hover: #09468e;
                --md-quote-border: #d4dbe4;
                --md-quote-text: #596472;
                --md-shadow: 0 8px 24px rgba(16, 24, 40, 0.07);
                --md-toggle-track: #dfe5ec;
                --md-toggle-track-active: #2e3a49;
                --md-toggle-thumb: #ffffff;
            }

            :root[data-md-theme="dark"] {
                color-scheme: dark;
                --md-bg: #13171c;
                --md-bg-alt: #191e25;
                --md-surface: #1b2129;
                --md-text: #e4e9ef;
                --md-muted: #a5afba;
                --md-border: #333b46;
                --md-inline-code-bg: #252d37;
                --md-inline-code-border: #3a4552;
                --md-code-bg: #151b23;
                --md-code-border: #333b46;
                --md-link: #8fc1ff;
                --md-link-hover: #bedcff;
                --md-quote-border: #404b58;
                --md-quote-text: #b8c2ce;
                --md-shadow: 0 10px 28px rgba(0, 0, 0, 0.28);
                --md-toggle-track: #2d3744;
                --md-toggle-track-active: #8fc1ff;
                --md-toggle-thumb: #f2f6fb;
            }

            html,
            body {
                margin: 0;
                min-height: 100%;
            }

            body {
                background: linear-gradient(180deg, var(--md-bg-alt) 0%, var(--md-bg) 60%);
                color: var(--md-text);
                -webkit-font-smoothing: antialiased;
                text-rendering: optimizeLegibility;
            }

            .markdown-shell {
                box-sizing: border-box;
                width: 100%;
                display: flex;
                justify-content: center;
                padding: 18px 14px 34px;
            }

            .viewer-stage {
                width: min(1020px, 100%);
            }

            .markdown-body {
                box-sizing: border-box;
                width: 100%;
                background: var(--md-surface);
                color: var(--md-text);
                border: 1px solid var(--md-border);
                border-radius: 10px;
                box-shadow: var(--md-shadow);
                line-height: 1.68;
                font-size: 18px;
                padding: clamp(16px, 1.8vw, 28px);
                overflow-wrap: break-word;
            }

            .viewer-toolbar {
                display: flex;
                justify-content: flex-end;
                align-items: center;
                margin: 0 0 0.55em;
                padding: 0 2px;
            }

            .markdown-body > *:first-child {
                margin-top: 0;
            }

            .markdown-body > *:last-child {
                margin-bottom: 0;
            }

            .theme-toggle {
                display: inline-flex;
                align-items: center;
                gap: 0.55em;
                cursor: pointer;
                user-select: none;
                font-family: "Aptos", "Segoe UI", "SF Pro Text", "Helvetica Neue", Ubuntu, Arial, sans-serif;
                font-size: 0.78em;
                letter-spacing: 0.03em;
                font-weight: 600;
                color: var(--md-muted);
                text-transform: uppercase;
            }

            .theme-toggle-input {
                position: absolute;
                opacity: 0;
                pointer-events: none;
            }

            .theme-toggle-track {
                position: relative;
                width: 52px;
                height: 30px;
                border-radius: 999px;
                border: 1px solid var(--md-border);
                background: var(--md-toggle-track);
                transition: background-color 0.2s ease;
            }

            .theme-toggle-thumb {
                position: absolute;
                top: 2px;
                left: 2px;
                width: 24px;
                height: 24px;
                border-radius: 50%;
                background: var(--md-toggle-thumb);
                border: 1px solid rgba(0, 0, 0, 0.08);
                box-sizing: border-box;
                display: flex;
                align-items: center;
                justify-content: center;
                transition: transform 0.2s ease;
            }

            .theme-toggle-input:checked + .theme-toggle-track {
                background: var(--md-toggle-track-active);
            }

            .theme-toggle-input:checked + .theme-toggle-track .theme-toggle-thumb {
                transform: translateX(22px);
            }

            .theme-toggle-input:focus-visible + .theme-toggle-track {
                outline: 2px solid var(--md-link);
                outline-offset: 2px;
            }

            .theme-toggle-icon {
                position: absolute;
                width: 14px;
                height: 14px;
                stroke: currentColor;
                stroke-width: 2;
                fill: none;
                stroke-linecap: round;
                stroke-linejoin: round;
                color: rgba(255, 255, 255, 0.86);
                transition: opacity 0.2s ease;
            }

            .theme-toggle-icon-sun {
                left: 7px;
                top: 7px;
                opacity: 0;
            }

            .theme-toggle-icon-moon {
                right: 7px;
                top: 7px;
                opacity: 1;
            }

            .theme-toggle-input:checked + .theme-toggle-track .theme-toggle-icon-sun {
                opacity: 1;
            }

            .theme-toggle-input:checked + .theme-toggle-track .theme-toggle-icon-moon {
                opacity: 0;
            }

            .markdown-body p {
                margin: 1em 0;
            }

            .markdown-body h1,
            .markdown-body h2,
            .markdown-body h3,
            .markdown-body h4,
            .markdown-body h5,
            .markdown-body h6 {
                margin-top: 1.65em;
                margin-bottom: 0.58em;
                line-height: 1.3;
                color: var(--md-text);
                border-bottom: 1px solid var(--md-border);
                padding-bottom: 0.18em;
                position: relative;
                scroll-margin-top: 18px;
            }

            .markdown-body h1 {
                font-size: 2.05em;
            }

            .markdown-body h2 {
                font-size: 1.65em;
            }

            .markdown-body h3 {
                font-size: 1.35em;
            }

            .markdown-body h4 {
                font-size: 1.15em;
            }

            .markdown-body h5 {
                font-size: 1em;
            }

            .markdown-body h6 {
                font-size: 0.92em;
                color: var(--md-muted);
            }

            .heading-anchor {
                position: absolute;
                left: -1em;
                top: 0;
                opacity: 0;
                color: var(--md-muted);
                text-decoration: none;
                transition: opacity 0.2s ease;
            }

            .markdown-body h1:hover .heading-anchor,
            .markdown-body h2:hover .heading-anchor,
            .markdown-body h3:hover .heading-anchor,
            .markdown-body h4:hover .heading-anchor,
            .markdown-body h5:hover .heading-anchor,
            .markdown-body h6:hover .heading-anchor {
                opacity: 1;
            }

            .markdown-body a {
                color: var(--md-link);
                text-decoration: none;
            }

            .markdown-body a:hover {
                color: var(--md-link-hover);
                text-decoration: underline;
            }

            .markdown-body .heading-anchor:hover,
            .markdown-body .heading-anchor:focus-visible {
                color: var(--md-muted);
                text-decoration: none;
            }

            .markdown-body img {
                display: block;
                max-width: 100%;
                height: auto;
                margin: 1.25em auto;
                border-radius: 8px;
            }

            .markdown-body hr {
                border: 0;
                height: 1px;
                background: var(--md-border);
                margin: 1.8em 0;
            }

            .markdown-body blockquote {
                margin: 1.1em 0;
                padding: 0.12em 0.95em;
                border-left: 4px solid var(--md-quote-border);
                color: var(--md-quote-text);
                background: rgba(127, 127, 127, 0.05);
                border-radius: 0 6px 6px 0;
            }

            .markdown-body ul,
            .markdown-body ol {
                padding-left: 1.6em;
            }

            .markdown-body li + li {
                margin-top: 0.22em;
            }

            .markdown-body code,
            .markdown-body kbd,
            .markdown-body samp,
            .markdown-body pre {
                font-family: "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace;
            }

            .markdown-body code:not(pre code) {
                background: var(--md-inline-code-bg);
                border: 1px solid var(--md-inline-code-border);
                color: var(--md-text);
                border-radius: 6px;
                padding: 0.13em 0.42em;
                font-size: 0.86em;
            }

            .markdown-body pre {
                background: var(--md-code-bg);
                border: 1px solid var(--md-code-border);
                border-radius: 10px;
                padding: 14px 16px;
                line-height: 1.5;
                overflow: auto;
                margin: 1.2em 0;
            }

            .markdown-body pre code {
                display: block;
                color: inherit;
                padding: 0;
                border: 0;
                background: transparent;
                font-size: 0.88em;
            }

            .markdown-body kbd {
                border-radius: 4px;
                border: 1px solid var(--md-inline-code-border);
                background: var(--md-inline-code-bg);
                padding: 0.13em 0.4em;
                font-size: 0.84em;
            }

            .table-wrapper {
                width: 100%;
                overflow: auto;
                margin: 1em 0;
            }

            .markdown-body table {
                border-collapse: collapse;
                border-spacing: 0;
                min-width: max-content;
                width: 100%;
            }

            .markdown-body table th,
            .markdown-body table td {
                border: 1px solid var(--md-border);
                padding: 8px 12px;
                text-align: left;
                vertical-align: top;
            }

            .markdown-body table th {
                background: rgba(127, 127, 127, 0.1);
                font-weight: 600;
            }

            .yaml-preface {
                margin: 0 0 1.4em;
                padding: 12px 14px;
                border: 1px solid var(--md-border);
                border-radius: 8px;
                background: rgba(127, 127, 127, 0.05);
            }

            .yaml-preface-title {
                margin: 0 0 0.8em;
                font-family: "Aptos", "Segoe UI", "SF Pro Text", "Helvetica Neue", Ubuntu, Arial, sans-serif;
                font-size: 0.84em;
                letter-spacing: 0.08em;
                font-weight: 700;
                text-transform: uppercase;
                color: var(--md-muted);
            }

            .yaml-preface-grid {
                display: grid;
                grid-template-columns: minmax(130px, 180px) 1fr;
                column-gap: 14px;
                row-gap: 0;
            }

            .yaml-preface-key,
            .yaml-preface-value {
                margin: 0;
                padding: 0.5em 0;
                border-top: 1px dashed var(--md-border);
            }

            .yaml-preface-grid > :nth-child(1),
            .yaml-preface-grid > :nth-child(2) {
                border-top: 0;
                padding-top: 0;
            }

            .yaml-preface-key {
                color: var(--md-muted);
                font-weight: 600;
            }

            .yaml-preface-value {
                color: var(--md-text);
            }

            .yaml-preface-list {
                margin: 0;
                padding: 0;
                list-style: none;
                display: flex;
                flex-wrap: wrap;
                gap: 0.4em;
            }

            .yaml-preface-list li {
                margin: 0;
                padding: 0.13em 0.52em;
                border-radius: 999px;
                border: 1px solid var(--md-inline-code-border);
                background: var(--md-inline-code-bg);
                font-size: 0.88em;
            }

            .yaml-preface-value code {
                background: var(--md-inline-code-bg);
                border: 1px solid var(--md-inline-code-border);
                border-radius: 6px;
                padding: 0.1em 0.38em;
                font-size: 0.88em;
            }

            .custom-play-button {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                margin: 0.6em 0;
                padding: 0.5em 0.9em;
                border-radius: 6px;
                border: 1px solid var(--md-border);
                background: var(--md-inline-code-bg);
                color: var(--md-text) !important;
                font-family: "Aptos", "Segoe UI", "SF Pro Text", "Helvetica Neue", Ubuntu, Arial, sans-serif;
                font-size: 0.95em;
                font-weight: 600;
                text-decoration: none !important;
                transition: border-color 0.2s ease, background 0.2s ease;
            }

            .custom-play-button:hover,
            .custom-play-button:focus-visible {
                background: var(--md-code-bg);
                border-color: var(--md-link);
            }

            @media (max-width: 820px) {
                .markdown-shell {
                    padding: 10px 8px 20px;
                }

                .markdown-body {
                    border-radius: 8px;
                    padding: 14px 12px 16px;
                    font-size: 16px;
                }

                .viewer-toolbar {
                    margin: 0 0 0.45em;
                }

                .theme-toggle {
                    font-size: 0.72em;
                }

                .heading-anchor {
                    display: none;
                }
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
                anchor.setAttribute('aria-label', 'Direktlink zu dieser Überschrift');
                anchor.textContent = '#';
                heading.prepend(anchor);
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
