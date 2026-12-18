// ==UserScript==
// @name         AI Studio — Max Tokens & Auto Replace & Beget Uploader
// @namespace    https://gitlab.com/ТВОЙ_НИК/my-userscripts
// @version      3.1.0
// @description  Автоматически ставит Max Output Tokens, надежно добавляет кнопки справа от Copy со статусами 🟩/🟥
// @match        https://aistudio.google.com/*
// @grant        GM_xmlhttpRequest
// @connect      127.0.0.1
// @run-at       document-idle
// @downloadURL  https://raw.githubusercontent.com/misha143/simple_timer/refs/heads/main/Tampermonkey/aistudio-max-tokens.user.js
// @updateURL    https://raw.githubusercontent.com/misha143/simple_timer/refs/heads/main/Tampermonkey/aistudio-max-tokens.user.js
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const MAX_VALUE = 1048576;
    const INTERVAL_MS = 2500;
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
     *  2. ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
     * ========================================================= */
    function createBtn(iconName, titleText) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mat-mdc-tooltip-trigger ms-button-borderless ms-button-icon ng-star-inserted';
        btn.title = titleText;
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
     *  3. ВНЕДРЕНИЕ КНОПОК СПРАВА ОТ COPY
     * ========================================================= */
    function injectActionButtons() {
        const actionStrips = document.querySelectorAll('.turn-action-strip');

        actionStrips.forEach(strip => {
            // Находим живую кнопку копирования в текущей полосе
            const copyBtn = strip.querySelector('.copy-turn-button') ||
                            strip.querySelector('button[aria-label="Copy"]');

            if (!copyBtn) return;

            let group = strip.querySelector('.my-custom-actions-group');

            // Если группа уже существует, но Angular сдвинул её влево — переносим обратно СПРАВА от Copy
            if (group) {
                if (copyBtn.nextElementSibling !== group) {
                    copyBtn.insertAdjacentElement('afterend', group);
                }
                return;
            }

            // Создаем новую группу кнопок
            group = document.createElement('div');
            group.className = 'my-custom-actions-group';
            group.style.display = 'inline-flex';
            group.style.alignItems = 'center';
            group.style.marginLeft = '4px';

            // --- КНОПКА 1: ПРИМЕНИТЬ ЗАМЕНЫ ---
            const rep = createBtn('send', 'Применить замены (search_replace.py)');
            const replaceBtn = rep.btn;
            const replaceSpan = rep.span;

            replaceBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                e.preventDefault();
                if (replaceBtn.disabled) return;

                // Находим актуальную живую кнопку Copy именно в этой панели
                const currentStrip = replaceBtn.closest('.turn-action-strip');
                const liveCopyBtn = currentStrip ? (currentStrip.querySelector('.copy-turn-button') || currentStrip.querySelector('button[aria-label="Copy"]')) : null;

                if (!liveCopyBtn) {
                    alert('Не удалось найти кнопку Copy!');
                    return;
                }

                // Кликаем по живой кнопке Copy
                liveCopyBtn.click();

                // Ждем и проверяем, чтобы в буфер попал именно ответ с SEARCH
                let text = '';
                for (let attempt = 0; attempt < 5; attempt++) {
                    await new Promise(r => setTimeout(r, 150));
                    try {
                        text = await navigator.clipboard.readText();
                        if (text && text.includes('<<<<<<< SEARCH')) break;
                    } catch (_) {}
                }

                if (!text || !text.includes('<<<<<<< SEARCH')) {
                    replaceSpan.textContent = '🟥';
                    replaceBtn.title = 'В буфере нет блоков SEARCH/REPLACE!';
                    alert('Не удалось скопировать блоки замен!\nУбедитесь, что в ответе модели есть <<<<<<< SEARCH.');
                    setTimeout(() => {
                        replaceSpan.textContent = 'send';
                        replaceBtn.title = 'Применить замены (search_replace.py)';
                    }, 4000);
                    return;
                }

                replaceBtn.disabled = true;
                replaceSpan.className = '';
                replaceSpan.textContent = '⏳';
                replaceBtn.title = 'Выполняются замены в файлах...';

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
                                    replaceBtn.title = (data.stdout || '') + '\n' + (data.error || 'Ошибки при замене');
                                }
                            } catch (_) {
                                replaceSpan.textContent = '🟥';
                            }
                        } else {
                            replaceSpan.textContent = '🟥';
                            replaceBtn.title = 'Ошибка сервера: ' + response.statusText;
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
                        alert('Сервер 127.0.0.1:8000 недоступен! Запущен ли server.py?');
                    }
                });
            });

            // --- КНОПКА 2: ЗАГРУЗКА НА BEGET ---
            const upl = createBtn('cloud_upload', 'Залить index.php на Beget');
            const uploadBtn = upl.btn;
            const uploadSpan = upl.span;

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

            // Всегда вставляем строго СПРАВА от кнопки Copy
            copyBtn.insertAdjacentElement('afterend', group);
        });
    }

    /* =========================================================
     *  4. ЗАПУСК И НАБЛЮДАТЕЛЬ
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