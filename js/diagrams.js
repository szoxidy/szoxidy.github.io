// Lazy-loaded, cacheable runtime for Mermaid diagrams and Chart.js charts.
// Only loaded on pages whose rendered article contains .mermaid-wrap or .chartjs-container.

let renderSeq = 0;
const activeBlobUrls = new Set();
const activeObservers = new Set();

const ZOOM_DARK_COLORS = {
    isDark: true,
    paper: '#172026',
    nodeBg: '#22313a',
    accentBg: '#27464e',
    warmBg: '#463a29',
    stroke: '#364d56',
    line: '#84c4cb',
    ink: '#e3eeed'
};

const ZOOM_ICON_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/><path d="M11 8v6"/><path d="M8 11h6"/></svg>';

// SVGs exported to the image viewer cannot read the page's stylesheets.
const SVG_ANIM_KEYFRAMES = [
    '@keyframes dgInk{from{opacity:.5}to{opacity:1}}',
    '@keyframes dgTrace{from{stroke-dashoffset:var(--dg-length)}to{stroke-dashoffset:0}}',
    '@media (prefers-reduced-motion:reduce){.dg-anim{animation:none!important}}'
].join('');

const SVG_NS = 'http://www.w3.org/2000/svg';
const diagramFont = 'system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';

// The three accents mark parallel paths, not successive stages of the same path.
const tracks = {
    light: [
        ['#e1f3ef', '#389987', '#126558'],
        ['#e8effe', '#6688cf', '#335b9b'],
        ['#fcebdc', '#c78648', '#894822']
    ],
    dark: [
        ['#173832', '#49ab93', '#98e3cb'],
        ['#202f4b', '#7497df', '#b0caff'],
        ['#3d3028', '#d69259', '#ffc58d']
    ]
};

function ink(element, delay, duration = 190) {
    if (!element) return;
    element.classList.add('dg-anim');
    element.style.animation = `dgInk ${duration}ms ease-out ${delay}ms backwards`;
}

function trace(edge, delay, duration) {
    const path = edge.querySelector('path:not(.marker), line');
    const dashed = path?.hasAttribute('stroke-dasharray') || /dotted|dashed/.test(edge.getAttribute('class'));
    const length = !dashed && path?.getTotalLength?.();
    if (!length) {
        ink(edge, delay, duration);
        return;
    }
    const len = Math.ceil(length);
    path.classList.add('dg-anim');
    path.style.setProperty('--dg-length', len);
    path.style.strokeDasharray = String(len);
    path.style.animation = `dgTrace ${duration}ms ease-out ${delay}ms backwards`;
    ink(edge.querySelector('.marker, .arrowhead'), delay + duration * .65, 110);
}

// Use Mermaid's graph links. DOM order groups all nodes, then all arrows.
function planFlow(svg, colors) {
    const nodes = [...svg.querySelectorAll('.nodes > .node')];
    const links = [...svg.querySelectorAll('.edgePaths > .edge, .edgePaths > .transition')].map(el => {
        const [from, to] = (el.dataset.ast || '').slice(2).replace(/#\d+$/, '').split('>');
        return { el, from, to };
    });
    const parents = new Map(nodes.map(n => [n.dataset.id, []]));
    for (const { from, to } of links) parents.get(to)?.push(from);
    const levels = new Map();
    const level = id => {
        if (levels.has(id)) return levels.get(id);
        levels.set(id, 0); // A loop closes an existing path.
        const inputs = parents.get(id) || [];
        const rank = inputs.length ? 1 + Math.max(...inputs.map(level)) : 0;
        levels.set(id, rank);
        return rank;
    };
    const last = Math.max(1, ...nodes.map(n => level(n.dataset.id)));
    const step = Math.min(150, 460 / last);
    const palette = tracks[colors.isDark ? 'dark' : 'light'];
    const clusters = [...svg.querySelectorAll('.clusters > .cluster')];
    const lanes = clusters.map((group, i) => {
        const rect = group.querySelector('rect');
        const label = group.querySelector('text');
        const [fill, stroke, title] = palette[i % palette.length];
        if (rect) {
            rect.setAttribute('rx', 11);
            rect.setAttribute('stroke', 'none');
            rect.setAttribute('fill', colors.isDark ? '#1d2a35' : '#f0f4f7');
        }
        if (label) {
            label.setAttribute('fill', title);
            label.style.fontWeight = '650';
            label.style.letterSpacing = '.07em';
        }
        return { rect, fill, stroke, title };
    });
    for (const node of nodes) {
        const id = node.dataset.id;
        const rank = level(id);
        const origin = node.transform?.baseVal?.consolidate()?.matrix;
        const lane = origin && lanes.find(({ rect }) => rect && origin.e > rect.x.baseVal.value &&
            origin.e < rect.x.baseVal.value + rect.width.baseVal.value && origin.f > rect.y.baseVal.value &&
            origin.f < rect.y.baseVal.value + rect.height.baseVal.value);
        const [fill, stroke, title] = lane ? [lane.fill, lane.stroke, lane.title] :
            palette[rank === 0 ? 1 : node.querySelector('polygon') || parents.get(id)?.length > 1 ? 2 : 0];
        const shape = node.querySelector(':scope > rect, :scope > polygon, :scope > path');
        const accent = rank === 0 || node.querySelector('polygon') || rank === last ||
            (!lane && (parents.get(id)?.length > 1 || links.filter(l => l.from === id).length > 1));
        if (shape && node.classList.contains('default')) {
            if (shape.localName === 'rect') shape.setAttribute('rx', 7);
            shape.setAttribute('fill', accent ? fill : colors.nodeBg);
            shape.setAttribute('stroke', accent ? stroke : colors.stroke);
            shape.setAttribute('stroke-width', '1.25');
            const label = node.querySelector('text');
            if (label) {
                label.setAttribute('fill', accent ? title : colors.ink);
                label.style.fontWeight = '600';
                for (const detail of label.querySelectorAll('tspan:not(:first-child)')) {
                    detail.style.fontWeight = '400';
                    detail.style.fontSize = '13px';
                    detail.setAttribute('fill', colors.ink);
                }
            }
        }
        ink(node, rank * step);
    }
    const labels = new Map([...svg.querySelectorAll('.edgeLabel')].map(n => [n.dataset.id, n]));
    for (const { el, from } of links) {
        const start = level(from) * step + 85;
        trace(el, start, step * .76);
        ink(labels.get(el.dataset.id), start + 50);
    }
}

function planSequence(svg, colors) {
    const accents = tracks[colors.isDark ? 'dark' : 'light'];
    svg.querySelectorAll('.participants > .participant').forEach((actor, i) => {
        const [fill, stroke, title] = accents[i % accents.length];
        actor.querySelectorAll('rect.actor').forEach(box => {
            box.setAttribute('fill', fill);
            box.setAttribute('stroke', stroke);
            box.setAttribute('rx', 7);
            box.setAttribute('ry', 7);
        });
        actor.querySelectorAll('text.actor').forEach(t => {
            t.setAttribute('fill', title);
            t.style.fontWeight = '600';
        });
        const guide = actor.querySelector('.actor-line');
        guide?.setAttribute('stroke-dasharray', '4 5');
        guide?.setAttribute('stroke-width', '1.2');
        ink(actor, 0);
    });
    svg.querySelectorAll('rect.note').forEach(rect => rect.setAttribute('rx', 5));
    // Notes and messages live in separate groups. Their y-coordinate is the actual timeline.
    const timeline = [...svg.querySelectorAll('.messages > *, .notes > *, .fragments .sectionTitle, .fragments .loopText')];
    timeline.sort((a, b) => a.getBBox().y - b.getBBox().y);
    const step = Math.min(80, 460 / Math.max(1, timeline.length));
    timeline.forEach((entry, i) => {
        const start = 45 + i * step;
        ink(entry, start, 145);
        if (entry.classList.contains('message')) trace(entry, start, step + 35);
    });
}

// Mermaid sizes boxes before the final font and weights are applied. Measure in
// SVG units so the same padding survives viewport changes and the zoom export.
function fitDiagramLabels(svg) {
    if (!svg.getBBox) return;
    const labels = svg.querySelectorAll('.edgeLabel > text');
    for (const text of labels) text.setAttribute('font-size', '13');
    const boxes = [];
    for (const rect of svg.querySelectorAll('.edgeLabel > rect, .node > rect, rect.actor, rect.note')) {
        const text = rect.parentElement.querySelector(':scope > text');
        if (!text) continue;
        boxes.push({ rect, label: text.getBBox(), box: rect.getBBox() });
    }
    for (const { rect, label, box } of boxes) {
        const edge = rect.parentElement.classList.contains('edgeLabel');
        const pad = edge || rect.classList.contains('note') ? 9 : 14;
        const cx = box.x + box.width / 2;
        const half = Math.max(cx - label.x, label.x + label.width - cx) + pad;
        if (half > box.width / 2) {
            rect.setAttribute('x', cx - half);
            rect.setAttribute('width', 2 * half);
        }
        if (edge) {
            const height = Math.max(box.height, label.height + 8);
            rect.setAttribute('y', label.y + (label.height - height) / 2);
            rect.setAttribute('height', height);
        }
    }
    const view = svg.viewBox.baseVal;
    const bounds = svg.getBBox();
    const left = Math.min(view.x, Math.floor(bounds.x - 8));
    const right = Math.max(view.x + view.width, Math.ceil(bounds.x + bounds.width + 8));
    const top = Math.min(view.y, Math.floor(bounds.y - 8));
    const bottom = Math.max(view.y + view.height, Math.ceil(bounds.y + bounds.height + 8));
    svg.setAttribute('viewBox', [left, top, right - left, bottom - top].join(' '));
}

function prepareDiagram(svg, colors) {
    svg.setAttribute('font-family', diagramFont);
    svg.setAttribute('font-size', '14px');
    svg.setAttribute('fill', colors.ink);
    const style = document.createElementNS(SVG_NS, 'style');
    style.textContent = SVG_ANIM_KEYFRAMES;
    svg.prepend(style);
    if (svg.matches('.mermaid-flowchart, .mermaid-state')) planFlow(svg, colors);
    else if (svg.classList.contains('mermaid-sequence')) planSequence(svg, colors);
    else return ink(svg, 0, 240);
    fitDiagramLabels(svg);
}

function prefersReducedMotion() {
    return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

function disconnectObservers() {
    for (const observer of activeObservers) {
        try {
            observer.disconnect();
        } catch {
            // ignore
        }
    }
    activeObservers.clear();
}

function revokeBlobUrls() {
    if (typeof URL?.revokeObjectURL !== 'function') {
        activeBlobUrls.clear();
        return;
    }
    for (const url of activeBlobUrls) {
        try {
            URL.revokeObjectURL(url);
        } catch {
            // ignore
        }
    }
    activeBlobUrls.clear();
}

function registerBlobUrl(blob) {
    const url = URL.createObjectURL(blob);
    activeBlobUrls.add(url);
    return url;
}

function observeOnceVisible(el, callback) {
    if (prefersReducedMotion() || typeof IntersectionObserver !== 'function') {
        callback();
        return;
    }
    const observer = new IntersectionObserver(entries => {
        if (activeObservers.has(observer) && entries.some(entry => entry.isIntersecting)) {
            observer.disconnect();
            activeObservers.delete(observer);
            callback();
        }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    activeObservers.add(observer);
    observer.observe(el);
}

function resolveThemeColors() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const probe = document.createElement('span');
    probe.style.display = 'none';
    document.body.appendChild(probe);
    const token = (name, fallback) => {
        probe.style.color = '';
        probe.style.color = `var(${name})`;
        const resolved = getComputedStyle(probe).color;
        return resolved && !resolved.includes('color-mix') ? resolved : fallback;
    };
    const colors = {
        isDark,
        paper: token('--diagram-paper', isDark ? '#26353e' : '#f4f8f7'),
        nodeBg: token('--diagram-node-bg', isDark ? '#31454e' : '#ffffff'),
        accentBg: token('--diagram-accent-bg', isDark ? '#365b62' : '#d7eeed'),
        warmBg: token('--diagram-warm-bg', isDark ? '#544630' : '#f6ead4'),
        stroke: token('--diagram-stroke', isDark ? '#526c74' : '#cadbdc'),
        line: token('--diagram-line', isDark ? '#84c4cb' : '#237d87'),
        ink: token('--diagram-ink', isDark ? '#e3eeed' : '#29454d')
    };
    probe.remove();
    return colors;
}

function mermaidThemeVars(colors) {
    return {
        darkMode: colors.isDark,
        background: 'transparent',
        fontFamily: diagramFont,
        fontSize: '14px',
        primaryColor: colors.accentBg,
        primaryTextColor: colors.ink,
        primaryBorderColor: colors.line,
        secondaryColor: colors.nodeBg,
        secondaryTextColor: colors.ink,
        secondaryBorderColor: colors.stroke,
        tertiaryColor: colors.warmBg,
        tertiaryTextColor: colors.ink,
        tertiaryBorderColor: colors.stroke,
        lineColor: colors.line,
        textColor: colors.ink,
        mainBkg: colors.nodeBg,
        nodeBorder: colors.line,
        clusterBkg: colors.paper,
        clusterBorder: colors.stroke,
        edgeLabelBackground: colors.paper,
        actorBkg: colors.accentBg,
        actorBorder: colors.line,
        actorTextColor: colors.ink,
        actorLineColor: colors.stroke,
        signalColor: colors.line,
        signalTextColor: colors.ink,
        labelBoxBkgColor: colors.nodeBg,
        labelBoxBorderColor: colors.stroke,
        labelTextColor: colors.ink,
        loopTextColor: colors.ink,
        noteBkgColor: colors.warmBg,
        noteBorderColor: colors.stroke,
        noteTextColor: colors.ink,
        activationBkgColor: colors.accentBg,
        activationBorderColor: colors.line
    };
}

function ensureFancyboxBound(button) {
    if (!window.fancyboxRun && button && typeof window.btf?.loadLightbox === 'function') {
        // Passing an element inside <a> lets Butterfly initialize Fancybox 6 without re-wrapping.
        window.btf.loadLightbox([button.firstElementChild || button]);
    }
}

function findDiagramCaption(container) {
    const inside = container.querySelector('.diagram-caption');
    if (inside) return inside.textContent.trim();
    const sibling = container.nextElementSibling;
    if (sibling?.classList.contains('diagram-caption')) return sibling.textContent.trim();
    return '';
}

function buildZoomSvgXml(svgEl, paperColor, borderColor, pad = 22) {
    const clone = svgEl.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    // Keep Mermaid's inline CSS custom properties (--_*) intact for standalone SVG rendering.
    clone.style.removeProperty('max-width');
    clone.style.removeProperty('width');
    clone.style.removeProperty('height');

    const rawViewBox = clone.getAttribute('viewBox');
    let vx = 0, vy = 0, vw = 800, vh = 480;
    if (rawViewBox) {
        const parts = rawViewBox.trim().split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
            [vx, vy, vw, vh] = parts;
        }
    } else if (typeof svgEl.getBoundingClientRect === 'function') {
        const rect = svgEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            vw = rect.width;
            vh = rect.height;
        }
    }

    const outW = Math.ceil(vw + pad * 2);
    const outH = Math.ceil(vh + pad * 2);
    clone.setAttribute('viewBox', `${vx - pad} ${vy - pad} ${outW} ${outH}`);
    clone.setAttribute('width', String(outW));
    clone.setAttribute('height', String(outH));

    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('x', String(vx - pad + 0.5));
    bg.setAttribute('y', String(vy - pad + 0.5));
    bg.setAttribute('width', String(outW - 1));
    bg.setAttribute('height', String(outH - 1));
    bg.setAttribute('rx', '14');
    bg.setAttribute('fill', paperColor);
    bg.setAttribute('stroke', borderColor);
    bg.setAttribute('stroke-width', '1');
    clone.insertBefore(bg, clone.firstChild);

    return typeof window.XMLSerializer === 'function'
        ? new window.XMLSerializer().serializeToString(clone)
        : clone.outerHTML;
}

function createSvgBlobUrl(xml) {
    if (!xml || typeof URL?.createObjectURL !== 'function' || typeof Blob !== 'function') return '';
    return registerBlobUrl(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));
}

// Keep values selectable in the article and reuse them in the enlarged image.
function placeBarValues(chart) {
    const values = [];
    const canvas = chart.canvas;
    const horizontal = chart.options.indexAxis === 'y';
    for (const dataset of chart.getSortedVisibleDatasetMetas()) {
        dataset.data.forEach((bar, i) => {
            const value = chart.data.datasets[dataset.index].data[i];
            if (!Number.isFinite(value) || value < 0) return;
            const label = String(value);
            const x = horizontal ? bar.x + 5 : bar.x;
            const y = horizontal ? bar.y : bar.y - 10;
            if (horizontal ? x + label.length * 7 > chart.width || bar.height < 11 : bar.width < label.length * 6 || y < 6) return;
            values.push({ label, x, y, horizontal, delay: Math.min(i * 40, 360) });
        });
    }
    canvas.parentElement.querySelector('.chart-values')?.remove();
    if (!values.length) return values;
    const layer = document.createElement('div');
    layer.className = 'chart-values';
    for (const { label, x, y, horizontal } of values) {
        const span = document.createElement('span');
        span.textContent = label;
        span.style.left = x + canvas.offsetLeft + 'px';
        span.style.top = y + canvas.offsetTop + 'px';
        if (horizontal) span.style.transform = 'translateY(-50%)';
        layer.appendChild(span);
    }
    canvas.after(layer);
    return values;
}

// Reuse the final Chart.js scales so the viewer can zoom without stretching a bitmap.
function barImage(chart, values) {
    const horizontal = chart.options.indexAxis === 'y';
    const { x, y } = chart.scales;
    const sets = chart.getSortedVisibleDatasetMetas();
    if (!x || !y || !sets.length || sets.some(s => s.type !== 'bar' || s.stack)) return '';
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${chart.width} ${chart.height}`);
    svg.setAttribute('font-family', diagramFont);
    const make = (tag, attrs, text) => {
        const el = document.createElementNS(SVG_NS, tag);
        for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
        if (text != null) el.textContent = text;
        svg.appendChild(el);
        return el;
    };
    make('style', {}, SVG_ANIM_KEYFRAMES +
        '@keyframes dgBarX{from{transform:scaleX(0)}}@keyframes dgBarY{from{transform:scaleY(0)}}');
    const label = (x, y, text, anchor = 'middle', fill = ZOOM_DARK_COLORS.ink) =>
        make('text', { x, y, 'text-anchor': anchor, 'dominant-baseline': 'central', fill, 'font-size': 11 }, text);
    const area = chart.chartArea;
    for (const axis of [x, y]) {
        axis.ticks.forEach(({ label: tick }, i) => {
            const p = axis.getPixelForTick(i);
            if ((axis === x) === horizontal) {
                const line = horizontal ? { x1: p, x2: p, y1: area.top, y2: area.bottom } :
                    { x1: area.left, x2: area.right, y1: p, y2: p };
                make('line', { ...line, stroke: ZOOM_DARK_COLORS.stroke, 'stroke-width': .65 });
            }
            if (axis === x) {
                // Keep Chart.js's diagonal ticks when the categories get crowded.
                const angle = axis.labelRotation;
                const y = area.bottom + 14;
                const text = label(p, y, tick, angle ? 'end' : 'middle');
                if (angle) text.setAttribute('transform', `rotate(${-angle} ${p} ${y})`);
            } else label(area.left - 8, p, tick, 'end');
        });
    }
    const unit = (horizontal ? x : y).options.title;
    if (unit?.display) {
        if (horizontal) label((area.left + area.right) / 2, chart.height - 7, unit.text);
        else {
            const mid = (area.top + area.bottom) / 2;
            label(9, mid, unit.text).setAttribute('transform', `rotate(-90 9 ${mid})`);
        }
    }
    const legend = chart.options.plugins.legend?.display && chart.legend;
    sets.forEach(set => {
        const series = chart.data.datasets[set.index];
        const color = tracks.dark[set.index % tracks.dark.length][2];
        if (legend) {
            const index = legend.legendItems.findIndex(item => item.datasetIndex === set.index);
            const box = legend.legendHitBoxes[index];
            if (box) {
                const mid = box.top + box.height / 2;
                make('rect', { x: box.left, y: mid - 5, width: 10, height: 10, rx: 3, fill: color });
                label(box.left + 16, mid, series.label, 'start');
            }
        }
        set.data.forEach((bar, i) => {
            const { x, y, base, width, height } = bar;
            const rect = make('rect', {
                x: horizontal ? Math.min(x, base) : x - width / 2,
                y: horizontal ? y - height / 2 : Math.min(y, base),
                width, height, rx: 3,
                fill: chart.data.datasets.length > 1 ? color : bar.options.borderColor,
                opacity: .88, class: 'dg-anim'
            });
            rect.style.transformBox = 'fill-box';
            rect.style.transformOrigin = 'left bottom';
            rect.style.animation = `dgBar${horizontal ? 'X' : 'Y'} 490ms ease-out ${Math.min(360, i * 40)}ms backwards`;
        });
    });
    for (const v of values) ink(label(v.x, v.y, v.label, horizontal ? 'start' : 'middle'), 360 + v.delay);
    // Chart.js already reserves space for axis labels and the legend.
    return buildZoomSvgXml(svg, ZOOM_DARK_COLORS.paper, ZOOM_DARK_COLORS.stroke, 12);
}

function createCanvasLightboxDataUrl(canvas, isDark, values) {
    if (!canvas || !canvas.width || !canvas.height) return '';
    try {
        const dpr = Math.max(1, window.devicePixelRatio || 1);
        const pad = Math.round(28 * dpr);
        const off = document.createElement('canvas');
        off.width = canvas.width + pad * 2;
        off.height = canvas.height + pad * 2;
        const ctx = off.getContext('2d');
        if (!ctx) return canvas.toDataURL('image/png');
        // Avoid harsh pure-white slabs inside the dark image viewer in light mode.
        ctx.fillStyle = isDark ? ZOOM_DARK_COLORS.paper : '#dde7e6';
        ctx.fillRect(0, 0, off.width, off.height);
        ctx.strokeStyle = isDark ? ZOOM_DARK_COLORS.stroke : '#b5c8c7';
        ctx.lineWidth = Math.max(1, dpr);
        ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, off.width - ctx.lineWidth, off.height - ctx.lineWidth);
        ctx.drawImage(canvas, pad, pad);
        ctx.translate(pad, pad);
        ctx.scale(dpr, dpr);
        ctx.font = '600 11px ' + diagramFont;
        ctx.fillStyle = isDark ? ZOOM_DARK_COLORS.ink : '#29454d';
        ctx.textBaseline = 'middle';
        for (const { label, x, y, horizontal } of values) {
            ctx.textAlign = horizontal ? 'left' : 'center';
            ctx.fillText(label, x, y);
        }
        return off.toDataURL('image/png');
    } catch {
        return '';
    }
}

function mountSvgZoom(container, xml, caption) {
    const url = createSvgBlobUrl(xml);
    if (!url) return;
    const button = mountZoomButton(container, url, caption);
    // A fresh URL replays the drawing each time, without retaining previous copies.
    button.addEventListener('click', () => {
        const previous = button.href;
        const next = createSvgBlobUrl(xml);
        if (!next) return;
        button.href = next;
        button.setAttribute('data-thumb', next);
        if (activeBlobUrls.delete(previous)) URL.revokeObjectURL(previous);
    }, true);
}

function mountZoomButton(container, href, caption) {
    const old = container.querySelector('.diagram-zoom-btn');
    if (old && activeBlobUrls.delete(old.href)) URL.revokeObjectURL(old.href);
    old?.remove();
    const btn = document.createElement('a');
    btn.className = 'diagram-zoom-btn';
    btn.href = href || '#';
    btn.setAttribute('data-fancybox', 'gallery');
    btn.setAttribute('data-type', 'image');
    if (caption) btn.setAttribute('data-caption', caption);
    if (href) btn.setAttribute('data-thumb', href);
    const label = caption ? `放大查看：${caption}` : '放大查看图表';
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    btn.innerHTML = ZOOM_ICON_SVG;
    container.appendChild(btn);
    ensureFancyboxBound(btn);
    return btn;
}

function buildMermaidDef(src, themeName, vars, baseConfig) {
    const config = { ...baseConfig };
    if (!config.theme) config.theme = themeName;
    if (config.theme === 'base') {
        config.themeVariables = { ...vars, ...(baseConfig.themeVariables || {}) };
    }
    const participants = src.textContent.match(/^\s*(?:participant|actor)\s+/gm)?.length || 0;
    const longLabels = src.textContent.split('\n').some(line => line.trim().length > 48);
    config.sequence = {
        mirrorActors: false, actorMargin: 32, messageMargin: 24, height: 48,
        width: participants > 3 ? 116 : participants === 3 ? 154 : 208,
        wrap: participants > 3 || longLabels,
        ...(config.sequence || {})
    };
    config.flowchart = {
        wrappingWidth: 260,
        nodeSpacing: 16,
        rankSpacing: 28,
        htmlLabels: false,
        ...(baseConfig.flowchart || {})
    };
    return `%%{init: ${JSON.stringify(config)}}%%\n${src.textContent}`;
}

function renderMermaidOnce(id, def) {
    const result = window.mermaid.render(id, def);
    if (typeof result === 'string') return Promise.resolve(result);
    return Promise.resolve(result).then(res => res?.svg || '');
}

function showError(item, retry) {
    if (!item.isConnected) return;
    item.querySelector('.diagram-error')?.remove();
    const error = document.createElement('p');
    error.className = 'diagram-error';
    error.setAttribute('role', 'status');
    error.textContent = '图表没能加载。';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = '重试';
    button.addEventListener('click', () => {
        button.disabled = true;
        retry();
    });
    error.appendChild(button);
    item.appendChild(error);
}

async function drawMermaid(item, index, options, colors, revision) {
    const src = item.querySelector('.mermaid-src');
    const current = () => revision === renderSeq && item.isConnected;
    if (!src || !current()) return;
    const config = JSON.parse(src.dataset.config || '{}');
    const id = `mermaid-${revision}-${index}`;
    const render = async (name, palette) => {
        const mode = palette.isDark ? 'dark' : 'light';
        const def = buildMermaidDef(src, options.mermaidTheme?.[mode] || 'base', mermaidThemeVars(palette), config);
        const xml = await renderMermaidOnce(name, def);
        if (!current()) return null;
        const plot = document.createElement('div');
        plot.className = 'diagram-plot';
        plot.innerHTML = xml;
        const svg = plot.querySelector('svg');
        if (!svg) throw Error('Empty Mermaid SVG');
        return { plot, svg };
    };
    const inline = await render(id, colors);
    if (!inline || !current()) return;
    const { plot, svg } = inline;
    item.querySelector('.diagram-plot')?.remove();
    item.removeAttribute('data-anim-played');
    src.after(plot);
    prepareDiagram(svg, colors);
    const caption = findDiagramCaption(item);
    if (caption) svg.setAttribute('aria-label', caption);
    // The viewer uses a dark palette in both themes.
    let zoomXml = colors.isDark ? buildZoomSvgXml(svg, ZOOM_DARK_COLORS.paper, ZOOM_DARK_COLORS.stroke) : '';
    observeOnceVisible(item, () => {
        if (current()) item.setAttribute('data-anim-played', 'true');
    });

    if (!zoomXml) {
        const dark = await render(id + '-zoom', ZOOM_DARK_COLORS);
        if (!dark || !current()) return;
        // SVG geometry (timeline positions, path lengths) needs a mounted tree.
        dark.plot.style.cssText = 'position:fixed;left:-99999px;top:0;visibility:hidden;pointer-events:none';
        document.body.appendChild(dark.plot);
        try {
            prepareDiagram(dark.svg, ZOOM_DARK_COLORS);
            zoomXml = buildZoomSvgXml(dark.svg, ZOOM_DARK_COLORS.paper, ZOOM_DARK_COLORS.stroke);
        } finally {
            dark.plot.remove();
        }
    }
    if (!current()) return;
    mountSvgZoom(plot, zoomXml, caption);
}

async function renderMermaidNodes(nodes, options, revision, retry) {
    if (!window.__mermaidInitialized) {
        window.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
        window.__mermaidInitialized = true;
    }
    const colors = resolveThemeColors();
    await Promise.all(nodes.map((item, i) =>
        drawMermaid(item, i, options, colors, revision).catch(err => {
            if (revision !== renderSeq) return;
            console.error('[mermaid]', err);
            showError(item, retry);
        })
    ));
}

function applyChartThemeOverrides(obj, modeKey) {
    if (typeof obj !== 'object' || obj === null) return;
    for (const key of Object.keys(obj)) {
        const value = obj[key];
        if (typeof value === 'object' && value !== null) {
            if (Object.prototype.hasOwnProperty.call(value, modeKey)) obj[key] = value[modeKey];
            else applyChartThemeOverrides(value, modeKey);
        }
    }
}

export function destroyCharts(root = document) {
    renderSeq += 1;
    disconnectObservers();
    revokeBlobUrls();
    if (typeof window.Chart?.getChart !== 'function') return;
    root.querySelectorAll('.chartjs-container canvas').forEach(canvas => {
        window.Chart.getChart(canvas)?.destroy();
    });
}

function renderChartNodes(nodes, options, revision, retry) {
    if (!nodes.length || typeof window.Chart !== 'function') return;
    const colors = resolveThemeColors();
    const isDark = colors.isDark;
    const modeKey = isDark ? 'dark-mode' : 'light-mode';
    const chartColors = options.chartColors || {};
    const textColor = isDark ? (chartColors.fontDark || '#e3eeed') : (chartColors.fontLight || '#29454d');
    const gridColor = isDark ? (chartColors.borderDark || 'rgba(227, 238, 237, 0.16)') : (chartColors.borderLight || 'rgba(41, 69, 77, 0.14)');
    const backdropColor = isDark ? (chartColors.backdropDark || 'transparent') : (chartColors.backdropLight || 'transparent');

    window.Chart.defaults.font.family = '"霞鹜文楷 GB", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    window.Chart.defaults.color = textColor;
    window.Chart.defaults.borderColor = gridColor;
    if (window.Chart.defaults.scale?.ticks) {
        window.Chart.defaults.scale.ticks.backdropColor = backdropColor;
    }

    nodes.forEach((item, index) => {
        if (!item.isConnected) return;
        const src = item.querySelector('.chartjs-src');
        if (!src) return;
        const chartId = item.getAttribute('data-chartjs-id') || `chartjs-${index}`;
        item.querySelector('.diagram-zoom-btn')?.remove();
        const existingWrap = item.querySelector('.chartjs-wrap');
        if (existingWrap) {
            const oldCanvas = existingWrap.querySelector('canvas');
            if (oldCanvas) window.Chart.getChart?.(oldCanvas)?.destroy();
            existingWrap.remove();
        }

        let config;
        try {
            config = JSON.parse(src.textContent);
        } catch {
            showError(item, retry);
            return;
        }
        applyChartThemeOverrides(config, modeKey);

        config.options = config.options || {};
        config.options.plugins = config.options.plugins || {};
        const compact = item.clientWidth > 0 && item.clientWidth < 540;
        const bars = config.type === 'bar';
        const horizontal = config.options.indexAxis === 'y';
        if (bars) {
            if (horizontal && !config.options.layout) config.options.layout = { padding: { right: 23 } };
            config.options.aspectRatio ??= compact ? (horizontal ? 1.25 : 1.45) : 2.18;
            config.options.datasets ??= {};
            config.options.datasets.bar = { maxBarThickness: 32, ...config.options.datasets.bar };
        }
        config.options.plugins.legend = {
            ...config.options.plugins.legend,
            labels: { color: textColor, usePointStyle: true, pointStyle: 'rectRounded', boxHeight: 9, padding: 16, ...(config.options.plugins.legend?.labels || {}) }
        };
        if (config.options.scales || ['bar', 'line'].includes(config.type)) {
            config.options.scales = config.options.scales || {};
            if (['bar', 'line'].includes(config.type)) {
                for (const axis of ['x', 'y']) {
                    if (!config.options.scales[axis]) config.options.scales[axis] = {};
                }
            }
            Object.entries(config.options.scales).forEach(([axis, scale]) => {
                if (!scale || typeof scale !== 'object') return;
                scale.ticks = { color: textColor, ...(scale.ticks || {}) };
                const category = bars && axis === (config.options.indexAxis || 'x');
                scale.grid = { color: gridColor, drawTicks: false, display: !category, ...(scale.grid || {}) };
                scale.ticks.padding ??= 8;
                if (bars && !category) scale.grace ??= '8%';
                scale.border = { display: false, ...(scale.border || {}) };
                if (scale.title) scale.title = { color: textColor, ...scale.title };
            });
        }

        const wrap = document.createElement('div');
        wrap.className = 'chartjs-wrap';
        const width = item.getAttribute('data-width');
        if (width) wrap.style.width = width;
        const canvas = document.createElement('canvas');
        canvas.id = chartId;
        wrap.appendChild(canvas);
        src.insertAdjacentElement('afterend', wrap);

        const caption = findDiagramCaption(item);

        let needsSnapshot = true;
        const syncCanvasZoom = chart => {
            if (!needsSnapshot || !canvas.isConnected || revision !== renderSeq) return;
            needsSnapshot = false;
            const values = bars ? placeBarValues(chart) : [];
            const xml = bars && barImage(chart, values);
            if (xml) mountSvgZoom(wrap, xml, caption);
            else {
                const dataUrl = createCanvasLightboxDataUrl(canvas, isDark, values);
                if (dataUrl) mountZoomButton(wrap, dataUrl, caption);
            }
        };

        if (config.options.animation !== false) {
            const reduced = prefersReducedMotion();
            config.options.animation = {
                duration: 490,
                easing: 'easeOutQuart',
                delay: ctx => ctx.type === 'data' && ctx.mode === 'default' ? Math.min(ctx.dataIndex * 40, 360) : 0,
                ...(typeof config.options.animation === 'object' ? config.options.animation : {}),
                ...(reduced ? { duration: 0, delay: 0 } : {})
            };
        }

        config.plugins = [...(config.plugins || []), {
            id: 'article-figure',
            beforeUpdate() { needsSnapshot = true; },
            afterRender: syncCanvasZoom
        }];

        const mountChart = () => {
            if (!canvas.isConnected || revision !== renderSeq) return;
            try {
                new window.Chart(canvas.getContext('2d'), config);
            } catch (err) {
                console.error('[chart]', err);
                showError(item, retry);
            }
        };

        observeOnceVisible(item, mountChart);
    });
}

export async function initDiagrams(options = {}) {
    const article = document.getElementById('article-container');
    if (!article) return;
    const figures = [...article.querySelectorAll('.mermaid-wrap, .chartjs-container')];
    if (!figures.length) return;
    figures.forEach((figure, i) => {
        const caption = figure.querySelector('.diagram-caption') ||
            (figure.nextElementSibling?.matches('.diagram-caption') && figure.nextElementSibling);
        if (!caption) return;
        caption.dataset.figure = `图 ${String(i + 1).padStart(2, '0')}`;
        figure.append(caption);
    });

    const rerender = async () => {
        if (!article.isConnected) return;
        destroyCharts(article);
        const revision = renderSeq;
        article.querySelectorAll('.diagram-error, .diagram-zoom-btn').forEach(el => el.remove());
        const load = async (selector, url, loaded, draw) => {
            const nodes = [...article.querySelectorAll(selector)];
            if (!nodes.length || !url) return;
            try {
                if (!loaded()) await window.btf.getScript(url);
                if (revision !== renderSeq || !article.isConnected) return;
                if (!loaded()) throw Error('Diagram library unavailable');
                await draw(nodes, options, revision, rerender);
            } catch (err) {
                if (revision !== renderSeq) return;
                console.error('[diagrams]', err);
                nodes.forEach(item => showError(item, rerender));
            }
        };
        await Promise.all([
            load('.mermaid-wrap', options.mermaidUrl, () => typeof window.mermaid?.render === 'function', renderMermaidNodes),
            load('.chartjs-container', options.chartjsUrl, () => typeof window.Chart === 'function', renderChartNodes)
        ]);
    };
    if (window.btf?.addGlobalFn) {
        window.btf.addGlobalFn('themeChange', rerender, 'siteDiagrams');
        window.btf.addGlobalFn('pjaxSendOnce', () => destroyCharts(article), 'siteDiagramsCleanup');
    }
    await rerender();
}
