// ==UserScript==
// @name         AI Studio — Max Tokens & Auto Search/Replace
// @namespace    https://gitlab.com/ТВОЙ_НИК/my-userscripts
// @version      2.1.0
// @description  Автоматически ставит Max Output Tokens и добавляет кнопку отправки ответа в локальный search_replace.py со статусом 🟩/🟥
// @match        https://aistudio.google.com/*
// @grant        GM_xmlhttpRequest
// @connect      127.0.0.1
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const MAX_VALUE = 1048576;
    const INTERVAL_MS = 3000;
    const LOCAL_SERVER_URL = 'http://127.0.0.1:8000/apply-replace';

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
     *  2. КНОПКА ОТПРАВКИ И ОТОБРАЖЕНИЯ СТАТУСА (🟩 / 🟥)
     * ========================================================= */
    function injectSendButtons() {
        const actionStrips = document.querySelectorAll('.turn-action-strip');

        actionStrips.forEach(strip => {
            if (strip.querySelector('.my-search-replace-btn')) return;

            const copyBtn = strip.querySelector('.copy-turn-button') ||
                            strip.querySelector('button[aria-label="Copy"]');
            if (!copyBtn) return;

            const sendBtn = document.createElement('button');
            sendBtn.type = 'button';
            sendBtn.className = 'mat-mdc-tooltip-trigger ms-button-borderless ms-button-icon ng-star-inserted my-search-replace-btn';
            sendBtn.setAttribute('aria-label', 'Применить замены локально');
            sendBtn.title = 'Отправить в search_replace.py';
            sendBtn.style.cursor = 'pointer';
            sendBtn.style.display = 'inline-flex';
            sendBtn.style.alignItems = 'center';
            sendBtn.style.justifyContent = 'center';
            sendBtn.style.minWidth = '32px';

            const contentSpan = document.createElement('span');
            contentSpan.className = 'material-symbols-outlined notranslate ms-button-icon-symbol';
            contentSpan.textContent = 'send';
            contentSpan.style.fontSize = '20px';
            sendBtn.appendChild(contentSpan);

            sendBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                e.preventDefault();

                if (sendBtn.disabled) return;

                // 1. Копируем ответ модели штатной кнопкой
                copyBtn.click();
                await new Promise(r => setTimeout(r, 120));

                try {
                    const text = await navigator.clipboard.readText();
                    if (!text || !text.trim()) {
                        alert('Буфер обмена пуст!');
                        return;
                    }

                    // Состояние: ожидание ответа
                    sendBtn.disabled = true;
                    contentSpan.className = '';
                    contentSpan.textContent = '⏳';
                    sendBtn.title = 'Выполняется замена...';

                    // 2. Отправка на FastAPI сервер
                    GM_xmlhttpRequest({
                        method: "POST",
                        url: LOCAL_SERVER_URL,
                        headers: { "Content-Type": "application/json" },
                        data: JSON.stringify({ text: text }),
                        onload: function (response) {
                            sendBtn.disabled = false;

                            if (response.status === 200) {
                                try {
                                    const data = JSON.parse(response.responseText);

                                    if (data.success) {
                                        // ВСЕ БЛОКИ ПРИМЕНЕНЫ (🟩)
                                        contentSpan.textContent = '🟩';
                                        sendBtn.title = data.stdout || 'Все блоки успешно применены!';

                                        setTimeout(() => {
                                            contentSpan.className = 'material-symbols-outlined notranslate ms-button-icon-symbol';
                                            contentSpan.textContent = 'send';
                                            sendBtn.title = 'Отправить в search_replace.py';
                                        }, 3500);
                                    } else {
                                        // ЕСТЬ ОШИБКИ ИЛИ БЛОК НЕ НАЙДЕН (🟥)
                                        contentSpan.textContent = '🟥';
                                        sendBtn.title = data.stdout || 'Есть непримененные блоки! Проверьте _error_replace.txt';

                                        setTimeout(() => {
                                            contentSpan.className = 'material-symbols-outlined notranslate ms-button-icon-symbol';
                                            contentSpan.textContent = 'send';
                                            sendBtn.title = 'Отправить в search_replace.py';
                                        }, 5000);
                                    }
                                } catch (parseErr) {
                                    contentSpan.textContent = '🟥';
                                    sendBtn.title = 'Ошибка разбора ответа сервера';
                                }
                            } else {
                                contentSpan.textContent = '🟥';
                                sendBtn.title = 'Ошибка сервера: ' + response.statusText;
                                alert('Ошибка сервера:\n' + response.responseText);
                            }
                        },
                        onerror: function () {
                            sendBtn.disabled = false;
                            contentSpan.className = 'material-symbols-outlined notranslate ms-button-icon-symbol';
                            contentSpan.textContent = 'send';
                            sendBtn.title = 'Отправить в search_replace.py';
                            alert('Не удалось подключиться к серверу 127.0.0.1:8000.\nУбедитесь, что python server.py запущен!');
                        }
                    });

                } catch (err) {
                    sendBtn.disabled = false;
                    contentSpan.className = 'material-symbols-outlined notranslate ms-button-icon-symbol';
                    contentSpan.textContent = 'send';
                    alert('Ошибка чтения буфера: ' + err.message);
                }
            });

            // Вставляем кнопку сразу за Copy
            copyBtn.insertAdjacentElement('afterend', sendBtn);
        });
    }

    /* =========================================================
     *  3. ЦИКЛ ОБНОВЛЕНИЯ
     * ========================================================= */
    function run() {
        setMaxTokens();
        injectSendButtons();
    }

    run();
    setInterval(run, INTERVAL_MS);

    const observer = new MutationObserver(() => run());
    observer.observe(document.body, { childList: true, subtree: true });
})();