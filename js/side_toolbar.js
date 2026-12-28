import { onPageReady, prefersReducedMotion } from './lib/lifecycle.js?v=7101918e85';
import { readStorage, writeStorage } from './lib/storage.js?v=3545997d60';

const STORAGE_KEY = 'szoxidy-toolbar-side';
const toolbars = new WeakMap();
let side = readStorage(STORAGE_KEY) === 'left' ? 'left' : 'right';
let tooltipEl = null;
let tooltipTarget = null;
let restoreTooltipTitle = null;

const supportsDesktopTooltip = () => Boolean(window.matchMedia?.('(hover: hover) and (pointer: fine)').matches);

const hideToolbarTooltip = () => {
    if (tooltipEl) tooltipEl.dataset.visible = 'false';
    restoreTooltipTitle?.();
    restoreTooltipTitle = null;
    tooltipTarget = null;
};

const showToolbarTooltip = (toolbar, button) => {
    if (!document.body || !button) return;
    const text = (button.getAttribute('title') || button.getAttribute('aria-label') || '').trim();
    if (!text) return;
    if (tooltipTarget === button && tooltipEl?.textContent === text && tooltipEl.dataset.visible === 'true') return;
    hideToolbarTooltip();
    if (!tooltipEl) {
        tooltipEl = document.createElement('div');
        tooltipEl.id = 'rightside-tooltip';
        tooltipEl.className = 'rightside-tooltip';
        tooltipEl.setAttribute('role', 'tooltip');
        document.body.appendChild(tooltipEl);
        window.addEventListener('scroll', hideToolbarTooltip, { passive: true });
        window.addEventListener('resize', hideToolbarTooltip, { passive: true });
        document.addEventListener('pjax:send', hideToolbarTooltip);
        document.addEventListener('keydown', event => { if (event.key === 'Escape') hideToolbarTooltip(); });
    }
    tooltipTarget = button;
    const originalTitle = button.hasAttribute('title') ? button.getAttribute('title') : null;
    const addedAriaLabel = originalTitle !== null && !button.hasAttribute('aria-label') && !button.textContent?.trim();
    const previousDescription = button.getAttribute('aria-describedby');
    if (originalTitle !== null) button.removeAttribute('title');
    if (addedAriaLabel) button.setAttribute('aria-label', text);
    button.setAttribute('aria-describedby', [previousDescription, tooltipEl.id].filter(Boolean).join(' '));
    restoreTooltipTitle = () => {
        if (originalTitle !== null && !button.hasAttribute('title')) button.setAttribute('title', originalTitle);
        if (addedAriaLabel) button.removeAttribute('aria-label');
        if (previousDescription === null) button.removeAttribute('aria-describedby');
        else button.setAttribute('aria-describedby', previousDescription);
    };
    tooltipEl.textContent = text;
    const onLeft = toolbar.classList.contains('toolbar-on-left');
    tooltipEl.dataset.side = onLeft ? 'right' : 'left';
    tooltipEl.dataset.visible = 'false';
    const rect = button.getBoundingClientRect();
    const width = tooltipEl.offsetWidth || 64;
    const height = tooltipEl.offsetHeight || 28;
    const left = onLeft
        ? Math.min(rect.right + 10, Math.max(8, window.innerWidth - width - 8))
        : Math.max(8, rect.left - width - 10);
    tooltipEl.style.left = `${left}px`;
    tooltipEl.style.top = `${Math.max(8, Math.min(rect.top + (rect.height - height) / 2, window.innerHeight - height - 8))}px`;
    void tooltipEl.offsetWidth;
    tooltipEl.dataset.visible = 'true';
};

const updateSwitcher = toolbar => {
    toolbar.classList.toggle('toolbar-on-left', side === 'left');
    const switcher = toolbar.querySelector('#toolbar-switch-side');
    if (!switcher) return;
    const label = side === 'left' ? '移至右侧' : '移至左侧';
    switcher.title = label;
    switcher.setAttribute('aria-label', label);
    switcher.firstElementChild.className = `fa-solid fa-caret-${side === 'left' ? 'right' : 'left'}`;
};

const changeSide = toolbar => {
    side = side === 'left' ? 'right' : 'left';
    updateSwitcher(toolbar);
    writeStorage(STORAGE_KEY, side);
};

const bindToolbarEvents = (toolbar, state) => {
    // The outer toolbar survives PJAX; resolve its replacement children per click.
    toolbar.addEventListener('pointerover', event => {
        if (!supportsDesktopTooltip() || (event.pointerType && event.pointerType !== 'mouse')) return;
        const item = event.target?.closest?.('button, a');
        if (item && toolbar.contains(item)) showToolbarTooltip(toolbar, item);
    });
    toolbar.addEventListener('pointerout', event => {
        if (tooltipTarget && !tooltipTarget.contains?.(event.relatedTarget)) hideToolbarTooltip();
    });
    toolbar.addEventListener('focusin', event => {
        const item = event.target?.closest?.('button, a');
        if (item && toolbar.contains(item) && item.matches?.(':focus-visible')) showToolbarTooltip(toolbar, item);
    });
    toolbar.addEventListener('focusout', event => {
        if (tooltipTarget && !tooltipTarget.contains?.(event.relatedTarget)) hideToolbarTooltip();
    });
    toolbar.addEventListener('click', event => {
        hideToolbarTooltip();
        if (event.target.closest('#rightside-config')) {
            const settings = toolbar.querySelector('#rightside-config-hide');
            const settingsButton = toolbar.querySelector('#rightside-config');
            if (!settings || !settingsButton) return;
            event.stopImmediatePropagation();

            const fromHeight = settings.getBoundingClientRect().height;
            const fromOpacity = Number(getComputedStyle(settings).opacity);
            state.animation?.cancel();
            state.animation = null;
            state.expanded = !state.expanded;
            settings.inert = !state.expanded;
            settingsButton.setAttribute('aria-expanded', String(state.expanded));

            const height = state.expanded ? settings.scrollHeight : 0;
            settings.style.height = state.expanded ? 'auto' : '0px';
            settings.style.opacity = state.expanded ? '1' : '0';
            if (prefersReducedMotion()) return;

            state.animation = settings.animate([
                { height: `${fromHeight}px`, opacity: fromOpacity },
                { height: `${height}px`, opacity: state.expanded ? 1 : 0 }
            ], {
                duration: 260,
                easing: 'cubic-bezier(.22,1,.36,1)'
            });
            return;
        }

        if (!event.target.closest('#toolbar-switch-side') || toolbar.classList.contains('side-switching')) return;
        if (prefersReducedMotion()) {
            changeSide(toolbar);
            return;
        }

        // Change the anchored side only after fading out; never travel across the page.
        toolbar.classList.add('side-switching');
        window.setTimeout(() => {
            changeSide(toolbar);
            toolbar.classList.remove('side-switching');
        }, 300);
    }, { capture: true });
};

export function initSideToolbar() {
    const toolbar = document.getElementById('rightside');
    const top = document.getElementById('go-up');
    if (!toolbar || !top) return;

    let state = toolbars.get(toolbar);
    if (!state) {
        state = { settings: null, expanded: false, animation: null };
        toolbars.set(toolbar, state);
        toolbar.classList.add('side-switchable');
        bindToolbarEvents(toolbar, state);
    }

    const settings = toolbar.querySelector('#rightside-config-hide');
    const settingsButton = toolbar.querySelector('#rightside-config');
    if (settings !== state.settings) {
        state.animation?.cancel();
        state.animation = null;
        state.settings = settings;
        state.expanded = false;
        if (settings) {
            settings.inert = true;
            settings.style.height = '0px';
            settings.style.opacity = '0';
        }
    }
    if (settings && settingsButton) {
        settingsButton.setAttribute('aria-expanded', String(state.expanded));
        settingsButton.setAttribute('aria-controls', settings.id);
    }

    if (!toolbar.querySelector('#toolbar-switch-side')) {
        const switcher = document.createElement('button');
        switcher.type = 'button';
        switcher.id = 'toolbar-switch-side';
        switcher.innerHTML = '<i class="fa-solid fa-caret-left" aria-hidden="true"></i>';
        top.before(switcher);
    }
    updateSwitcher(toolbar);
}

onPageReady(initSideToolbar);
