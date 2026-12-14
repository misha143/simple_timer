// ==UserScript==
// @name         AI Studio — Max Output Tokens
// @namespace    https://gitlab.com/ТВОЙ_НИК/my-userscripts
// @version      1.1.0
// @description  Автоматически ставит максимальное значение в поле "Maximum output tokens" на aistudio.google.com
// @match        https://aistudio.google.com/*
// @downloadURL  https://raw.githubusercontent.com/misha143/simple_timer/refs/heads/main/Tampermonkey/aistudio-max-tokens.user.js
// @updateURL    https://raw.githubusercontent.com/misha143/simple_timer/refs/heads/main/Tampermonkey/aistudio-max-tokens.user.js
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    const MAX_VALUE = 1048576; // максимум из атрибута max
    const INTERVAL_MS = 4000;  // проверка раз в 4 секунды

    function setMaxTokens() {
        const input = document.querySelector('input[name="maxOutputTokens"]');
        if (!input) return;

        const max = Number(input.getAttribute('max')) || MAX_VALUE;
        const current = Number(input.value);

        // Если пусто или меньше максимума — ставим максимум
        if (!current || current < max) {
            // Для Angular-приложений важно вызвать события ввода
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

    // Первый запуск после загрузки страницы
    setMaxTokens();

    // Периодическая проверка
    setInterval(setMaxTokens, INTERVAL_MS);

    // На случай SPA-навигации (Angular меняет DOM без перезагрузки)
    const observer = new MutationObserver(() => setMaxTokens());
    observer.observe(document.body, { childList: true, subtree: true });
})();