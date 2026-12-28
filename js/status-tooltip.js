(() => {
    'use strict';

    const tooltip = document.createElement('div');
    tooltip.id = 'blog-status-tooltip';
    tooltip.className = 'blog-status-tooltip';
    tooltip.setAttribute('role', 'tooltip');
    tooltip.hidden = true;
    const date = document.createElement('div');
    date.className = 'blog-status-tooltip__date';
    const value = document.createElement('div');
    value.className = 'blog-status-tooltip__value';
    const average = document.createElement('div');
    average.className = 'blog-status-tooltip__average';
    const range = document.createElement('div');
    range.className = 'blog-status-tooltip__range';
    const minimum = document.createElement('span');
    const maximum = document.createElement('span');
    range.append(minimum, maximum);
    tooltip.append(date, value, average, range);
    tooltip.setAttribute('aria-hidden', 'true');
    document.body.append(tooltip);
    let active = null;
    let hideTimer = null;
    let touchPointer = null;
    let touchHistory = null;
    let tapToggleBar = null;
    let touchMoved = false;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    function barAtPoint(history, clientX, clientY) {
        const bars = Array.from(history?.querySelectorAll?.('.blog-status__day') || []);
        if (!bars.length) return null;
        const rect = history.getBoundingClientRect();
        if (clientY < rect.top - 48 || clientY > rect.bottom + 48) return null;
        if (clientX <= rect.left) return bars[0];
        if (clientX >= rect.right) return bars[bars.length - 1];
        let nearest = bars[0];
        let bestDist = Infinity;
        for (const bar of bars) {
            const box = bar.getBoundingClientRect();
            if (clientX >= box.left && clientX <= box.right) return bar;
            const dist = Math.abs(clientX - (box.left + box.width / 2));
            if (dist < bestDist) { bestDist = dist; nearest = bar; }
        }
        return nearest;
    }

    function hide() {
        touchPointer = null;
        touchHistory = null;
        tapToggleBar = null;
        touchMoved = false;
        if (!active && (tooltip.hidden || tooltip.dataset.visible === 'false')) return;
        window.clearTimeout(hideTimer);
        active?.removeAttribute('aria-describedby');
        active?.classList?.remove('is-active');
        active = null;
        tooltip.dataset.visible = 'false';
        tooltip.setAttribute('aria-hidden', 'true');
        if (reducedMotion.matches) {
            tooltip.hidden = true;
        } else {
            hideTimer = window.setTimeout(() => {
                tooltip.hidden = true;
                hideTimer = null;
            }, 160);
        }
    }

    function show(bar) {
        if (!bar?.matches('.blog-status__day')) return;
        window.clearTimeout(hideTimer);
        hideTimer = null;
        const changed = active !== bar;
        if (changed) {
            active?.removeAttribute('aria-describedby');
            active?.classList?.remove('is-active');
        }
        active = bar;
        active.classList?.add('is-active');
        date.textContent = `${bar.dataset.statusDate} · UTC`;
        value.textContent = `当日可用率  ${bar.dataset.statusValue}`;
        average.textContent = `平均延迟  ${bar.dataset.statusAvgPing || '暂无数据'}`;
        minimum.textContent = `最低  ${bar.dataset.statusMinPing || '暂无数据'}`;
        maximum.textContent = `最高  ${bar.dataset.statusMaxPing || '暂无数据'}`;
        tooltip.dataset.state = bar.dataset.state;
        const wasHidden = tooltip.hidden;
        tooltip.hidden = false;
        // Commit the initial transparent state before the entry transition.
        if (wasHidden) void tooltip.offsetWidth;
        if (changed) tooltip.dataset.phase = tooltip.dataset.phase === 'a' ? 'b' : 'a';
        tooltip.dataset.visible = 'true';
        tooltip.setAttribute('aria-hidden', 'false');
        bar.setAttribute('aria-describedby', tooltip.id);
        const rect = bar.getBoundingClientRect();
        const width = tooltip.offsetWidth;
        const height = tooltip.offsetHeight;
        const left = Math.max(8, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 8));
        const top = rect.top >= height + 16 ? rect.top - height - 10 : rect.bottom + 10;
        tooltip.style.left = `${left}px`;
        tooltip.style.top = `${Math.max(8, Math.min(top, window.innerHeight - height - 8))}px`;
    }

    document.addEventListener('pointerover', event => {
        if (event.pointerType && event.pointerType !== 'mouse') return;
        show(event.target.closest?.('.blog-status__day'));
    });
    document.addEventListener('pointerout', event => {
        if (event.pointerType && event.pointerType !== 'mouse') return;
        if (event.target === active && !active.contains(event.relatedTarget)) hide();
    });
    document.addEventListener('pointerdown', event => {
        if (!event.pointerType || event.pointerType === 'mouse') return;
        const history = event.target?.closest?.('.blog-status__history');
        if (!history) {
            if (active && !tooltip.contains?.(event.target)) hide();
            return;
        }
        const bar = event.target.closest?.('.blog-status__day') || barAtPoint(history, event.clientX, event.clientY);
        if (!bar) return;
        touchPointer = event.pointerId;
        touchHistory = history;
        touchMoved = false;
        tapToggleBar = active === bar && tooltip.dataset.visible === 'true' ? bar : null;
        history.setPointerCapture?.(event.pointerId);
        if (!tapToggleBar) show(bar);
    });
    document.addEventListener('pointermove', event => {
        if (touchPointer === null || event.pointerId !== touchPointer || !touchHistory) return;
        const bar = barAtPoint(touchHistory, event.clientX, event.clientY);
        if (bar && bar !== active) {
            touchMoved = true;
            tapToggleBar = null;
            show(bar);
        }
    });
    const endTouch = event => {
        if (touchPointer !== null && event.pointerId === touchPointer) {
            const shouldToggleOff = event.type === 'pointerup' && !touchMoved && tapToggleBar && active === tapToggleBar;
            touchPointer = null;
            touchHistory = null;
            tapToggleBar = null;
            touchMoved = false;
            if (shouldToggleOff) hide();
        }
    };
    document.addEventListener('pointerup', endTouch);
    document.addEventListener('pointercancel', endTouch);
    document.addEventListener('focusin', event => show(event.target.closest?.('.blog-status__day')));
    document.addEventListener('focusout', event => { if (event.target === active) hide(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
    document.addEventListener('scroll', hide, { capture: true, passive: true });
    window.addEventListener('resize', hide, { passive: true });
    document.addEventListener('pjax:send', hide);
})();
