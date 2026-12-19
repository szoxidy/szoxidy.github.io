const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const running = new WeakMap();
const sidebarObservers = new WeakSet();
const ease = 'cubic-bezier(.22,1,.36,1)';

export function animatePanel(panel, expanded, { heightOnly = false } = {}) {
    const from = { height: panel.hidden ? '0px' : `${panel.getBoundingClientRect().height}px` };
    if (!heightOnly) from.opacity = panel.hidden ? 0 : Number(getComputedStyle(panel).opacity);
    const previous = running.get(panel);
    previous?.cancel();
    panel.hidden = false;
    panel.inert = !expanded;
    if (reducedMotion.matches) {
        running.delete(panel);
        panel.style.removeProperty('overflow');
        panel.hidden = !heightOnly && !expanded;
        return Promise.resolve();
    }
    const to = { height: expanded ? `${panel.scrollHeight}px` : '0px' };
    const frames = [from];
    if (heightOnly) {
        // Match the 260ms caret, then hold the exact layout for the final frame.
        from.easing = 'cubic-bezier(.4, 0, .2, 1)';
        frames.push({ ...to, offset: 260 / 280 });
    } else {
        to.opacity = expanded ? 1 : 0;
        panel.style.overflow = 'clip';
    }
    frames.push(to);
    const animation = panel.animate(frames, {
        duration: 280, easing: heightOnly ? 'linear' : ease, fill: 'both'
    });
    running.set(panel, animation);
    return animation.finished.then(() => {
        if (running.get(panel) !== animation) return;
        running.delete(panel);
        panel.hidden = !heightOnly && !expanded;
        animation.cancel();
        panel.style.removeProperty('overflow');
    }, () => {});
}

function enhanceDisclosures() {
    document.querySelectorAll('details.article-history:not([data-ui-disclosure])').forEach(details => {
        const summary = details.querySelector(':scope > summary');
        if (!summary) return;
        details.dataset.uiDisclosure = 'true';
        const panel = document.createElement('div');
        panel.className = 'ui-disclosure-panel';
        while (summary.nextSibling) panel.appendChild(summary.nextSibling);
        details.appendChild(panel);
        let expanded = details.open;
        panel.hidden = !expanded;
        summary.addEventListener('click', event => {
            if (event.target.closest('a,button,input')) return;
            event.preventDefault();
            expanded = !expanded;
            details.open = true;
            animatePanel(panel, expanded).then(() => {
                if (!expanded && panel.hidden) details.open = false;
            });
        });
    });
}

function enhanceDividers() {
    document.querySelectorAll('#article-container hr').forEach(hr => {
        if (hr.parentElement.classList.contains('article-divider')) return;
        const divider = document.createElement('div');
        divider.className = 'article-divider';
        const scissors = document.createElement('span');
        scissors.className = 'article-divider-scissors fas fa-scissors';
        scissors.setAttribute('aria-hidden', 'true');
        hr.before(divider);
        divider.append(hr, scissors);
        let moving = false;
        scissors.addEventListener('pointerenter', event => {
            if (event.pointerType !== 'mouse' || moving || reducedMotion.matches) return;
            moving = true;
            divider.classList.toggle('scissors-at-end');
        });
        scissors.addEventListener('transitionend', event => {
            if (event.propertyName === 'left') moving = false;
        });
    });
}

function enhancePage() {
    document.querySelectorAll('#pagination.pagination-text a').forEach(link => { link.draggable = false; });
    enhanceDisclosures();
    enhanceDividers();
    syncSidebarAccessibility();
}

function syncSidebarAccessibility() {
    const sidebar = document.getElementById?.('sidebar-menus');
    if (!sidebar) return;
    const sync = () => { sidebar.inert = !sidebar.classList.contains('open'); };
    sync();
    if (sidebarObservers.has(sidebar) || typeof MutationObserver !== 'function') return;
    const observer = new MutationObserver(sync);
    observer.observe(sidebar, { attributes: true, attributeFilter: ['class'] });
    sidebarObservers.add(sidebar);
}

// Measure the current frame before Butterfly toggles .hide on the bubbling click.
document.addEventListener('click', event => {
    const group = event.target.closest('#sidebar-menus .site-page.group');
    if (group) animatePanel(group.nextElementSibling, group.classList.contains('hide'), { heightOnly: true });
}, true);

// Delegation also covers images added by PJAX, comments and the lightbox.
document.addEventListener('dragstart', event => {
    if (event.target.closest?.('img')) event.preventDefault();
});

document.addEventListener('pjax:complete', enhancePage);
enhancePage();
