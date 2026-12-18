// ==UserScript==
// @name         AI Studio — Max Tokens & Auto Replace & Beget Uploader
// @namespace    https://gitlab.com/ТВОЙ_НИК/my-userscripts
// @version      3.0.0
// @description  Автоматически ставит Max Output Tokens, добавляет кнопки поиска/замены и заливки на Beget со статусами 🟩/🟥
// @match        https://aistudio.google.com/*
// @grant        GM_xmlhttpRequest
// @connect      127.0.0.1
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const MAX_VALUE = 1048576;
    const INTERVAL_MS = 3000;
    const API_REPLACE_URL = 'http://127.0.0.1:8000/apply-replace';
    const API_UPLOAD_URL  = 'http://127.0.0.1:8000/upload-beget';

    /* =========================================================
     *  1. АВТО-УСТАНОВКА MAXIMUM OUTPUT TOKENS
     * ========================================================= */
    function setMaxTokens() {
        const input = document.querySelector('input[name="maxOutputTokens"]');
        if (!input) return;

        const max = Number(input.getAttribute('max')) || MAX_VALUE;
        const current = Number(input.value);

        if (!current || current < max) {
            const setter = Object.getOwnPropertyDescriptor(
                window.HTMLInputElement.prototype, 'value'
            ).set;
            setter.call(input, String(max));

            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            input.dispatchEvent(new Event('blur', { bubbles: true }));

            console.log('[AI Studio Max Tokens] Установлено:', max);
        }
    }

    /* =========================================================
     *  Вспомогательная функция создания кнопки интерфейса
     * ========================================================= */
    function createActionButton(iconName, defaultTitle) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mat-mdc-tooltip-trigger ms-button-borderless ms-button-icon ng-star-inserted';
        btn.title = defaultTitle;
        btn.style.cursor = 'pointer';
        btn.style.display = 'inline-flex';
        btn.style.alignItems = 'center';
        btn.style.justifyContent = 'center';
        btn.style.minWidth = '32px';
        btn.style.marginLeft = '2px';

        const span = document.createElement('span');
        span.className = 'material-symbols-outlined notranslate ms-button-icon-symbol';
        span.textContent = iconName;
        span.style.fontSize = '20px';
        btn.appendChild(span);

        return { btn, span };
    }

    /* =========================================================
     *  2. ДОБАВЛЕНИЕ КНОПОК ДЕЙСТВИЙ
     * ========================================================= */
    function injectActionButtons() {
        const actionStrips = document.querySelectorAll('.turn-action-strip');

        actionStrips.forEach(strip => {
            if (strip.querySelector('.my-custom-actions-group')) return;

            const copyBtn = strip.querySelector('.copy-turn-button') ||
                            strip.querySelector('button[aria-label="Copy"]');
            if (!copyBtn) return;

            const group = document.createElement('div');
            group.className = 'my-custom-actions-group';
            group.style.display = 'inline-flex';
            group.style.alignItems = 'center';

            // --- КНОПКА 1: ПРИМЕНИТЬ ЗАМЕНЫ (SEARCH & REPLACE) ---
            const replaceObj = createActionButton('send', 'Применить замены (search_replace.py)');
            const replaceBtn = replaceObj.btn;
            const replaceSpan = replaceObj.span;

            replaceBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                e.preventDefault();
                if (replaceBtn.disabled) return;

                copyBtn.click();
                await new Promise(r => setTimeout(r, 120));

                try {
                    const text = await navigator.clipboard.readText();
                    if (!text || !text.trim()) {
                        alert('Буфер обмена пуст!');
                        return;
                    }

                    replaceBtn.disabled = true;
                    replaceSpan.className = '';
                    replaceSpan.textContent = '⏳';
                    replaceBtn.title = 'Применение замен...';

                    GM_xmlhttpRequest({
                        method: "POST",
                        url: API_REPLACE_URL,
                        headers: { "Content-Type": "application/json" },
                        data: JSON.stringify({ text: text }),
                        onload: function (response) {
                            replaceBtn.disabled = false;
                            if (response.status === 200) {
                                try {
                                    const data = JSON.parse(response.responseText);
                                    if (data.success) {
                                        replaceSpan.textContent = '🟩';
                                        replaceBtn.title = data.stdout || 'Все блоки успешно применены!';
                                    } else {
                                        replaceSpan.textContent = '🟥';
                                        replaceBtn.title = data.stdout || 'Есть непримененные блоки! Проверьте _error_replace.txt';
                                    }
                                } catch (_) {
                                    replaceSpan.textContent = '🟥';
                                }
                            } else {
                                replaceSpan.textContent = '🟥';
                                replaceBtn.title = 'Ошибка: ' + response.statusText;
                            }

                            setTimeout(() => {
                                replaceSpan.className = 'material-symbols-outlined notranslate ms-button-icon-symbol';
                                replaceSpan.textContent = 'send';
                                replaceBtn.title = 'Применить замены (search_replace.py)';
                            }, 4000);
                        },
                        onerror: function () {
                            replaceBtn.disabled = false;
                            replaceSpan.className = 'material-symbols-outlined notranslate ms-button-icon-symbol';
                            replaceSpan.textContent = 'send';
                            alert('Сервер 127.0.0.1:8000 недоступен!');
                        }
                    });

                } catch (err) {
                    replaceBtn.disabled = false;
                    replaceSpan.className = 'material-symbols-outlined notranslate ms-button-icon-symbol';
                    replaceSpan.textContent = 'send';
                    alert('Ошибка чтения буфера: ' + err.message);
                }
            });

            // --- КНОПКА 2: ЗАГРУЗИТЬ НА BEGET (BEGET_UPLOADER) ---
            const uploadObj = createActionButton('cloud_upload', 'Залить index.php на Beget');
            const uploadBtn = uploadObj.btn;
            const uploadSpan = uploadObj.span;

            uploadBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                e.preventDefault();
                if (uploadBtn.disabled) return;

                uploadBtn.disabled = true;
                uploadSpan.className = '';
                uploadSpan.textContent = '⏳';
                uploadBtn.title = 'Загрузка через Playwright на Beget...';

                GM_xmlhttpRequest({
                    method: "POST",
                    url: API_UPLOAD_URL,
                    headers: { "Content-Type": "application/json" },
                    data: JSON.stringify({}),
                    onload: function (response) {
                        uploadBtn.disabled = false;
                        if (response.status === 200) {
                            try {
                                const data = JSON.parse(response.responseText);
                                if (data.success) {
                                    uploadSpan.textContent = '🟩';
                                    uploadBtn.title = data.stdout || 'Файл успешно загружен на Beget!';
                                } else {
                                    uploadSpan.textContent = '🟥';
                                    uploadBtn.title = (data.stdout || '') + '\n' + (data.error || 'Ошибка загрузки');
                                }
                            } catch (_) {
                                uploadSpan.textContent = '🟥';
                            }
                        } else {
                            uploadSpan.textContent = '🟥';
                            uploadBtn.title = 'Ошибка сервера: ' + response.statusText;
                        }

                        setTimeout(() => {
                            uploadSpan.className = 'material-symbols-outlined notranslate ms-button-icon-symbol';
                            uploadSpan.textContent = 'cloud_upload';
                            uploadBtn.title = 'Залить index.php на Beget';
                        }, 4000);
                    },
                    onerror: function () {
                        uploadBtn.disabled = false;
                        uploadSpan.className = 'material-symbols-outlined notranslate ms-button-icon-symbol';
                        uploadSpan.textContent = 'cloud_upload';
                        alert('Сервер 127.0.0.1:8000 недоступен!');
                    }
                });
            });

            group.appendChild(replaceBtn);
            group.appendChild(uploadBtn);

            // Вставляем группу кнопок сразу после Copy
            copyBtn.insertAdjacentElement('afterend', group);
        });
    }

    /* =========================================================
     *  3. ЦИКЛ НАБЛЮДАТЕЛЯ
     * ========================================================= */
    function run() {
        setMaxTokens();
        injectActionButtons();
    }

    run();
    setInterval(run, INTERVAL_MS);

    const observer = new MutationObserver(() => run());
    observer.observe(document.body, { childList: true, subtree: true });
})();