(() => {
    'use strict';

    let timer;

    function refresh() {
        window.clearTimeout(timer);
        const section = document.querySelector('.blog-year');
        if (!section || document.hidden) return;

        const now = new Date();
        const year = now.getFullYear();
        const start = new Date(year, 0, 1);
        const end = new Date(year + 1, 0, 1);
        // 使用两次元旦的实际时间差，自动包含闰日和当地时区。
        const percent = Math.min(100, Math.max(0, (now - start) / (end - start) * 100));
        const short = `${percent.toFixed(2)}%`;
        const full = `${percent.toFixed(7)}%`;

        section.querySelector('[data-year-number]').textContent = year;
        section.querySelector('[data-year-short]').textContent = short;
        section.querySelector('[data-year-full]').textContent = full;
        section.querySelector('[data-year-percentage]').setAttribute('aria-label', `${year} 年已过去 ${full}`);
        section.querySelector('[data-year-bar]').value = percent;

        // 年末倒计时（12 月）与新年前七天（1 月 1–7 日）显示克制的烟花入口，其余日期隐藏不占空间。
        const month = now.getMonth() + 1;
        const day = now.getDate();
        let seasonalNote = '';
        if (month === 12) {
            const remainingMs = Math.max(0, end - now);
            const totalHours = Math.floor(remainingMs / 3_600_000);
            const days = Math.floor(totalHours / 24);
            const hours = totalHours % 24;
            const minutes = Math.floor((remainingMs % 3_600_000) / 60_000);
            const seconds = Math.floor((remainingMs % 60_000) / 1000);
            if (days > 0) {
                seasonalNote = `距下一年还有 ${days} 天 ${hours} 小时`;
            } else if (hours > 0) {
                seasonalNote = `距下一年还有 ${hours} 小时 ${minutes} 分`;
            } else if (minutes > 0) {
                seasonalNote = `距下一年还有 ${minutes} 分钟 ${seconds} 秒`;
            } else {
                seasonalNote = `距下一年还有 ${Math.max(1, seconds)} 秒`;
            }
        } else if (month === 1 && day <= 7) {
            seasonalNote = '新年快乐';
        }

        let seasonalEl = section.querySelector('[data-year-seasonal]');
        if (seasonalNote) {
            if (!seasonalEl) {
                seasonalEl = document.createElement('div');
                seasonalEl.className = 'blog-year__seasonal';
                seasonalEl.setAttribute('data-year-seasonal', '');
                const noteSpan = document.createElement('span');
                noteSpan.className = 'blog-year__seasonal-note';
                noteSpan.setAttribute('data-year-seasonal-note', '');
                const link = document.createElement('a');
                link.className = 'blog-year__seasonal-link';
                link.href = 'https://firework.szoxidy.com/';
                link.target = '_blank';
                link.rel = 'noopener noreferrer';
                const icon = document.createElement('i');
                icon.className = 'fas fa-arrow-up-right-from-square';
                icon.setAttribute('aria-hidden', 'true');
                link.append('去放烟花 ', icon);
                seasonalEl.append(noteSpan, link);
                section.append(seasonalEl);
            }
            seasonalEl.hidden = false;
            seasonalEl.querySelector('[data-year-seasonal-note]').textContent = seasonalNote;
        } else if (seasonalEl) {
            seasonalEl.remove();
        }

        // 只保留一个计时器；后台暂停，返回页面时立即按当前时间重算。
        timer = window.setTimeout(refresh, 1000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', refresh, { once: true });
    } else {
        refresh();
    }

    document.addEventListener('pjax:complete', refresh);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pageshow', refresh);
})();
