/*---------------------------------------------------
Utility Functions
-----------------------------------------------------*/

// MATERIAL'S LOOK BEFORE THE PAGE DRAWS, AND NO ANIMATION UNTIL MATERIAL HAS DONE (0.1.72.77; Simon 2026-12-09, Extras:
// "its redrawing everything very oddly. and butons chnage in size on redraw"). Material shows its dialog's frame at its
// 500 ms timer, before this page has loaded (iframe-dialog.js startLoadTimer), and only at the frame's load copies its
// colours onto the page and adds its touch and dark classes to the body (applyModifications 586-600, copyVars 542-565).
// This page's buttons carry transition-duration 0.4s for every property and its body a 0.3s background (sqdsp_all.css),
// so the page was seen restyling to Material's look, its buttons shrinking and its background fading. This file is the
// first script the page runs (index.html, before the page itself is read): the same colours and classes, from the same
// place, now; and transitions off (sqdsp_all.css html.sqdsp-hold) until two frames after the load, when Material's own
// load step has run. Outside Material's dialog: the hold only.
// DRAWN WHOLE, NEVER IN STAGES (Simon 2026-12-10: Material's switch reloads the page, "I feel you likely can make it
// smoother"): the page also stays hidden (sqdsp_all.css html.sqdsp-wait) until it has loaded and been dressed, the
// player's settings have been drawn and the player list has come (sqdspDrawn), at most 1.5 s
var SQDSP_DRAWN = { load: false, settings: false, players: false };
function sqdspDrawn(part) {
    SQDSP_DRAWN[part] = true;
    if (SQDSP_DRAWN.load && SQDSP_DRAWN.settings && SQDSP_DRAWN.players) document.documentElement.classList.remove('sqdsp-wait');
}
(function () {
    var root = document.documentElement;
    root.classList.add('sqdsp-hold');
    root.classList.add('sqdsp-wait');
    setTimeout(function () { root.classList.remove('sqdsp-wait'); }, 1500);
    window.addEventListener('load', function () {
        requestAnimationFrame(function () { requestAnimationFrame(function () {
            root.classList.remove('sqdsp-hold');
            sqdspDrawn('load');
        }); });
    });
    var pw = null, page = null;
    try { pw = window.parent !== window && window.parent.document ? window.parent : null; } catch (e) { pw = null; }
    try { page = pw && pw.document.getElementById('iframe-page'); } catch (e) { page = null; }
    if (!page) { return; }
    try {
        var cs = pw.getComputedStyle(page);
        ['--std-font-size', '--background-color', '--primary-color', '--accent-color', '--pq-current-color',
         '--inverted-text-color', '--popup-background-color', '--list-hover-color', '--text-color', '--icon-color',
         '--dark-text-color', '--light-text-color', '--menu-dlg-shadow', '--all-pad', '--scrollbar-thumb-color',
         '--std-scrollbar-thumb-color', '--scrollbar-thumb-hover-color', '--std-scrollbar-thumb-hover-color',
         '--list-item-border-color'].forEach(function (n) {
            var v = cs.getPropertyValue(n);
            if (v) { root.style.setProperty(n, v); }
        });
    } catch (e) {}
    try {
        var body = document.body;
        if (body) {
            body.classList.add(pw.document.body.classList.contains('msk-is-touch') ? 'msk-is-touch' : 'msk-is-non-touch');
            if (pw.app && pw.app.$store && pw.app.$store.state.darkUi) { body.classList.add('theme--dark'); }
        }
    } catch (e) {}
}());

// (the page as wide whether it scrolls or not: js/sqdsp_width.js, shared with the SqueezeDSP page)

function replaceNull(ValueToCheck, DefaultValue) {
    if (!ValueToCheck) return DefaultValue;
    else return ValueToCheck;
}

// Sets a <select> from the settings. LMS's skin header dresses every select with custom-select once the
// page has loaded, and that widget redraws only on a change event or its own setter, so a plain .value
// write left the old text showing (Upsample precision showed 20-bit with 33 stored and in use). Its setter
// redraws without a change event, so nothing is marked unsaved. A value no option has takes the fallback.
// SqueezeDSP fork (0.1.72.77): this page reloaded at another address (the interface switch) as MATERIAL replaces its frame,
// so its back arrow still closes the dialog (Simon 2026-12-10: "if I use materials back I am having to go back mulitple
// this should not happen"). Material counts a load at an address it did not ask for as a page opened from inside the
// frame, and its back then steps back through the browser's history, which a replace never added to: one press did
// nothing visible, or showed the first player again. Its dialog's own replace (navigate(url, true), iframe-dialog.js)
// marks the load as a replace. Outside Material's dialog: a plain replace.
function sqdspReplace(url) {
    try {
        const dlg = window.frameElement && window.frameElement.id === 'embeddedIframe' && window.parent.document.getElementById('iframe-page');
        const v = dlg && dlg.__vue__;
        if (v && v.show && typeof v.navigate === 'function') { v.navigate(new URL(url, window.location.href).href, true); return; }
    } catch (e) {}
    window.location.replace(url);
}

// SqueezeDSP fork (0.1.72.77): THE PAGE'S OWN QUESTION, never the browser's (Simon 2026-12-10: "the browser is asking a
// question so this is overriding our own material things"; a confirm() a browser does not show answers Cancel at once,
// so a tap did nothing: "i could not then switch views"). As the SqueezeDSP page asks (sqdsp_live.js ask): a box over
// the page, its buttons [value, label, class]; Escape or a tap outside = the last; answers a Promise with the value.
// Inside Material's dialog Material's own question instead (js/sqdsp_ask.js, Simon: "could that not invoked here?").
function sqdspAsk(text, choices) {
    // inside Material's dialog: Material's own question (js/sqdsp_ask.js); anywhere else this page's box
    return typeof SqdspAsk !== 'undefined' ? SqdspAsk.ask(text, choices, sqdspOwnAsk) : sqdspOwnAsk(text, choices);
}
function sqdspOwnAsk(text, choices) {
    return new Promise(function (resolve) {
        const back = document.createElement('div');
        back.className = 'sqdsp-askback';
        const box = back.appendChild(document.createElement('div'));
        box.className = 'sqdsp-askbox';
        box.setAttribute('role', 'alertdialog');
        box.setAttribute('aria-modal', 'true');
        // the page's own colour under the box's tint (inside Material: Material's)
        let bg = getComputedStyle(document.body).backgroundColor;
        if (!bg || bg === 'transparent' || /rgba\(.*, 0\)$/.test(bg)) bg = getComputedStyle(document.documentElement).backgroundColor;
        if (bg && bg !== 'transparent' && !/rgba\(.*, 0\)$/.test(bg)) box.style.backgroundColor = bg;
        const msg = box.appendChild(document.createElement('p'));
        msg.className = 'sqdsp-askmsg';
        msg.textContent = text;
        const row = box.appendChild(document.createElement('div'));
        row.className = 'sqdsp-askbtns';
        const last = choices[choices.length - 1][0];
        function key(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(last); } }
        function done(v) {
            document.removeEventListener('keydown', key, true);
            if (back.parentNode) back.parentNode.removeChild(back);
            resolve(v);
        }
        choices.forEach(function (c) {
            const b = row.appendChild(document.createElement('button'));
            b.type = 'button';
            b.className = 'sqdsp-click button ' + (c[2] || '');
            b.textContent = c[1];
            b.dataset.v = c[0];
            b.addEventListener('click', function () { done(c[0]); });
        });
        back.addEventListener('click', function (e) { if (e.target === back) done(last); });
        document.addEventListener('keydown', key, true);
        document.body.appendChild(back);
        row.firstChild.focus();
    });
}

// Leaving this page or this player by the page's own ways (the view switch, the Player dropdown) with changes waiting for
// a Save: asked first, as the SqueezeDSP page asks (its leaveGuard): Save (red, as the rows' own) / Don't save / Cancel.
// go() at once when nothing waits, once saved, or on Don't save; stay() on Cancel or a save that failed ("Not saved" shown).
let SQDSP_ASKING = false;
var SQDSP_NOTE = null;   // Material's close question kept in step (sqdsp_init.js)
function sqdspLeaveGuard(go, stay) {
    if (SQDSP_ASKING) return;
    if (typeof sqdspWaiting !== 'function' || !sqdspWaiting()) { go(); return; }
    SQDSP_ASKING = true;
    const L = (typeof SQDSP_L !== 'undefined' && SQDSP_L) || {};
    sqdspAsk(L.leaveAsk || 'Your settings are not saved and will be lost.',
        [['save', L.apply || 'Save', 'sqdsp-save'], ['lose', L.dontSave || "Don't save"], ['cancel', L.cancel || 'Cancel']]).then(function (v) {
        if (v === 'save') {
            SqueezeDSPSaveAll(function (ok) {
                SQDSP_ASKING = false;
                if (ok) go(); else if (stay) stay();
            });
            return;
        }
        SQDSP_ASKING = false;
        if (v === 'lose') go(); else if (stay) stay();
    });
}

// SqueezeDSP fork (0.1.72.77): a select built after the page loaded (a PEQ band's type) is dressed the way the classic
// skin dresses every select at load: its own selectMutation (destroy all, styleSelects again; the skin's inline script),
// so it looks and works like Load preset's (Simon 2026-12-10: "follow how the others work nothing should be any
// different these are standard selection menus"). Deferred, as a type change rebuilds the bands inside the dressed
// select's own change event. Before the skin's load pass (no window.customSelects) that pass dresses it.
let sqdspDressTimer = 0;
function sqdspDressSelects() {
    if (typeof selectMutation !== 'function' || !window.customSelects) return;
    clearTimeout(sqdspDressTimer);
    sqdspDressTimer = setTimeout(function () { selectMutation(); }, 0);
}

// SqueezeDSP fork (0.1.72.77): THE SKIN'S DROPDOWNS OPEN WHERE THERE IS ROOM (Simon 2026-12-10: "These selector should
// decide which way it opens directionally dependant on screen location as its opening off screen by defualt and I am
// seeing numbers from the settings underneath it"): the skin's list always opens under its box (custom-select.css
// top: 100%, z-index 1, at most 10.7em), so inside the PEQ bands' own scrolling box it was cut off by that box, a band's
// number boxes showed through it, and near the window's foot it went under the pinned support links or off the window.
// An open list is placed on the window instead (fixed, at its box's left and width, over everything: sqdsp_all.css):
// under its box where the whole list fits above the pinned links, else above it where there is more room, never taller
// than that room (then it scrolls). Placed on the window, it would part from its box on a scroll, so a scroll of the page or of a
// box closes it, as a phone's own dropdown does; its own list scrolling does not. Closed, the skin's own style is back.
// The skin's open handler only scrolls Material's settings page. Material's own style for the classic skin (mods.min.css,
// which it adds to the page) holds an open list at top: 30px !important, overflow-y: visible !important, so the place is
// set as !important on the list itself, the one thing that outranks it.
const SQDSP_LIST_STYLE = ['position', 'left', 'width', 'top', 'bottom', 'max-height', 'overflow-y'];
let sqdspListOpenedAt = 0;
document.addEventListener('custom-select:open', function (e) {
    const c = e.target, cs = c && c.customSelect, p = cs && cs.panel;
    if (!p || !c.getBoundingClientRect) return;
    const r = c.getBoundingClientRect();
    const foot = document.querySelector('.sqdsp-support');
    const pinned = foot && getComputedStyle(foot).position === 'fixed';
    const limit = pinned ? Math.min(window.innerHeight, foot.getBoundingClientRect().top) : window.innerHeight;
    // the whole list, as Material shows it (its style lets an open list run its full length)
    const want = p.scrollHeight;
    const below = limit - r.bottom - 4, above = r.top - 4;
    const up = want > below && above > below;
    const set = function (k, v) { p.style.setProperty(k, v, 'important'); };
    set('position', 'fixed');
    set('left', r.left + 'px');
    set('width', r.width + 'px');
    set('max-height', Math.max(0, Math.min(want, up ? above : below)) + 'px');
    set('overflow-y', 'auto');
    set('top', up ? 'auto' : r.bottom + 'px');
    set('bottom', up ? (window.innerHeight - r.top) + 'px' : 'auto');
    c.classList.toggle('sqdsp-up', up);
    sqdspListOpenedAt = Date.now();
}, true);
document.addEventListener('custom-select:close', function (e) {
    const cs = e.target && e.target.customSelect, p = cs && cs.panel;
    if (!p) return;
    SQDSP_LIST_STYLE.forEach(function (k) { p.style.removeProperty(k); });
    e.target.classList.remove('sqdsp-up');
}, true);
window.addEventListener('scroll', function (e) {
    const t = e.target;
    // (the browser's own scroll of a just-tapped box into view, and the list's own, leave it open)
    if (Date.now() - sqdspListOpenedAt < 400 || (t && t.closest && t.closest('.custom-select-panel'))) return;
    (window.customSelects || []).forEach(function (cs) { if (cs.open) cs.open = false; });
}, true);

function setSelectValue(el, value, fallback) {
    if (!el) return;
    const want = String(value);
    const has = Array.prototype.some.call(el.options, o => o.value === want);
    if (has || fallback !== undefined) el.value = has ? want : String(fallback);
    if (el.customSelect) el.customSelect.value = el.value;
}

function iSlide(myObj) {
    myVal = document.getElementById('val_' + myObj.id);
    var mySlideName = myObj.id;
    
    if (mySlideName.endsWith("freq") || mySlideName.endsWith("Frequency")) {
        myVal.value = logScaleMapper(myObj.value);
    } else {
        myVal.value = myObj.value;
    }
    
    document.getElementById(myObj.id + 'Bubble').style.display = 'none';    
    NewFieldValue(myObj.id, myVal, false);
}

function SliderReset() {
    try {
        this.value = 0;
        myVal = document.getElementById('val_' + this.id);
        myVal.value = this.value;
        NewFieldValue(this.id, myVal, false);
    } catch {
        alert('Error on SliderReset');
    }
}

function LocalClearSettings() {
    // the output format, upsampling, DSD decoding, DSD out and Exact track length are how the player is fed, not DSP
    // settings: Reset keeps them
    const keepKeys = ['OutputFormat', 'Upsample', 'UpsamplePCMFilterCD', 'UpsamplePCMFilterHiRes', 'UpsampleTarget', 'UpsampleMax',
                      'UpsampleDSDRate', 'UpsampleDSDSource', 'UpsampleFilterCD', 'UpsampleFilterHiRes', 'DSDCutoff', 'DSDGain', 'DSDOut', 'DSDOutMod', 'DSDOutDSP',
                      'DSDIntegrator', 'ExactLength'];
    const kept = {};
    keepKeys.forEach(k => { if (SqueezeDSPData.Client && SqueezeDSPData.Client[k] !== undefined) kept[k] = SqueezeDSPData.Client[k]; });
    InitialiseSqueezeDSPData();
	SqueezeDSPData.Client.Bypass = 0;  // Reset clears settings but stays active
    Object.keys(kept).forEach(k => { SqueezeDSPData.Client[k] = kept[k]; });
    LocalUpdateSettings();
    highlightMatchingOption('sel_FIRWavFile', 'None');
}

// The Reset button (Simon 2026-11-25: "reset should reset it should not need a save"): every DSP setting back to a new
// player's (LocalClearSettings, which a preset's load also uses, so it saves nothing itself) and SAVED AT ONCE, as the
// SqueezeDSP page's Reset; anything else waiting goes in the same save
function LocalResetSettings() {
    LocalClearSettings();
    SqueezeDSPSaveAll();
}

function SwitchCheckbox(myElement, InvertToggle = false) {
    if (myElement.checked) {
        if (!InvertToggle) myElement.value = 1;
        else myElement.value = 0;
    }
    
    if (!myElement.checked) {
        if (InvertToggle) myElement.value = 1;
        else myElement.value = 0;
    }
}