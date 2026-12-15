// ==UserScript==
// @name         AI Studio — Max Output Tokens + Quick Texts
// @namespace    https://gitlab.com/ТВОЙ_НИК/my-userscripts
// @version      1.2.1
// @description  Автоматически ставит максимальное значение в поле "Maximum output tokens" + быстрые тексты в промпт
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
    const OBSERVER_DEBOUNCE_MS = 250;

    // ====== БЫСТРЫЕ ТЕКСТЫ (заполни своими) ======
    const QUICK_TEXTS = [
        {
            label: 'Анал',
            short: 'Анал',          // сокращение (для подсказки/бейджа)
            text: `реализуй логику. в ответе пиши части, которые надо изменить как я тебе привожу пример в example. 

example:
<<<<<<< SEARCH
def calculate_total(price, tax):
    return price + tax
=======
def calculate_total(price: float, tax: float) -> float:
    if price < 0:
        raise ValueError("Цена не может быть отрицательной")
    return price + tax
>>>>>>> REPLACE`
        },
        {
            label: 'Найди критичные исправь блоками',
            short: 'крит блоки исправь',
            text: `Ппроверь и попробуй найти ИМЕННО КРИТИЧНЫЕ БАГИ, если найдешь КРИТИЧНЫЕ БАГИ то напиши блоки кода для исправления, стиль ответа как в example
((example:
<<<<<<< SEARCH
def calculate_total(price, tax):
    return price + tax
=======
def calculate_total(price: float, tax: float) -> float:
    if price < 0:
        raise ValueError("Цена не может быть отрицательной")
    return price + tax
>>>>>>> REPLACE
))
если КРИТИЧНЫХ БАГОВ НЕТ, то напиши что "с кодом всё ок"`
        },
        {
            label: 'diff пояснение # !!!',
            short: '# !!!',
            text: `напиши мне файл diff но внутри сделай комментарии к новым/измененным блокам начинай с # !!! ..., описывый логику для всего нового блока и над каждой новой строкой (или несколькими где уместно) краткое пояснение что она / они делают`
        },
        {
            label: 'Аналитик независимый всё верно?',
            short: 'проверка независ. аналитик, всё ли верно?',
            text: `Как независимый аналитик сделай проверку, всё ли верно было реализовано в прошлом ответе`
        }
    ];
    // ================================================

    // ---------- Max Output Tokens ----------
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

    // ---------- Быстрые тексты ----------
    const WRAPPER_ID = 'tm-quick-texts-wrapper';

    function getPromptTextarea() {
        return document.querySelector('textarea[formcontrolname="promptText"]');
    }

    function appendTextToPrompt(text) {
        const ta = getPromptTextarea();
        if (!ta) {
            console.warn('[Quick Texts] textarea не найдена');
            return;
        }

        // Для Angular — через нативный сеттер
        const setter = Object.getOwnPropertyDescriptor(
            window.HTMLTextAreaElement.prototype, 'value'
        ).set;

        const current = ta.value || '';
        // Добавляем с конца; при необходимости можно добавить разделитель:
        // const newValue = current + (current ? '\n' : '') + text;
        const newValue = current + text;

        setter.call(ta, newValue);
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        ta.dispatchEvent(new Event('change', { bubbles: true }));

        // Высоту НЕ трогаем — cdkTextareaAutosize сам пересчитает после input-события.

        ta.focus();
        // Курсор в конец
        try { ta.setSelectionRange(newValue.length, newValue.length); } catch (e) {}

        console.log('[Quick Texts] Добавлен текст:', text.slice(0, 40) + '...');
    }

    function buildMenu(abortController) {
        const wrapper = document.createElement('div');
        wrapper.id = WRAPPER_ID;
        wrapper.style.cssText = `
            position: relative;
            display: inline-flex;
            align-items: center;
            margin-right: 4px;
        `;

        // Кнопка-триггер
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('aria-label', 'Быстрые тексты');
        btn.title = 'Быстрые тексты';
        btn.style.cssText = `
            display: inline-flex;
            align-items: center;
            justify-content: center;
            height: 32px;
            padding: 0 8px;
            border: none;
            border-radius: 8px;
            background: transparent;
            color: inherit;
            cursor: pointer;
            font-size: 13px;
            gap: 4px;
        `;
        btn.innerHTML = `
            <span class="material-symbols-outlined notranslate" aria-hidden="true"
                  style="font-size:20px;line-height:1;">bolt</span>
            <span style="font-size:12px;">Быстро</span>
        `;
        btn.addEventListener('mouseenter', () => {
            btn.style.background = 'rgba(128,128,128,0.15)';
            openMenu();
        });
        btn.addEventListener('mouseleave', () => {
            btn.style.background = 'transparent';
        });
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleMenu();
        });

        // Выпадающий список (раскрывается ВВЕРХ)
        const menu = document.createElement('div');
        menu.style.cssText = `
            position: absolute;
            left: 0;
            bottom: 100%;
            margin-bottom: 6px;
            min-width: 240px;
            max-width: 360px;
            max-height: 320px;
            overflow-y: auto;
            background: #2a2a2a;
            color: #eee;
            border: 1px solid rgba(255,255,255,0.12);
            border-radius: 10px;
            box-shadow: 0 8px 24px rgba(0,0,0,0.45);
            padding: 6px;
            z-index: 99999;
            display: none;
            flex-direction: column;
            gap: 2px;
        `;

        QUICK_TEXTS.forEach((item, idx) => {
            const row = document.createElement('div');
            row.style.cssText = `
                display: flex;
                align-items: center;
                gap: 8px;
                padding: 8px 10px;
                border-radius: 8px;
                cursor: pointer;
                font-size: 13px;
                line-height: 1.2;
            `;
            row.addEventListener('mouseenter', () => {
                row.style.background = 'rgba(255,255,255,0.08)';
            });
            row.addEventListener('mouseleave', () => {
                row.style.background = 'transparent';
            });

            // Сокращение (бейдж)
            const badge = document.createElement('span');
            badge.textContent = item.short || `#${idx + 1}`;
            badge.title = item.short || '';
            badge.style.cssText = `
                flex: 0 0 auto;
                min-width: 28px;
                text-align: center;
                font-size: 11px;
                font-weight: 600;
                padding: 2px 6px;
                border-radius: 6px;
                background: rgba(138,180,248,0.22);
                color: #8ab4f8;
                border: 1px solid rgba(138,180,248,0.35);
            `;

            // Название
            const label = document.createElement('span');
            label.textContent = item.label || `Текст ${idx + 1}`;
            label.style.cssText = `
                flex: 1 1 auto;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            `;
            label.title = item.text || '';

            row.appendChild(badge);
            row.appendChild(label);

            row.addEventListener('click', (e) => {
                e.stopPropagation();
                appendTextToPrompt(item.text || '');
                closeMenu();
            });

            menu.appendChild(row);
        });

        // Логика открытия/закрытия с задержкой, чтобы можно было навести на меню
        let closeTimer = null;

        function openMenu() {
            if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
            menu.style.display = 'flex';
        }
        function closeMenu() {
            if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
            closeTimer = setTimeout(() => {
                menu.style.display = 'none';
            }, 180);
        }
        function toggleMenu() {
            if (menu.style.display === 'flex') closeMenu();
            else openMenu();
        }

        wrapper.addEventListener('mouseenter', openMenu);
        wrapper.addEventListener('mouseleave', closeMenu);

        // Закрытие по клику вне и по Esc — через AbortController,
        // чтобы слушатели снимались вместе с wrapper'ом.
        document.addEventListener('click', (e) => {
            if (!wrapper.contains(e.target)) closeMenu();
        }, { signal: abortController.signal });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closeMenu();
        }, { signal: abortController.signal });

        wrapper.appendChild(btn);
        wrapper.appendChild(menu);
        return wrapper;
    }

    let currentAbortController = null;

    function injectQuickTexts() {
        // Уже вставлено и живое в DOM — ничего не делаем
        if (document.getElementById(WRAPPER_ID)) return;

        // Если старый wrapper был удалён из DOM — абортим его слушатели
        if (currentAbortController) {
            currentAbortController.abort();
            currentAbortController = null;
        }

        // Ищем левый ряд кнопок (panel-controls-leading) в композере
        const leading = document.querySelector('.panel-controls-leading');
        if (!leading) return;

        currentAbortController = new AbortController();
        const wrapper = buildMenu(currentAbortController);
        leading.insertBefore(wrapper, leading.firstChild);
        console.log('[Quick Texts] Меню добавлено в панель композера');
    }

    // ---------- Запуск ----------
    setMaxTokens();
    setInterval(setMaxTokens, INTERVAL_MS);

    injectQuickTexts();
    setInterval(injectQuickTexts, INTERVAL_MS);

    // Debounced-обёртка для observer'а: AI Studio генерирует много мутаций
    // (стриминг ответов, тултипы и т.п.), поэтому не дёргаем DOM на каждую.
    let observerTimer = null;
    const observer = new MutationObserver(() => {
        if (observerTimer) return;
        observerTimer = setTimeout(() => {
            observerTimer = null;
            setMaxTokens();
            injectQuickTexts();
        }, OBSERVER_DEBOUNCE_MS);
    });
    observer.observe(document.body, { childList: true, subtree: true });
})();