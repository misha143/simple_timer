// @ version НЕ НАДО ОБНОВЛЯТЬ 3.1.0 оставь

// ==UserScript==
// @name         AI Studio — Max Tokens & Auto Replace & Beget Uploader
// @namespace    https://gitlab.com/ТВОЙ_НИК/my-userscripts
// @version      3.1.0
// @description  Автоматически ставит Max Tokens, надежно добавляет кнопки справа от Copy со статусами 🟩/🟥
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
    const API_REPLACE_URL = 'http://127.0.0.1:8000/apply-replace';
    const API_UPLOAD_URL  = 'http://127.0.0.1:8000/upload-beget';

    // Буфер для надежного перехвата текста ответа
    let capturedResponseText = '';

    // Перехватываем запись в буфер напрямую из страницы
    try {
        const win = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
        if (win.navigator && win.navigator.clipboard) {
            const origWrite = win.navigator.clipboard.writeText.bind(win.navigator.clipboard);
            win.navigator.clipboard.writeText = async function(text) {
                capturedResponseText = text;
                return origWrite(text);
            };
        }
    } catch (_) {}

    document.addEventListener('copy', (e) => {
        try {
            const txt = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
            if (txt) capturedResponseText = txt;
        } catch (_) {}
    }, true);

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
     *  2. СОЗДАНИЕ КНОПОК
     * ========================================================= */
    function createActionButton(className, iconName, titleText) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `mat-mdc-tooltip-trigger ms-button-borderless ms-button-icon ng-star-inserted ${className}`;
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
            const copyBtn = strip.querySelector('.copy-turn-button') ||
                            strip.querySelector('button[aria-label="Copy"]');

            if (!copyBtn) return;

            let replaceBtn = strip.querySelector('.my-replace-btn');
            let uploadBtn  = strip.querySelector('.my-upload-btn');

            // Если кнопки уже есть, но сместились — переставляем их строго ЗА copyBtn
            if (replaceBtn && uploadBtn) {
                if (copyBtn.nextElementSibling !== replaceBtn) {
                    copyBtn.insertAdjacentElement('afterend', uploadBtn);
                    copyBtn.insertAdjacentElement('afterend', replaceBtn);
                }
                return;
            }

            // Создаем кнопку 1: Замена
            const rep = createActionButton('my-replace-btn', 'send', 'Применить замены (search_replace.py)');
            replaceBtn = rep.btn;
            const replaceSpan = rep.span;

            replaceBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                e.preventDefault();
                if (replaceBtn.disabled) return;

                const currentStrip = replaceBtn.closest('.turn-action-strip');
                const liveCopyBtn = currentStrip ? (currentStrip.querySelector('.copy-turn-button') || currentStrip.querySelector('button[aria-label="Copy"]')) : null;

                if (!liveCopyBtn) {
                    alert('Кнопка Copy не найдена!');
                    return;
                }

                // Кликаем по настоящей кнопке Copy
                capturedResponseText = '';
                liveCopyBtn.click();

                // Ожидаем перехват текста
                let text = '';
                for (let i = 0; i < 6; i++) {
                    await new Promise(r => setTimeout(r, 100));
                    if (capturedResponseText && capturedResponseText.includes('<<<<<<< SEARCH')) {
                        text = capturedResponseText;
                        break;
                    }
                    try {
                        const cb = await navigator.clipboard.readText();
                        if (cb && cb.includes('<<<<<<< SEARCH')) {
                            text = cb;
                            break;
                        }
                    } catch (_) {}
                }

                if (!text || !text.includes('<<<<<<< SEARCH')) {
                    replaceSpan.textContent = '🟥';
                    replaceBtn.title = 'В ответе не найдены блоки <<<<<<< SEARCH!';
                    alert('Не удалось скопировать блоки замен! Убедитесь, что в ответе есть <<<<<<< SEARCH.');
                    setTimeout(() => {
                        replaceSpan.textContent = 'send';
                        replaceBtn.title = 'Применить замены (search_replace.py)';
                    }, 3500);
                    return;
                }

                // Визуальный индикатор работы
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
                        alert('Сервер 127.0.0.1:8000 недоступен!');
                    }
                });
            });

            // Создаем кнопку 2: Загрузка на Beget
            const upl = createActionButton('my-upload-btn', 'cloud_upload', 'Залить index.php на Beget');
            uploadBtn = upl.btn;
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

            // Вставляем строго СПРАВА от Copy
            copyBtn.insertAdjacentElement('afterend', uploadBtn);
            copyBtn.insertAdjacentElement('afterend', replaceBtn);
        });
    }

    /* =========================================================
     *  4. ЗАПУСК С ЗАЩИТОЙ ОТ ЗАВИСАНИЙ (DEBOUNCE)
     * ========================================================= */
    let timer = null;
    function safeRun() {
        setMaxTokens();
        injectActionButtons();
    }

    function scheduleRun() {
        if (timer) return;
        timer = setTimeout(() => {
            timer = null;
            safeRun();
        }, 300);
    }

    // Первый запуск и интервал
    safeRun();
    setInterval(safeRun, 3000);

    // Наблюдатель вызывает функцию плавно, без бесконечных петель
    const observer = new MutationObserver(() => scheduleRun());
    observer.observe(document.body, { childList: true, subtree: true });
})();