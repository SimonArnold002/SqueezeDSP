// SqueezeDSP fork (0.1.72.77): ONE WAY TO ASK, BOTH PAGES (the classic page and the SqueezeDSP page load this copy).
// Simon 2026-12-10: "the browser is asking a question so this is overriding our own material things", "material has its
// own setting that pops up to remiind a user of unsaved edits on settings page", "could that not invoked here?". The
// browser's own question (confirm) is never used: a browser that does not show it answers Cancel at once, so a tap did
// nothing ("i could not then switch views").
//
// SqdspAsk.ask(text, choices, own): choices [[value, label, class], ...], the last one = Cancel; answers a Promise with
// a value. Inside Material's dialog: MATERIAL'S OWN QUESTION (its window's confirm(text, yes, no, other), measured on
// 6.5.1: Save = 1, Cancel = 0, the third button = 2, a two-button "yes" = true). Escape or a tap beside it closes it
// WITHOUT AN ANSWER (measured): a question closed unanswered is Cancel, and its late answer, if any, is ignored.
// Anywhere else: own(text, choices), the page's own box.
//
// SqdspAsk.track(isDirty, saveBody): Material's close, Home and back (which closes) ask Material's own "Some settings
// were changed. Do you want to save them?" while iframeInfo.settingModified is set; the returned note() keeps it in step
// with the page's changes waiting for a Save. Material's Save there sends forms.settingsForm.submit() and removes the
// frame 100 ms later (iframe-dialog.js confirmClose): a form by that NAME (no id: Material's settings-page tools look for
// the id) whose submit sends saveBody() as a request that outlives the page (fetch keepalive). Outside Material: nothing.
var SqdspAsk = (function () {
    function material() {
        try {
            var p = window.parent;
            if (!p || p === window || !window.frameElement || window.frameElement.id !== 'embeddedIframe') return null;
            if (!p.bus || typeof p.confirm !== 'function' || p.confirm.length < 2) return null;
            return p;
        } catch (e) { return null; }
    }
    function dialogs(p) {
        try { return p.document.querySelectorAll('.v-dialog--active').length; } catch (e) { return 0; }
    }
    function ask(text, choices, own) {
        var p = material();
        if (!p || choices.length < 2 || choices.length > 3) return own(text, choices);
        var last = choices[choices.length - 1][0];
        return new Promise(function (resolve) {
            var over = false, before = dialogs(p), seen = false, watch = 0;
            function done(v) {
                if (over) return;
                over = true;
                clearInterval(watch);
                resolve(v);
            }
            var q;
            try {
                q = choices.length === 3 ? p.confirm(text, choices[0][1], choices[2][1], choices[1][1])
                                         : p.confirm(text, choices[0][1], choices[1][1]);
            } catch (e) { q = null; }
            if (!q || typeof q.then !== 'function') { over = true; own(text, choices).then(resolve); return; }
            q.then(function (r) {
                done(r === 1 || r === true ? choices[0][0] : (r === 2 && choices.length === 3 ? choices[1][0] : last));
            });
            // closed unanswered: Cancel (a button's answer comes as the dialog closes, so a moment is left for it)
            watch = setInterval(function () {
                if (over) { clearInterval(watch); return; }
                if (dialogs(p) > before) { seen = true; return; }
                if (seen) { clearInterval(watch); setTimeout(function () { done(last); }, 300); }
            }, 100);
        });
    }
    function track(isDirty, saveBody) {
        var p = material();
        if (!p) return function () {};
        var f = document.createElement('form');
        f.name = 'settingsForm';
        f.style.display = 'none';
        f.submit = function () {
            var b = saveBody();
            if (!b) return;
            try {
                fetch('/jsonrpc.js', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: b });
            } catch (e) {}
        };
        (document.body || document.documentElement).appendChild(f);
        return function note() {
            try { if (p.iframeInfo) p.iframeInfo.settingModified = !!isDirty(); } catch (e) {}
        };
    }
    // SqdspAsk.guardPlayer(isDirty, leave): MATERIAL'S OWN PLAYER SWITCH (its title bar menu) asks first (Simon 2026-12-10:
    // "is there no solution to that other than loose settings as the prompt doesnt open in apps like LyrPlay"). Material's
    // setPlayer reloads the frame at the other player asking nothing, so only the browser's own question stopped it, and an
    // app's web view never shows that one (measured in WebKit: the frame simply reloaded, the change lost). While changes
    // wait for a Save, leave(go) asks the page's question (Material's dialog) and go() runs Material's own switch.
    // The wrapper is made in Material's window (it may run as this page goes), finds this page through a hook it keeps,
    // and Material's own method is put back when this page goes (pagehide). Anything it cannot find: Material's switch as it is.
    // A SWITCH IS NOT A PAGE (Simon 2026-12-11: "If I switch player its counting as a new page and when navtaing back with
    // materials back its taking two clicks"): Material's switch clears its back list, then gives the frame a new address,
    // which its iframeLoaded counts as a page opened inside the frame, so its back showed the player before. The address
    // it picked is loaded by its own replace instead (navigate(url, true), as the interface switch, sqdspReplace): in the
    // same turn, before Vue touches the frame, the old src is put back (a later switch reads the loaded page's address).
    function guardPlayer(isDirty, leave) {
        var p = material();
        if (!p) return;
        try {
            var el = p.document.getElementById('iframe-page'), vm = el && el.__vue__;
            if (!vm || typeof vm.setPlayer !== 'function' || typeof p.eval !== 'function') return;
            var orig = vm.setPlayer.sqdspOrig || vm.setPlayer;
            var hook = { dirty: isDirty, leave: leave, win: window };
            var wrap = p.eval('(function (orig, hook) { var go = function (self, args) { var player = args[0], was = self.src,'
                + ' swap = !!(player && player.id !== self.playerId && typeof self.navigate === "function"), r = orig.apply(self, args), to = self.src;'
                + ' if (swap) { try { self.src = was; self.navigate(to, true); } catch (e) { self.src = to; } } return r; };'
                + ' var f = function (player) { var self = this, args = arguments, ask = false;'
                + ' try { ask = !!(player && player.id !== self.playerId && hook.win && !hook.win.closed && hook.win.document && hook.dirty()); } catch (e) { ask = false; }'
                + ' if (!ask) { return go(self, args); }'
                + ' try { self.choiceMenu = { show: false, x: self.choiceMenu ? self.choiceMenu.x : 0 }; } catch (e) {}'
                + ' try { hook.leave(function () { go(self, args); }); } catch (e) { return go(self, args); } };'
                + ' f.sqdspOrig = orig; return f; })')(orig, hook);
            vm.setPlayer = wrap;
            window.addEventListener('pagehide', function () {
                hook.win = null;
                try { if (vm.setPlayer === wrap) vm.setPlayer = orig; } catch (e) {}
            });
        } catch (e) {}
    }
    // SqdspAsk.placePlayerMenu(): MATERIAL'S PLAYER MENU (its title bar's) BELOW ITS BARS' TOP (Simon 2026-12-11: "The player
    // switcher on phone is still opening to high so top player is obscured"). Material opens it 10px from the window's top
    // (iframe-dialog.js 795, :position-y="10"), also where its bars are pushed down to clear a phone's status bar (its
    // topPad), so the first player sat under the clock. As the title is pressed, before Material opens the menu: the
    // menu moved down by as much as the bars are (nothing where they are not), its list scrolling inside what is left. Only
    // that one menu's element; anything not found: the menu as Material places it.
    function placePlayerMenu() {
        var p = material();
        if (!p) return;
        function place(e) {
            try {
                if (!e.target || !e.target.closest || !e.target.closest('#iframe-toolbar .v-toolbar__title')) return;
                var d = p.document, bar = d.querySelector('#iframe-toolbar .v-toolbar__content');
                var el = d.getElementById('iframe-page'), vm = el && el.__vue__;
                var menu = vm && vm.$children.filter(function (c) { return c.positionY === 10 && c.$refs && c.$refs.content; })[0];
                if (!bar || !menu) return;
                var down = Math.max(0, Math.round(bar.getBoundingClientRect().top)), st = menu.$refs.content.style;
                st.marginTop = down ? down + 'px' : '';
                st.maxHeight = down ? 'calc(100vh - ' + (down + 24) + 'px)' : '';
            } catch (err) {}
        }
        try {
            p.document.addEventListener('click', place, true);
            window.addEventListener('pagehide', function () {
                try { p.document.removeEventListener('click', place, true); } catch (e) {}
            });
            // (a page the browser kept and shows again)
            window.addEventListener('pageshow', function (e) {
                if (e.persisted) { try { p.document.addEventListener('click', place, true); } catch (err) {} }
            });
        } catch (e) {}
    }
    return { ask: ask, track: track, material: material, guardPlayer: guardPlayer, placePlayerMenu: placePlayerMenu };
})();
