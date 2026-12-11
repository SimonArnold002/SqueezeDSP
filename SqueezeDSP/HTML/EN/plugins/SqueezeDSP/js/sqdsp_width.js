// SqueezeDSP fork (0.1.72.77): ONE WIDTH RULE, BOTH PAGES (the classic page and the SqueezeDSP page load this copy;
// Simon 2026-12-10: "classic and web are still very different sizes on the width"). Each page's CSS sets
// html { width: calc(100vw - var(--sqdsp-sb)) } and the same column (900px, centred, clamp(12px, 1.6vw, 20px) each side).
// THE PAGE AS WIDE WHETHER IT SCROLLS OR NOT (0.1.72.77; Simon 2026-12-10: "widht is changing with different DSP buttons
// being pressed ... press any selector switch its still doing it"). Measured in Material: a press or a tab that made the
// page taller or shorter than its frame brought or took away the frame's scrollbar (Material's own, 10px, a classic one
// even where the system's float over the page), and with it 10px of width: every row moved sideways. Neither
// scrollbar-gutter: stable nor overflow-y: scroll on the page keeps that room in Material's frame (measured: no track
// drawn, the width unchanged). So the scrollbar is measured and the page is always that much narrower (sqdsp_all.css
// --sqdsp-sb); a scrollbar that floats over the page measures 0 and takes nothing. Measured again whenever a stylesheet
// is added, as Material adds its own to the frame after the load, and at the load.
// A touch screen holds back nothing (Simon 2026-12-10: "check both views for rendering width as they are not the same",
// "Web view on mobile is wider"): its scrollbar floats over the page and never moves it, yet Material's scrollbar style in
// the frame made the measure say 10px (WebKit at a phone's width: content 12..368 of 390, the SqueezeDSP page's 12..378).
(function () {
    var root = document.documentElement;
    function measure() {
        var touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
        var x = document.createElement('div');
        x.style.cssText = 'position:absolute;top:-9999px;left:0;width:100px;height:50px;overflow-y:scroll;visibility:hidden';
        (document.body || root).appendChild(x);
        var sb = touch ? 0 : Math.max(0, x.offsetWidth - x.clientWidth);
        x.remove();
        if (root.style.getPropertyValue('--sqdsp-sb') !== sb + 'px') root.style.setProperty('--sqdsp-sb', sb + 'px');
    }
    measure();
    window.addEventListener('load', function () { measure(); setTimeout(measure, 600); });
    if (window.matchMedia) {
        var mq = window.matchMedia('(pointer: coarse)');
        if (mq.addEventListener) mq.addEventListener('change', measure); else if (mq.addListener) mq.addListener(measure);
    }
    if (window.MutationObserver) {
        new MutationObserver(measure).observe(document.head || root, { childList: true });
    }
}());

// THE LAST CARD FILLS THE PAGE (Simon 2026-12-10: "The bottom section grey area should fil the space and expand as needed for
// when PEQ bands are added"): the open tab's card reaches down to 12px above the pinned support links (or the window's foot)
// and grows past it with its content. SqdspFill.start(get, prop): get() the card now shown; prop 'minHeight' (a div) or
// 'height' (a table, whose height is its least). Fitted again on a resize, a tab change (SqdspFill.fit()) and whenever the
// page's height changes (a ResizeObserver; a fit that changes nothing stops there).
var SqdspFill = (function () {
    var get = null, prop = 'minHeight', last = null;
    function fit() {
        if (!get) return;
        var el = get();
        if (last && last !== el) last.style[prop] = '';
        last = el;
        if (!el) return;
        var foot = document.querySelector('.sqdsp-support, .support');
        var fr = foot && foot.getBoundingClientRect();
        var floor = (fr && fr.height && getComputedStyle(foot).position === 'fixed') ? fr.top : window.innerHeight;
        var want = Math.floor(floor - 12 - el.getBoundingClientRect().top);
        var now = parseFloat(el.style[prop]) || 0;
        if (want > 0 && Math.abs(want - now) > 1) el.style[prop] = want + 'px';
        else if (want <= 0 && now) el.style[prop] = '';
    }
    function start(g, p) {
        get = g; prop = p || 'minHeight';
        window.addEventListener('resize', fit);
        window.addEventListener('load', fit);
        if (window.ResizeObserver) { var t = 0; new ResizeObserver(function () { cancelAnimationFrame(t); t = requestAnimationFrame(fit); }).observe(document.body); }
        fit();
    }
    return { start: start, fit: fit };
})();

// MORE TABS THAT WAY, BOTH PAGES' TAB ROWS (Simon 2026-12-10: "For a view that goes off page is it possible to indicate in
// some way?"; a fade and an arrow): SqdspMore.wrap(bar, wrapClass) puts the row in a box whose end it runs past fades and
// shows an arrow (classes tabmore l / r; the box more-l / more-r), gone once scrolled to that end; the arrow moves the row
// most of a screen. Each page styles them. Returns the box.
var SqdspMore = (function () {
    function wrap(bar, wrapClass) {
        var box = document.createElement('div');
        box.className = wrapClass || 'tabwrap';
        bar.parentNode && bar.parentNode.insertBefore(box, bar);
        box.appendChild(bar);
        ['l', 'r'].forEach(function (side) {
            var a = box.appendChild(document.createElement('button'));
            a.className = 'tabmore ' + side;
            a.type = 'button';
            a.tabIndex = -1;
            a.setAttribute('aria-hidden', 'true');
            a.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="'
                + (side === 'l' ? 'M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z' : 'M8.59 16.59 10 18l6-6-6-6-1.41 1.41L13.17 12z') + '"/></svg>';
            // to a place inside the row, never past its ends (Simon 2026-12-10, an iPhone on PEQ: "the arrow to go back can
            // take it too far over"; WebKit's smooth scroll by an amount ran into the bounce past the start and stayed there)
            a.addEventListener('click', function () {
                var by = Math.max(80, bar.clientWidth * 0.7) * (side === 'l' ? -1 : 1);
                var to = Math.max(0, Math.min(bar.scrollWidth - bar.clientWidth, bar.scrollLeft + by));
                // (scroll, never scrollTo: the classic skin's prototype.js replaces an element's scrollTo with one that
                // scrolls the window)
                if (bar.scroll) bar.scroll({ left: to, behavior: 'smooth' }); else bar.scrollLeft = to;
            });
        });
        function mark() {
            var over = bar.scrollWidth - bar.clientWidth;
            box.classList.toggle('more-l', over > 1 && bar.scrollLeft > 1);
            box.classList.toggle('more-r', over > 1 && bar.scrollLeft < over - 1);
        }
        bar.addEventListener('scroll', mark, { passive: true });
        window.addEventListener('resize', mark);
        setTimeout(mark, 0);
        return box;
    }
    // a tab brought into view in its row
    function inView(el) {
        var row = el && el.parentNode;
        if (!row || row.scrollWidth <= row.clientWidth) return;
        var r = el.getBoundingClientRect(), pr = row.getBoundingClientRect();
        var to = row.scrollLeft + (r.left - pr.left) - (row.clientWidth - r.width) / 2;
        row.scrollLeft = Math.max(0, Math.min(row.scrollWidth - row.clientWidth, to));
    }
    return { wrap: wrap, inView: inView };
})();

// THE BOX BEING TYPED IN STAYS IN SIGHT, BOTH PAGES (Simon 2026-12-10, an iPhone: "When using input boxes to type they are
// not focusing on them which is supposed to happen so you cant see what your typing"). In Material's frame the phone's
// keyboard covers the frame's lower part and nothing moves the frame's page. When a text or number box takes the focus,
// and again as the keyboard settles (the window's visible part changing size), the part of the frame still visible is
// worked out from the top window's visualViewport and the frame's place in it; a box outside it is brought to a third of
// the way down that part. Room under the page's end is added for that while the box has the focus (a box near the
// end could not otherwise go up), taken away when it loses it: the root's bottom padding (the classic page's body has a
// set height, so a block added in it made the page no longer). A box already in sight is left where it is (a desktop).
var SqdspType = (function () {
    var KIND = /^(text|search|number|email|url|tel|password)$/;
    var box = null, room = false, timers = [];
    function typing(el) {
        return !!el && ((el.tagName === 'INPUT' && KIND.test(el.type)) || el.tagName === 'TEXTAREA') && !el.readOnly && !el.disabled;
    }
    // the visible part of this window, in its own coordinates: [top, bottom]
    function visible() {
        var top = 0, bottom = window.innerHeight, w = window, y = 0, vv = null;
        try {
            while (w !== w.parent && w.frameElement) { y += w.frameElement.getBoundingClientRect().top; w = w.parent; }
            vv = w.visualViewport;
        } catch (e) { y = 0; vv = window.visualViewport; }
        if (vv) { top = Math.max(top, vv.offsetTop - y); bottom = Math.min(bottom, vv.offsetTop + vv.height - y); }
        return [top, bottom];
    }
    function reveal() {
        if (!box || document.activeElement !== box) return;
        var v = visible(), r = box.getBoundingClientRect();
        if (v[1] - v[0] < 40) return;
        if (r.top >= v[0] + 8 && r.bottom <= v[1] - 8) return;
        var under = Math.max(0, window.innerHeight - v[1]) + Math.ceil(window.innerHeight / 3);
        document.documentElement.style.paddingBottom = under + 'px';
        room = true;
        window.scrollBy(0, r.top - (v[0] + (v[1] - v[0]) / 3));
    }
    function later() {
        timers.forEach(clearTimeout);
        timers = [80, 350, 700].map(function (ms) { return setTimeout(reveal, ms); });
    }
    function start() {
        document.addEventListener('focusin', function (e) {
            if (!typing(e.target)) return;
            box = e.target;
            later();
        });
        document.addEventListener('focusout', function (e) {
            if (e.target !== box) return;
            setTimeout(function () {
                if (typing(document.activeElement)) return;
                box = null;
                if (room) { document.documentElement.style.paddingBottom = ''; room = false; }
            }, 300);
        });
        var vv = null;
        try { var w = window; while (w !== w.parent && w.frameElement) w = w.parent; vv = w.visualViewport; } catch (e) { vv = window.visualViewport; }
        if (vv) vv.addEventListener('resize', function () { if (box) later(); });
    }
    start();
    return { reveal: reveal };
})();
