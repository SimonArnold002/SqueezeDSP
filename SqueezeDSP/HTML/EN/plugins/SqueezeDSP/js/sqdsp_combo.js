// SqueezeDSP fork (0.1.72.77): THE PRESET NAME BOX, BOTH PAGES (the classic page and the SqueezeDSP page load this copy).
// Simon 2026-12-10: "The input box needs to be able to load in existing presets from a list just like load presets does for
// a user to save back to or type in a new preset". A text box with a list button at its right end: the list holds the
// presets' names (never "<name>.preset.json"); a pick puts that name in the box, and typing a new one stays possible.
// One box for every preset action (Simon 2026-12-10: "use the one menu to load delete and save", "create seems wastefull
// to have two"): the page's Load, Delete and Save act on the name in it.
//
// SqdspCombo.attach(input, opts): opts.names() the names to list; opts.panelClass / opts.optionClass / opts.wrapClass the
// page's own classes for the open list, so it looks as that page's dropdowns do (the classic page: its skin's
// custom-select classes); opts.onPick(name). The list opens under the box (over it where there is no room below), on top
// of everything, and closes on a pick, Escape, a press elsewhere, a scroll or a resize. Arrow keys move in it, Enter picks.

var SqdspCombo = (function () {
    var CSS = '.sqdsp-combo{position:relative;display:inline-flex;align-items:center;max-width:100%;box-sizing:border-box}'
        + '.sqdsp-combo>input{flex:1 1 auto;min-width:0;box-sizing:border-box;padding-right:30px!important}'
        + '.sqdsp-combo-btn{position:absolute;right:2px;top:50%;transform:translateY(-50%);width:26px;height:26px;padding:0;margin:0;'
        + 'border:0;background:transparent;color:inherit;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;opacity:.8}'
        + '.sqdsp-combo-btn:hover,.sqdsp-combo-btn:focus-visible{opacity:1}'
        + '.sqdsp-combo-pop{position:fixed!important;z-index:2147482000!important;box-sizing:border-box}'
        + '.sqdsp-combo-pop .sqdsp-combo-list{position:static!important;max-height:240px!important;overflow-y:auto!important;display:block!important;width:100%!important}'
        + '.sqdsp-combo-pop .sqdsp-combo-opt{cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
        + '.sqdsp-combo.native>.sqdsp-combo-sel{position:absolute;left:0;top:0;width:100%;height:100%;margin:0;box-sizing:border-box}'
        + '.sqdsp-combo.native>input{position:relative;z-index:1;flex:0 0 auto;width:calc(100% - 34px)!important;padding-right:8px!important;'
        + 'border-color:transparent!important;border-right-width:0!important;background-clip:padding-box!important}';
    var started = false, open = null;
    function start() {
        if (started) return;
        started = true;
        var st = document.createElement('style');
        st.textContent = CSS;
        (document.head || document.documentElement).appendChild(st);
        document.addEventListener('mousedown', function (e) { if (open && !open.contains(e.target)) close(); }, true);
        document.addEventListener('touchstart', function (e) { if (open && !open.contains(e.target)) close(); }, { capture: true, passive: true });
        window.addEventListener('resize', close);
        window.addEventListener('scroll', function (e) { if (open && !(open.pop.contains(e.target))) close(); }, true);
    }
    function close() {
        if (!open) return;
        var o = open;
        open = null;
        if (o.pop.parentNode) o.pop.parentNode.removeChild(o.pop);
        if (o.input) o.input.setAttribute('aria-expanded', 'false');
    }
    function attach(input, opts) {
        start();
        opts = opts || {};
        var wrap = document.createElement('span');
        wrap.className = 'sqdsp-combo';
        input.parentNode.insertBefore(wrap, input);
        wrap.appendChild(input);
        input.setAttribute('role', 'combobox');
        input.setAttribute('aria-autocomplete', 'list');
        input.setAttribute('aria-expanded', 'false');
        input.setAttribute('autocomplete', 'off');
        if (opts.native) return nativeList(input, wrap, opts);
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sqdsp-combo-btn';
        btn.tabIndex = -1;
        btn.setAttribute('aria-label', opts.label || 'Presets');
        btn.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M7 10l5 5 5-5z"/></svg>';
        wrap.appendChild(btn);
        var me = { input: input, pop: null, contains: function (n) { return wrap.contains(n) || (me.pop && me.pop.contains(n)); } };
        function pick(name) {
            input.value = name;
            close();
            input.dispatchEvent(new Event('input', { bubbles: true }));
            if (typeof opts.onPick === 'function') opts.onPick(name);
            input.focus();
        }
        function show() {
            var names = (typeof opts.names === 'function' ? opts.names() : []) || [];
            openList(me, wrap, names.map(function (n) { return { text: n, value: n }; }), input.value.trim(), function (it) { pick(it.text); }, opts);
        }
        btn.addEventListener('mousedown', function (e) { e.preventDefault(); });
        btn.addEventListener('click', function () { if (open === me) close(); else show(); });
        input.addEventListener('keydown', function (e) {
            if (e.key === 'ArrowDown' && open !== me) { e.preventDefault(); show(); return; }
            listKeys(me, e);
        }, true);
        return { close: close, show: show, wrap: wrap };
    }
    // THE NATIVE FORM (opts.native; the SqueezeDSP page, whose every other list is a native select: Simon 2026-12-10, "on web
    // the Preset loader uses a different look to the other dropbox selectors so this should change to be like those. Keep
    // classics as they are"): a select the box's size under the box, so the frame and arrow are a select's;
    // the box covers all but the arrow, so typing goes in the box and a press on the arrow opens the system's own list (a
    // phone's picker), the box's name marked in it. The select's own text lies under the box (the box's background inside
    // its clear 1px edge, so the select's frame shows); a transparent text would take the arrow with it (it is drawn in the
    // text's colour). The names are read again as it opens; no names, the select is greyed.
    // A pick puts the name in the box (no focus: a phone's keyboard stays down).
    function nativeList(input, wrap, opts) {
        wrap.classList.add('native');
        var sel = document.createElement('select');
        sel.className = 'sqdsp-combo-sel';
        sel.tabIndex = -1;
        sel.setAttribute('aria-label', opts.label || 'Presets');
        wrap.insertBefore(sel, input);
        function fill() {
            var names = (typeof opts.names === 'function' ? opts.names() : []) || [], cur = input.value.trim();
            // the options rebuilt only when the names change: the pages read the settings again every few seconds, and a
            // rebuild closes a list the user has open
            var sig = JSON.stringify(names);
            if (sel.sqdspNames !== sig) {
                sel.sqdspNames = sig;
                sel.textContent = '';
                var none = sel.appendChild(document.createElement('option'));
                none.value = '';
                none.disabled = none.hidden = true;
                names.forEach(function (n) { var o = sel.appendChild(document.createElement('option')); o.value = o.textContent = n; });
            }
            sel.value = names.indexOf(cur) >= 0 ? cur : '';
            sel.disabled = !names.length;
        }
        ['mousedown', 'touchstart', 'focus'].forEach(function (ev) { sel.addEventListener(ev, fill, { passive: true }); });
        input.addEventListener('input', function () { if (document.activeElement !== sel) fill(); });
        sel.addEventListener('change', function () {
            var name = sel.value;
            if (!name) return;
            input.value = name;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            if (typeof opts.onPick === 'function') opts.onPick(name);
        });
        input.addEventListener('keydown', function (e) {
            if (e.key !== 'ArrowDown' || !sel.showPicker) return;
            fill();
            if (sel.disabled) return;
            e.preventDefault();
            try { sel.showPicker(); } catch (x) { sel.focus(); }
        });
        fill();
        return { close: function () {}, show: function () { fill(); try { sel.showPicker(); } catch (x) { sel.focus(); } }, wrap: wrap, refresh: fill };
    }
    // the list, shared by both forms: items [{text, value}], the current value marked; onPick(item)
    function openList(me, anchor, items, current, onPick, opts) {
        close();
        if (!items.length) return;
        var pop = document.createElement('div');
        pop.className = 'sqdsp-combo-pop ' + (opts.wrapClass || '');
        var list = pop.appendChild(document.createElement('div'));
        list.className = 'sqdsp-combo-list ' + (opts.panelClass || '');
        list.setAttribute('role', 'listbox');
        var focus = null;
        items.forEach(function (it) {
            var o = list.appendChild(document.createElement('div'));
            o.className = 'sqdsp-combo-opt ' + (opts.optionClass || '');
            o.setAttribute('role', 'option');
            o.textContent = it.text;
            o.sqdspItem = it;
            if (it.value === current) { o.classList.add('is-selected'); o.setAttribute('aria-selected', 'true'); focus = o; }
            o.addEventListener('mousedown', function (e) { e.preventDefault(); });
            o.addEventListener('click', function () { close(); onPick(it); });
        });
        document.body.appendChild(pop);
        me.pop = pop;
        me.pickItem = onPick;
        open = me;
        if (me.input) me.input.setAttribute('aria-expanded', 'true');
        // under the box, as wide as it; above it where there is no room below; inside the window
        var r = anchor.getBoundingClientRect(), vh = window.innerHeight, vw = document.documentElement.clientWidth;
        pop.style.width = r.width + 'px';
        pop.style.left = Math.max(4, Math.min(r.left, vw - r.width - 4)) + 'px';
        var h = pop.offsetHeight;
        if (r.bottom + 2 + h > vh - 4 && r.top - 2 - h >= 4) pop.style.top = (r.top - 2 - h) + 'px';
        else pop.style.top = (r.bottom + 2) + 'px';
        (focus || list.firstChild).classList.add('has-focus');
        if (focus) focus.scrollIntoView({ block: 'nearest' });
    }
    // arrow keys, Enter and Escape in an open list (either form)
    function listKeys(me, e) {
        if (open !== me) return false;
        var all = [].slice.call(me.pop.querySelectorAll('.sqdsp-combo-opt')), at = all.findIndex(function (o) { return o.classList.contains('has-focus'); });
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (at >= 0) all[at].classList.remove('has-focus');
            at = Math.max(0, Math.min(all.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)));
            all[at].classList.add('has-focus');
            all[at].scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'Enter' && at >= 0) {
            e.preventDefault();
            e.stopPropagation();
            var it = all[at].sqdspItem;
            close();
            me.pickItem(it);
        } else if (e.key === 'Escape') {
            e.preventDefault();
            close();
        } else return false;
        return true;
    }
    return { attach: attach, close: close };
})();
