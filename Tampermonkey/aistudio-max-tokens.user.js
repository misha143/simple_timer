// ==UserScript==
// @name         AI Studio — Max Tokens & Auto Replace & Beget Uploader
// @namespace    https://gitlab.com/ТВОЙ_НИК/my-userscripts
// @version      3.3.0
// @description  Автоматически ставит Max Tokens, добавляет кнопки замены и заливки на Beget справа от Copy со статусами 🟩/🟥
// @match        https://aistudio.google.com/*
// @grant        GM_xmlhttpRequest
// @connect      127.0.0.1
// @connect      localhost
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const MAX_VALUE = 1048576;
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

    function setEmojiState(btn, span, emoji, titleText, restoreIcon, restoreTitle, delayMs) {
        span.className = '';
        span.textContent = emoji;
        btn.title = titleText;

        if (delayMs > 0) {
            setTimeout(() => {
                span.className = 'material-symbols-outlined notranslate ms-button-icon-symbol';
                span.textContent = restoreIcon;
                btn.title = restoreTitle;
            }, delayMs);
        }
    }

    /* =========================================================
     *  3. ВНЕДРЕНИЕ КНОПОК СПРАВА ОТ COPY
     * ========================================================= */
    function injectActionButtons() {
        const actionStrips = document.querySelectorAll('.turn-action-strip');

        actionStrips.forEach(strip => {
            const copyBtn = strip.querySelector('button.copy-turn-button') ||
                            strip.querySelector('button[aria-label="Copy"]');

            if (!copyBtn) return;

            let replaceBtn = strip.querySelector('.my-replace-btn');
            let uploadBtn  = strip.querySelector('.my-upload-btn');

            // Если кнопки уже есть, но Angular сдвинул их влево — возвращаем их справа от Copy
            if (replaceBtn && uploadBtn) {
                if (copyBtn.nextElementSibling !== replaceBtn || replaceBtn.nextElementSibling !== uploadBtn) {
                    copyBtn.insertAdjacentElement('afterend', uploadBtn);
                    copyBtn.insertAdjacentElement('afterend', replaceBtn);
                }
                return;
            }

            // --- КНОПКА 1: ПРИМЕНИТЬ ЗАМЕНЫ (SEARCH & REPLACE) ---
            const rep = createActionButton('my-replace-btn', 'send', 'Применить замены (search_replace.py)');
            replaceBtn = rep.btn;
            const replaceSpan = rep.span;

            replaceBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                e.preventDefault();
                if (replaceBtn.disabled) return;

                const currentStrip = replaceBtn.closest('.turn-action-strip');
                const liveCopyBtn = currentStrip ? (
                    currentStrip.querySelector('button.copy-turn-button') ||
                    currentStrip.querySelector('button[aria-label="Copy"]')
                ) : null;

                if (!liveCopyBtn) {
                    alert('Кнопка Copy не найдена!');
                    return;
                }

                // 1. Нажимаем живую кнопку Copy (точно так же, как в рабочей v2.1.0)
                liveCopyBtn.click();
                await new Promise(r => setTimeout(r, 180));

                let text = '';
                try {
                    text = await navigator.clipboard.readText();
                } catch (err) {
                    console.error('[AI Studio Bridge] Ошибка чтения буфера:', err);
                    alert('Браузер заблокировал доступ к буферу обмена!\nНажмите на иконку замка/настроек слева от адресной строки и разрешите "Буфер обмена".');
                    return;
                }

                console.log('[AI Studio Bridge] Скопировано символов:', text ? text.length : 0);

                if (!text || !text.trim()) {
                    setEmojiState(replaceBtn, replaceSpan, '🟥', 'Буфер обмена пуст!', 'send', 'Применить замены (search_replace.py)', 3500);
                    alert('Буфер обмена пуст! Текст ответа не скопировался.');
                    return;
                }

                if (!text.includes('<<<<<<< SEARCH')) {
                    setEmojiState(replaceBtn, replaceSpan, '🟥', 'Нет блоков <<<<<<< SEARCH', 'send', 'Применить замены (search_replace.py)', 3500);
                    alert('В скопированном тексте не найдено блоков "<<<<<<< SEARCH".');
                    return;
                }

                // 2. Отправляем на сервер
                replaceBtn.disabled = true;
                setEmojiState(replaceBtn, replaceSpan, '⏳', 'Отправка на сервер...', 'send', 'Применить замены (search_replace.py)', 0);

                GM_xmlhttpRequest({
                    method: "POST",
                    url: API_REPLACE_URL,
                    headers: { "Content-Type": "application/json" },
                    data: JSON.stringify({ text: text }),
                    timeout: 35000,
                    onload: function (response) {
                        replaceBtn.disabled = false;
                        console.log('[AI Studio Bridge] Ответ /apply-replace:', response.status, response.responseText);

                        if (response.status === 200) {
                            try {
                                const data = JSON.parse(response.responseText);
                                if (data.success) {
                                    setEmojiState(replaceBtn, replaceSpan, '🟩', data.stdout || 'Все блоки успешно применены!', 'send', 'Применить замены (search_replace.py)', 4000);
                                } else {
                                    setEmojiState(replaceBtn, replaceSpan, '🟥', (data.stdout || '') + '\n' + (data.error || 'Ошибки при замене'), 'send', 'Применить замены (search_replace.py)', 5000);
                                }
                            } catch (parseErr) {
                                setEmojiState(replaceBtn, replaceSpan, '🟥', 'Неверный JSON от сервера', 'send', 'Применить замены (search_replace.py)', 4000);
                            }
                        } else {
                            setEmojiState(replaceBtn, replaceSpan, '🟥', `Ошибка сервера HTTP ${response.status}`, 'send', 'Применить замены (search_replace.py)', 4000);
                        }
                    },
                    onerror: function (err) {
                        replaceBtn.disabled = false;
                        console.error('[AI Studio Bridge] Ошибка сети /apply-replace:', err);
                        setEmojiState(replaceBtn, replaceSpan, '🟥', 'Нет связи с сервером 127.0.0.1:8000', 'send', 'Применить замены (search_replace.py)', 4000);
                        alert('Не удалось связаться с сервером 127.0.0.1:8000!\nПроверьте, запущен ли server.py.');
                    },
                    ontimeout: function () {
                        replaceBtn.disabled = false;
                        setEmojiState(replaceBtn, replaceSpan, '🟥', 'Таймаут запроса', 'send', 'Применить замены (search_replace.py)', 4000);
                    }
                });
            });

            // --- КНОПКА 2: ЗАГРУЗИТЬ НА BEGET ---
            const upl = createActionButton('my-upload-btn', 'cloud_upload', 'Залить index.php на Beget');
            uploadBtn = upl.btn;
            const uploadSpan = upl.span;

            uploadBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                e.preventDefault();
                if (uploadBtn.disabled) return;

                uploadBtn.disabled = true;
                setEmojiState(uploadBtn, uploadSpan, '⏳', 'Загрузка через Playwright на Beget...', 'cloud_upload', 'Залить index.php на Beget', 0);

                GM_xmlhttpRequest({
                    method: "POST",
                    url: API_UPLOAD_URL,
                    headers: { "Content-Type": "application/json" },
                    data: JSON.stringify({}),
                    timeout: 95000,
                    onload: function (response) {
                        uploadBtn.disabled = false;
                        console.log('[AI Studio Bridge] Ответ /upload-beget:', response.status, response.responseText);

                        if (response.status === 200) {
                            try {
                                const data = JSON.parse(response.responseText);
                                if (data.success) {
                                    setEmojiState(uploadBtn, uploadSpan, '🟩', data.stdout || 'Файл успешно загружен на Beget!', 'cloud_upload', 'Залить index.php на Beget', 4000);
                                } else {
                                    setEmojiState(uploadBtn, uploadSpan, '🟥', (data.stdout || '') + '\n' + (data.error || 'Ошибка загрузки'), 'cloud_upload', 'Залить index.php на Beget', 5000);
                                }
                            } catch (_) {
                                setEmojiState(uploadBtn, uploadSpan, '🟥', 'Неверный JSON от сервера', 'cloud_upload', 'Залить index.php на Beget', 4000);
                            }
                        } else {
                            setEmojiState(uploadBtn, uploadSpan, '🟥', `Ошибка HTTP ${response.status}`, 'cloud_upload', 'Залить index.php на Beget', 4000);
                        }
                    },
                    onerror: function (err) {
                        uploadBtn.disabled = false;
                        console.error('[AI Studio Bridge] Ошибка сети /upload-beget:', err);
                        setEmojiState(uploadBtn, uploadSpan, '🟥', 'Нет связи с сервером 127.0.0.1:8000', 'cloud_upload', 'Залить index.php на Beget', 4000);
                        alert('Не удалось связаться с сервером 127.0.0.1:8000!');
                    },
                    ontimeout: function () {
                        uploadBtn.disabled = false;
                        setEmojiState(uploadBtn, uploadSpan, '🟥', 'Таймаут загрузки', 'cloud_upload', 'Залить index.php на Beget', 4000);
                    }
                });
            });

            // Вставляем строго СПРАВА от Copy
            copyBtn.insertAdjacentElement('afterend', uploadBtn);
            copyBtn.insertAdjacentElement('afterend', replaceBtn);
        });
    }

    /* =========================================================
     *  4. ЗАПУСК С ЗАЩИТОЙ ОТ ПЕРЕГРУЗКИ (DEBOUNCE)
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

    safeRun();
    setInterval(safeRun, 3000);

    const observer = new MutationObserver(() => scheduleRun());
    observer.observe(document.body, { childList: true, subtree: true });
})();