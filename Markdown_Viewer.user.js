// ==UserScript==
// @name         Markdown Viewer
// @namespace    http://tampermonkey.net/
// @version      3.7.0
// @description  Automatically renders .md files in a clean, readable layout directly in your browser.
// @description:en Automatically renders .md files in a clean, readable layout directly in your browser.
// @description:de Rendert .md-Dateien automatisch in einem klaren, gut lesbaren Layout direkt im Browser.
// @author       https://github.com/anga83
// @updateURL    https://github.com/anga83/userscripts/raw/refs/heads/main/Markdown_Viewer.user.js
// @downloadURL  https://github.com/anga83/userscripts/raw/refs/heads/main/Markdown_Viewer.user.js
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
    const PALETTE_KEY = 'markdownViewer_palette';
    const CUSTOM_COLORS_KEY = 'markdownViewer_customColors';
    const DOMAIN_BLACKLIST_KEY = 'markdownViewer_excludedDomains';

    const STYLE_ELEMENT_ID_FONT = 'userscript-markdown-font-style';
    const STYLE_ELEMENT_ID_THEME = 'userscript-markdown-theme-style';
    const STYLE_ELEMENT_ID_BASE = 'userscript-markdown-base-style';
    const THEME_TOGGLE_INPUT_ID = 'userscript-markdown-theme-toggle';
    const THEME_TOGGLE_MODE_LABEL_ID = 'userscript-markdown-theme-toggle-mode';
    const PALETTES = ['default', 'latte', 'frappe', 'macchiato', 'mocha', 'custom'];

    const CATPPUCCIN_COLOR_NAMES = [
        'Rosewater', 'Flamingo', 'Pink', 'Mauve', 'Red', 'Maroon', 'Peach', 'Yellow',
        'Green', 'Teal', 'Sky', 'Sapphire', 'Blue', 'Lavender', 'Text', 'Base', 'Mantle', 'Crust'
    ];
    const CATPPUCCIN_COLORS = {
        Latte: 'dc8a78 dd7878 ea76cb 8839ef d20f39 e64553 fe640b df8e1d 40a02b 179299 04a5e5 209fb5 1e66f5 7287fd 4c4f69 eff1f5 e6e9ef dce0e8',
        Frappé: 'f2d5cf eebebe f4b8e4 ca9ee6 e78284 ea999c ef9f76 e5c890 a6d189 81c8be 99d1db 85c1dc 8caaee babbf1 c6d0f5 303446 292c3c 232634',
        Macchiato: 'f4dbd6 f0c6c6 f5bde6 c6a0f6 ed8796 ee99a0 f5a97f eed49f a6da95 8bd5ca 91d7e3 7dc4e4 8aadf4 b7bdf8 cad3f5 24273a 1e2030 181926',
        Mocha: 'f5e0dc f2cdcd f5c2e7 cba6f7 f38ba8 eba0ac fab387 f9e2af a6e3a1 94e2d5 89dceb 74c7ec 89b4fa b4befe cdd6f4 1e1e2e 181825 11111b'
    };

    const FONT_SETTINGS = {
        serif: '"Iowan Old Style", "Palatino Linotype", "Book Antiqua", "Source Serif 4", Georgia, "Times New Roman", serif',
        'sans-serif': '"SF Pro Text", -apple-system, BlinkMacSystemFont, "Segoe UI", "Helvetica Neue", Aptos, Ubuntu, Arial, sans-serif'
    };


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

    function getStoredPalette() {
        const palette = GM_getValue(PALETTE_KEY, 'default');
        return PALETTES.includes(palette) ? palette : 'default';
    }

    function applyPalette(palette) {
        const selected = PALETTES.includes(palette) ? palette : getStoredPalette();
        document.documentElement.setAttribute('data-md-palette', selected);
        applyCustomColors();
        document.querySelectorAll('.palette-button').forEach((button) => {
            const active = button.dataset.palette === selected;
            button.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
    }

    function parseCustomColor(value) {
        const input = value.trim();
        const hex = input.match(/^#?([a-f0-9]{3}|[a-f0-9]{6})$/i);
        if (hex) {
            const digits = hex[1].toLowerCase();
            return '#' + (digits.length === 3 ? digits.replace(/./g, '$&$&') : digits);
        }

        const channels = input.replace(/^rgb\(\s*(.*?)\s*\)$/i, '$1')
            .match(/^(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})$/);
        if (!channels || channels.slice(1).some(channel => Number(channel) > 255)) {
            return null;
        }
        return '#' + channels.slice(1).map(channel => Number(channel).toString(16).padStart(2, '0')).join('');
    }

    function getStoredCustomColors() {
        const stored = GM_getValue(CUSTOM_COLORS_KEY, {});
        return ['light', 'dark'].some(theme => {
            const colors = stored?.[theme];
            return parseCustomColor(String(colors?.background ?? '')) && parseCustomColor(String(colors?.accent ?? ''));
        });
    }

    function getCustomColors(theme) {
        const stored = GM_getValue(CUSTOM_COLORS_KEY, {})?.[theme];
        return {
            background: parseCustomColor(String(stored?.background ?? '')) ?? (theme === 'dark' ? '#1e1e2e' : '#eff1f5'),
            accent: parseCustomColor(String(stored?.accent ?? '')) ?? (theme === 'dark' ? '#cba6f7' : '#1e66f5')
        };
    }

    function applyCustomColors() {
        const root = document.documentElement;
        const { background, accent } = getCustomColors(root.dataset.mdTheme);
        const rgb = color => color.slice(1).match(/../g).map(channel => parseInt(channel, 16));
        const luminance = channels => channels.reduce((sum, channel, index) => {
            const srgb = channel / 255;
            const linear = srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
            return sum + linear * [0.2126, 0.7152, 0.0722][index];
        }, 0);

        const backgroundLuminance = luminance(rgb(background));
        const ink = backgroundLuminance >= 0.179 ? '#000000' : '#ffffff';
        const inkChannel = ink === '#000000' ? 0 : 255;
        const accentChannels = rgb(accent);
        let readableAccent = accent;
        for (let amount = 0; amount <= 100; amount += 5) {
            const channels = accentChannels.map(channel => Math.round(channel + (inkChannel - channel) * amount / 100));
            const candidateLuminance = luminance(channels);
            const contrast = (Math.max(candidateLuminance, backgroundLuminance) + 0.05)
                / (Math.min(candidateLuminance, backgroundLuminance) + 0.05);
            if (contrast >= 4.5) {
                readableAccent = 'rgb(' + channels.join(', ') + ')';
                break;
            }
        }

        addStyleElement(STYLE_ELEMENT_ID_THEME, `
            :root { --md-custom-swatch: ${getStoredCustomColors() ? accent : 'conic-gradient(#f33, #ff3, #3f3, #3ff, #33f, #f3f, #f33)'}; }
            :root[data-md-palette="custom"] {
                --md-bg: color-mix(in srgb, ${background} 96%, ${ink});
                --md-surface: ${background};
                --md-text: ${ink};
                --md-muted: ${ink};
                --md-border: color-mix(in srgb, ${background} 72%, ${ink});
                --md-inline-code-bg: color-mix(in srgb, ${background} 96%, ${ink});
                --md-inline-code-border: var(--md-border);
                --md-code-bg: var(--md-inline-code-bg);
                --md-code-border: var(--md-border);
                --md-link: ${readableAccent};
                --md-link-hover: ${ink};
                --md-heading: ${readableAccent};
                --md-heading-hover: ${ink};
                --md-quote-border: ${accent};
                --md-quote-text: ${ink};
                --md-toggle-track: var(--md-border);
                --md-toggle-track-active: ${readableAccent};
            }
        `);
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
        applyCustomColors();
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

            :root[data-md-palette="default"] { --md-heading: var(--md-text); }
            :root[data-md-theme="light"][data-md-palette="default"] { --md-bg:#f2f4f7; --md-surface:#fff; --md-text:#000; --md-heading:#000; }
            :root[data-md-theme="dark"][data-md-palette="default"] { --md-text:#fff; --md-heading:#fff; }
            /* Latte is Catppuccin's light flavor. The other light variants use
               their flavor's accent hue on a light reading surface. */
            :root[data-md-theme="light"][data-md-palette="latte"] {
                --md-bg: #e4f2f8;
                --md-surface: #f5fbfe;
                --md-text: #4c4f69;
                --md-muted: #5c5f77;
                --md-border: #c3e1ef;
                --md-inline-code-bg: #e4f2f8;
                --md-inline-code-border: #c3e1ef;
                --md-code-bg: #e4f2f8;
                --md-code-border: #c3e1ef;
                --md-link: var(--md-heading);
                --md-link-hover: var(--md-heading-hover);
                --md-quote-border: #04a5e5;
                --md-quote-text: var(--md-muted);
                --md-heading: #066a94;
                --md-heading-hover: #054f70;
            }
            :root[data-md-theme="dark"][data-md-palette="latte"] { --md-bg:#30303b; --md-surface:#242430; --md-text:#dce0e8; --md-muted:#a6adc8; --md-border:#494957; --md-link:#b4befe; --md-link-hover:#cdd6f4; --md-quote-border:#cba6f7; --md-heading:#cba6f7; }
            :root[data-md-theme="light"][data-md-palette="frappe"] {
                --md-bg: #f7e8e9;
                --md-surface: #fff8f8;
                --md-text: #4c4f69;
                --md-muted: #5c5f77;
                --md-border: #ebcdd0;
                --md-inline-code-bg: #f7e8e9;
                --md-inline-code-border: #ebcdd0;
                --md-code-bg: #f7e8e9;
                --md-code-border: #ebcdd0;
                --md-link: var(--md-heading);
                --md-link-hover: var(--md-heading-hover);
                --md-quote-border: #e78284;
                --md-quote-text: var(--md-muted);
                --md-heading: #a13f49;
                --md-heading-hover: #7b2e37;
            }
            :root[data-md-theme="dark"][data-md-palette="frappe"] { --md-bg:#303446; --md-surface:#292c3c; --md-text:#c6d0f5; --md-muted:#a5adce; --md-border:#51576d; --md-link:#8caaee; --md-quote-border:#ca9ee6; --md-heading:#ca9ee6; }
            :root[data-md-theme="light"][data-md-palette="macchiato"] {
                --md-bg: #e7eefb;
                --md-surface: #f6f9ff;
                --md-text: #4c4f69;
                --md-muted: #5c5f77;
                --md-border: #ccd9f3;
                --md-inline-code-bg: #e7eefb;
                --md-inline-code-border: #ccd9f3;
                --md-code-bg: #e7eefb;
                --md-code-border: #ccd9f3;
                --md-link: var(--md-heading);
                --md-link-hover: var(--md-heading-hover);
                --md-quote-border: #8aadf4;
                --md-quote-text: var(--md-muted);
                --md-heading: #335da9;
                --md-heading-hover: #25477f;
            }
            :root[data-md-theme="dark"][data-md-palette="macchiato"] { --md-bg:#24273a; --md-surface:#1e2030; --md-text:#cad3f5; --md-muted:#a5adcb; --md-border:#494d64; --md-link:#8aadf4; --md-quote-border:#c6a0f6; --md-heading:#c6a0f6; }
            :root[data-md-theme="light"][data-md-palette="mocha"] {
                --md-bg: #e1f3ef;
                --md-surface: #f4fbf9;
                --md-text: #4c4f69;
                --md-muted: #5c5f77;
                --md-border: #c5e5dd;
                --md-inline-code-bg: #e1f3ef;
                --md-inline-code-border: #c5e5dd;
                --md-code-bg: #e1f3ef;
                --md-code-border: #c5e5dd;
                --md-link: var(--md-heading);
                --md-link-hover: var(--md-heading-hover);
                --md-quote-border: #94e2d5;
                --md-quote-text: var(--md-muted);
                --md-heading: #276b62;
                --md-heading-hover: #1d5049;
            }
            :root[data-md-theme="dark"][data-md-palette="mocha"] { --md-bg:#1e1e2e; --md-surface:#181825; --md-text:#cdd6f4; --md-muted:#a6adc8; --md-border:#45475a; --md-link:#89b4fa; --md-quote-border:#cba6f7; --md-heading:#cba6f7; }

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
                gap: 14px;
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
            .palette-picker { display: inline-flex; align-items: center; gap: 7px; }
            .palette-button { width: 17px; height: 17px; padding: 0; border: 1px solid rgba(127,127,127,.45); border-radius: 50%; cursor: pointer; }
            .palette-button[aria-pressed="true"] { outline: 2px solid var(--md-muted); outline-offset: 2px; }
            .palette-button:focus-visible { outline: 2px solid var(--md-link); outline-offset: 3px; }
            .palette-default { background: #888; }
            .palette-latte { background: #8839ef; }
            :root[data-md-theme="light"] .palette-latte { background: #04a5e5; }
            .palette-frappe { background: #ca9ee6; }
            :root[data-md-theme="light"] .palette-frappe { background: #e78284; }
            .palette-macchiato { background: #c6a0f6; }
            :root[data-md-theme="light"] .palette-macchiato { background: #8aadf4; }
            .palette-mocha { background: #cba6f7; }
            :root[data-md-theme="light"] .palette-mocha { background: #94e2d5; }
            .palette-custom {
                background: var(--md-custom-swatch);
                color: #141414;
                font: 700 13px/1 system-ui, sans-serif;
            }
            .palette-dialog, .viewer-toc-panel {
                box-sizing: border-box;
                color: var(--md-text);
                background: var(--md-surface);
                border: 1px solid var(--md-border);
                border-radius: 6px;
                font: 14px/1.5 system-ui, sans-serif;
                overflow: auto;
            }
            .palette-dialog { width: min(390px, calc(100% - 32px)); padding: 20px; }
            .palette-dialog::backdrop { background: rgb(0 0 0 / 35%); }
            .palette-dialog h2 { margin: 0 0 12px; font-size: 17px; }
            .palette-field { display: grid; gap: 5px; margin-bottom: 14px; }
            .palette-field input, .palette-field select {
                box-sizing: border-box;
                width: 100%;
                padding: 6px 8px;
                color: inherit;
                background: var(--md-surface);
                border: 1px solid var(--md-border);
                border-radius: 4px;
                font: inherit;
            }
            .palette-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; }
            .palette-dialog-actions button, .viewer-toc summary {
                color: var(--md-text);
                background: var(--md-surface);
                border: 1px solid var(--md-border);
                border-radius: 4px;
                padding: 5px 10px;
                font: inherit;
                cursor: pointer;
            }
            .viewer-toc {
                position: fixed;
                inset-inline-start: 14px;
                bottom: 14px;
                z-index: 1;
                font: 14px/1.5 system-ui, sans-serif;
            }
            .viewer-toc summary {
                display: grid;
                place-items: center;
                width: 32px;
                height: 32px;
                padding: 0;
                font-size: 20px;
            }
            .viewer-toc summary::-webkit-details-marker { display: none; }
            .viewer-toc summary svg { width: 18px; height: 18px; fill: currentColor; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; }
            .viewer-toc-panel { inset-inline-end: auto; inset-inline-start: 0; }
            .viewer-toc-panel {
                position: absolute;
                inset-inline-end: 0;
                bottom: calc(100% + 6px);
                width: min(320px, calc(100vw - 28px));
                max-height: min(60vh, calc(100vh - 60px));
                padding: 12px;
            }
            .viewer-toc-panel ul { margin: 0; padding-inline-start: 1em; list-style: none; }
            .viewer-toc-panel > ul { padding-inline-start: 0; }
            .viewer-toc-panel a {
                display: block;
                padding: 3px 4px;
                color: inherit;
                overflow-wrap: anywhere;
                text-decoration: none;
            }
            .viewer-toc-panel a:is(:hover, :focus-visible) { text-decoration: underline; }
            :root[data-md-palette="custom"] .markdown-body h6 { color: var(--md-heading); }
            :root[data-md-palette="custom"] .markdown-body h6 a.heading-anchor:is(:hover, :focus-visible) {
                color: var(--md-heading-hover);
            }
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
                position: relative; line-height: 1.3; color: var(--md-heading, var(--md-text));
                scroll-margin-top: 20px; margin: 1.8em 0 .65em;
            }
            .markdown-body h1 { font-size: 2em; letter-spacing: -.025em; }
            .markdown-body h2 { font-size: 1.5em; letter-spacing: -.015em; }
            .markdown-body h3 { font-size: 1.22em; }
            .markdown-body h4 { font-size: 1.08em; }
            .markdown-body h5 { font-size: 1em; }
            .markdown-body h6 { font-size: .94em; color: var(--md-muted); }
            :root[data-md-theme="light"][data-md-palette]:not([data-md-palette="default"]) .markdown-body h6 {
                color: var(--md-heading);
            }
            :root[data-md-theme="light"][data-md-palette]:not([data-md-palette="default"]) .markdown-body h6 a.heading-anchor:is(:hover, :focus-visible) {
                color: var(--md-heading-hover);
            }
            .markdown-body h1 + h2, .markdown-body h2 + h3, .markdown-body h3 + h4 { margin-top: 1.2em; }
            .markdown-body a.heading-anchor { color: inherit; text-decoration: none !important; transition: color .12s ease; }
            .markdown-body h1 a.heading-anchor:hover, .markdown-body h1 a.heading-anchor:focus-visible,
            .markdown-body h2 a.heading-anchor:hover, .markdown-body h2 a.heading-anchor:focus-visible,
            .markdown-body h3 a.heading-anchor:hover, .markdown-body h3 a.heading-anchor:focus-visible,
            .markdown-body h4 a.heading-anchor:hover, .markdown-body h4 a.heading-anchor:focus-visible,
            .markdown-body h5 a.heading-anchor:hover, .markdown-body h5 a.heading-anchor:focus-visible { color: var(--md-heading-hover, var(--md-muted)); }
            .markdown-body a { color: var(--md-link); text-decoration: underline; text-decoration-thickness: .06em; text-underline-offset: .15em; }
            .markdown-body a:hover { color: var(--md-link-hover); }
            .markdown-body img { display: block; max-width: 100%; height: auto; margin: 1.5em auto; }
            .markdown-body hr { border: 0; border-top: 1px solid var(--md-border); margin: 2em 0; }
            .markdown-body blockquote { margin: 1.25em 0; padding: .05em 1em; border-left: 2px solid var(--md-quote-border); color: var(--md-quote-text); }
            .markdown-body blockquote > .markdown-alert-title { color: var(--md-quote-border); font-weight: 600; }
            .markdown-body .markdown-alert-icon { width: 1em; height: 1em; vertical-align: -.16em; stroke: currentColor; fill: none; }
            .markdown-body ul, .markdown-body ol { padding-left: 1.55em; }
            .markdown-body li + li { margin-top: .25em; }
            .markdown-body code, .markdown-body kbd, .markdown-body samp, .markdown-body pre { font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace; }
            .markdown-body code:not(pre code) { background: var(--md-inline-code-bg); border: 1px solid var(--md-inline-code-border); border-radius: 3px; padding: .12em .32em; font-size: .86em; }
            .markdown-body pre { overflow: auto; margin: 1.35em 0; padding: 16px; background: var(--md-code-bg); border: 1px solid var(--md-code-border); border-radius: 4px; line-height: 1.55; }
            .markdown-body pre code { display: block; padding: 0; border: 0; background: transparent; font-size: .86em; }
            .markdown-body kbd { border: 1px solid var(--md-inline-code-border); border-radius: 3px; padding: .1em .35em; font-size: .84em; }
            .table-wrapper { width: 100%; overflow: auto; margin: 1.2em 0; }
            .markdown-body table { border-collapse: collapse; min-width: max-content; width: 100%; font-size: .92em; }
            .markdown-body table.has-images { min-width: 0; table-layout: fixed; }
            .markdown-body table.has-images th, .markdown-body table.has-images td { overflow-wrap: anywhere; }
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
            @media (max-width: 640px) {
                .markdown-shell { padding: 12px 0 28px; }
                .viewer-stage { width: 100%; }
                .viewer-toolbar { margin: 0 16px 10px; }
                .markdown-body { border-left: 0; border-right: 0; border-radius: 0; padding: 26px 20px 36px; font-size: 16px; }
                .yaml-preface-grid { grid-template-columns: 1fr; }
                .yaml-preface-key { border-top: 0; padding-bottom: 0; }
                .yaml-preface-value { padding-top: .15em; }
            }

            @media print {
                @page { size: A4 portrait; margin: 20mm; }

                :root[data-md-theme] { color-scheme: light; }
                html, body { min-height: 0; background: transparent; }

                .viewer-toolbar, .viewer-toc, .palette-dialog, .palette-dialog::backdrop {
                    display: none;
                }

                .markdown-shell { display: block; padding: 0; }
                .viewer-stage { width: 100%; }
                .markdown-body {
                    --md-border: #b0b0b0;
                    --md-inline-code-border: var(--md-border);
                    --md-inline-code-bg: transparent;
                    --md-code-bg: transparent;
                    background: transparent;
                    border: 0;
                    padding: 0;
                }
                .markdown-body, .markdown-body :not(svg, svg *) { color: #000 !important; }
                .markdown-body a.heading-anchor { transition: none; }
                .markdown-body .markdown-alert-icon { stroke: var(--md-quote-border); }
                .markdown-body :is(h1, h2, h3, h4, h5, h6) { break-after: avoid; }
                .markdown-body p { orphans: 3; widows: 3; }

                .table-wrapper, .markdown-body pre { overflow: visible; }
                .markdown-body pre {
                    border: 0;
                    border-left: 2px solid var(--md-quote-border);
                    border-radius: 0;
                    white-space: pre-wrap;
                    overflow-wrap: anywhere;
                }
                .markdown-body table { min-width: 0; table-layout: fixed; overflow-wrap: anywhere; }
                .markdown-body :is(th, td) { padding-inline: .5em; }
                .markdown-body img, .markdown-body tr { break-inside: avoid; }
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
            if (table.querySelector('img')) table.classList.add('has-images');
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
        const defaultBlockquoteRenderer = renderer.blockquote.bind(renderer);

        renderer.blockquote = function (token) {
            const [paragraph, ...rest] = token.tokens;
            const marker = /^[ \t]*\[!IMPORTANT\][ \t]*(?:\n|$)/i;
            if (paragraph?.type !== 'paragraph' || !marker.test(paragraph.text)) {
                return defaultBlockquoteRenderer(token);
            }

            const [first, ...body] = paragraph.tokens;
            const remainder = first.raw.replace(marker, '');
            if (remainder) {
                body.unshift({ ...first, raw: remainder, text: remainder });
            } else if (body[0]?.type === 'br') {
                body.shift();
            }

            const title = '<p class="markdown-alert-title">' +
                '<svg class="markdown-alert-icon" aria-hidden="true" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                '<path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"/>' +
                '<path d="M12 7v4"/><path d="M12 15h.01"/>' +
                '</svg> Important</p>\n';
            const tokens = [{ type: 'html', text: title }];
            if (body.length) {
                tokens.push({ ...paragraph, tokens: body });
            }

            return defaultBlockquoteRenderer({ ...token, tokens: tokens.concat(rest) });
        };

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

    function createPalettePicker() {
        const picker = document.createElement('div');
        picker.className = 'palette-picker';
        picker.setAttribute('role', 'group');
        picker.setAttribute('aria-label', 'Farbpalette');
        const names = { default: 'Schwarz/Weiß', latte: 'Latte', frappe: 'Frappé', macchiato: 'Macchiato', mocha: 'Mocha' };
        PALETTES.forEach((palette) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = `palette-button palette-${palette}`;
            button.dataset.palette = palette;
            button.setAttribute('aria-pressed', String(palette === getStoredPalette()));
            if (palette === 'custom') {
                button.title = 'Eigene Palette bearbeiten';
                button.setAttribute('aria-label', button.title);
                button.setAttribute('aria-haspopup', 'dialog');
                button.addEventListener('click', showCustomPaletteDialog);
            } else {
                button.title = palette === 'default' ? names.default : `Catppuccin ${names[palette]}`;
                button.setAttribute('aria-label', button.title);
                button.addEventListener('click', () => {
                    GM_setValue(PALETTE_KEY, palette);
                    applyPalette(palette);
                });
            }
            picker.appendChild(button);
        });
        return picker;
    }

    function showCustomPaletteDialog() {
        const theme = resolveTheme();
        const colors = getCustomColors(theme);
        const dialog = document.createElement('dialog');
        dialog.className = 'palette-dialog';
        dialog.setAttribute('aria-label', 'Eigene Farbpalette');
        dialog.innerHTML = `
            <form>
                <h2>Eigene Palette · ${theme === 'dark' ? 'Dark' : 'Light'}</h2>
                <div class="palette-dialog-actions">
                    <button type="button">Abbrechen</button>
                    <button type="submit">Speichern</button>
                </div>
            </form>`;
        const form = dialog.querySelector('form');
        const actions = form.querySelector('.palette-dialog-actions');
        const fields = {};

        for (const [key, name] of [['background', 'Hintergrundfarbe'], ['accent', 'Akzentfarbe']]) {
            const field = document.createElement('div');
            field.className = 'palette-field';
            const label = document.createElement('label');
            label.textContent = name;
            const input = document.createElement('input');
            input.value = colors[key];
            input.placeholder = '#1e66f5 oder rgb(30, 102, 245)';
            input.setAttribute('aria-label', name + ' als Hex oder RGB');
            input.required = true;
            label.appendChild(input);
            field.appendChild(label);

            const presets = document.createElement('select');
            presets.setAttribute('aria-label', 'Catppuccin-Vorgabe für ' + name);
            presets.add(new Option('Catppuccin-Farbe auswählen', ''));
            for (const [flavor, values] of Object.entries(CATPPUCCIN_COLORS)) {
                const group = document.createElement('optgroup');
                group.label = flavor;
                values.split(' ').forEach((value, index) => {
                    group.appendChild(new Option(CATPPUCCIN_COLOR_NAMES[index] + ' · #' + value, '#' + value));
                });
                presets.appendChild(group);
            }
            presets.addEventListener('change', () => {
                if (presets.value) {
                    input.value = presets.value;
                    input.setCustomValidity('');
                }
            });
            input.addEventListener('input', () => {
                presets.value = '';
                input.setCustomValidity('');
            });
            field.appendChild(presets);
            form.insertBefore(field, actions);
            fields[key] = input;
        }

        actions.querySelector('button').addEventListener('click', () => dialog.close());
        dialog.addEventListener('close', () => dialog.remove(), { once: true });
        form.addEventListener('submit', event => {
            event.preventDefault();
            const updated = {};
            for (const [key, input] of Object.entries(fields)) {
                const parsed = parseCustomColor(input.value);
                if (!parsed) {
                    input.setCustomValidity('Bitte Hex oder RGB mit Farbkanälen von 0 bis 255 eingeben.');
                    input.reportValidity();
                    return;
                }
                updated[key] = parsed;
            }
            GM_setValue(CUSTOM_COLORS_KEY, { ...GM_getValue(CUSTOM_COLORS_KEY, {}), [theme]: updated });
            GM_setValue(PALETTE_KEY, 'custom');
            applyPalette('custom');
            dialog.close();
        });
        document.body.appendChild(dialog);
        dialog.showModal();
    }

    function createContentsNavigation(headings) {
        const disclosure = document.createElement('details');
        disclosure.className = 'viewer-toc';
        const toggle = document.createElement('summary');
        toggle.title = 'Inhaltsverzeichnis';
        toggle.setAttribute('aria-label', toggle.title);
        toggle.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/><path d="M9 6h11M9 12h11M9 18h11"/></svg>';
        const navigation = document.createElement('nav');
        navigation.className = 'viewer-toc-panel';
        navigation.setAttribute('aria-label', toggle.title);
        const root = document.createElement('ul');
        navigation.appendChild(root);
        disclosure.append(toggle, navigation);

        const parents = [];
        for (const heading of headings) {
            const level = Number(heading.tagName.slice(1));
            while (parents.length && parents[parents.length - 1].level >= level) {
                parents.pop();
            }
            const parent = parents[parents.length - 1];
            if (parent && !parent.children) {
                parent.children = document.createElement('ul');
                parent.item.appendChild(parent.children);
            }

            const item = document.createElement('li');
            const link = document.createElement('a');
            link.href = '#' + encodeURIComponent(heading.id);
            link.textContent = heading.textContent.trim() || 'Abschnitt ohne Titel';
            heading.tabIndex = -1;
            link.addEventListener('click', event => {
                if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                    disclosure.open = false;
                    heading.focus({ preventScroll: true });
                }
            });
            item.appendChild(link);
            (parent?.children ?? root).appendChild(item);
            parents.push({ level, item, children: null });
        }

        disclosure.addEventListener('keydown', event => {
            if (event.key === 'Escape' && disclosure.open) {
                disclosure.open = false;
                toggle.focus();
            }
        });
        return disclosure;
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
        applyPalette(getStoredPalette());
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
            viewerToolbar.appendChild(createPalettePicker());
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
            const headings = markdownBody.querySelectorAll('h1, h2, h3, h4, h5, h6');
            if (headings.length) {
                shell.appendChild(createContentsNavigation(headings));
            }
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
