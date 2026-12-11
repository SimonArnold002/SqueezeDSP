/*---------------------------------------------------
Core UI Controls and Display Logic
-----------------------------------------------------*/

function logParentTheme() {
    const body = document.body;
    const textColor = getComputedStyle(body).color;
    
    console.log('=== THEME DETECTION LOG ===');
    console.log('Body classes:', body.className);
    console.log('Body computed color:', textColor);
    
    // Simple rule: if text color is light, we're in dark mode. If dark, we're in light mode.
    const rgb = textColor.match(/\d+/g);
    let isDark = false;
    
    if (rgb && rgb.length >= 3) {
        const [r, g, b] = rgb;
        const brightness = (r * 299 + g * 587 + b * 114) / 1000;
        isDark = brightness > 128; // Light text = dark theme
    }
    
    console.log('Decision: Using', isDark ? 'DARK' : 'LIGHT', 'theme based on text color');
    return isDark ? 'dark' : 'light';
}


function refreshPresetList(done) {
    SqueezeDSPGetList(function(data) {
        LocalBuildList('Preset', data);
        LocalShowCurrentPreset();
        if (typeof done === 'function') done();
    });
}

// THE PLAYER'S CURRENT PRESET (its Last_preset: a path after a Load, a name after a Save; else its Preset, a path), by name
function sqdspCurrentPreset() {
    const c = (SqueezeDSPData && SqueezeDSPData.Client) || {};
    const v = String(c.Last_preset || c.Preset || '');
    return /^(none|-)?$/i.test(v) ? '' : sqdspPresetName(v);
}
// the presets' names, as the Load list holds them
function sqdspPresetNames() {
    const sel = document.getElementById('sel_Preset');
    return sel ? [].filter.call(sel.options, function (o) { return o.value && o.value !== '-'; }).map(function (o) { return o.textContent; }) : [];
}
// a preset's file by its name (the hidden list's), or '' for a name that is no preset
function sqdspPresetPath(name) {
    const sel = document.getElementById('sel_Preset');
    const o = sel ? [].filter.call(sel.options, function (x) { return x.value && x.value !== '-' && x.textContent === name; })[0] : null;
    return o ? o.value : '';
}
// the name box on the current preset (unless a name is being typed there), and the buttons for what is in it
function LocalShowCurrentPreset() {
    const box = document.getElementById('edt_NewPreset');
    if (box && !box.dataset.typed && document.activeElement !== box) box.value = sqdspCurrentPreset();
    LocalPresetButtons();
}
// Load and Delete for a preset that is there, Save for any name
function LocalPresetButtons() {
    const box = document.getElementById('edt_NewPreset');
    const name = box ? box.value.trim() : '', there = !!(name && sqdspPresetPath(name));
    ['btn_LoadPreset', 'btn_DeletePreset'].forEach(function (id) { const b = document.getElementById(id); if (b) b.disabled = !there; });
    const sv = document.getElementById('btn_SavePreset');
    if (sv) sv.disabled = !name;
}
// Load: the preset named in the box, applied and saved to the player (its file read, the player's settings made from it)
function LocalLoadPreset() {
    const box = document.getElementById('edt_NewPreset');
    const path = sqdspPresetPath(box ? box.value.trim() : '');
    if (!path) return;
    SqueezeDSPFetchPresetSettings(path, [
        function () { SqueezeDSPData.Client.Last_preset = path; },
        function () { box.value = sqdspPresetName(path); delete box.dataset.typed; },
        LocalUpdateSettings,
        function () { SqueezeDSPSaveAll(); },
        function () { DisplayAlert('Preset', 'Applied', 2000); }
    ]);
}

// the preset name box with the presets' list (js/sqdsp_combo.js), dressed as the skin's dropdowns; a name typed or picked
// stays until it is saved or the player changes (LocalShowCurrentPreset leaves it); Enter saves
function LocalPresetBox() {
    const presetBox = document.getElementById('edt_NewPreset');
    if (!presetBox || typeof SqdspCombo === 'undefined' || presetBox.closest('.sqdsp-combo')) return;
    SqdspCombo.attach(presetBox, { names: sqdspPresetNames, label: 'Presets',
        wrapClass: 'custom-select-container is-open', panelClass: 'custom-select-panel', optionClass: 'custom-select-option',
        onPick: function () { presetBox.dataset.typed = '1'; LocalPresetButtons(); } });
    LocalPresetButtons();
    presetBox.addEventListener('input', function (e) { if (e.isTrusted) presetBox.dataset.typed = '1'; LocalPresetButtons(); });
    // (this Enter ends here: the question Save asks over a preset that is there takes the focus at once, and the same press
    // would go on to its Update button)
    presetBox.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.defaultPrevented) { e.preventDefault(); LocalSavePreset(); } });
}

// SAVE, A NEW PRESET OR ONE THAT IS THERE (Simon 2026-12-10: "The save button should work for both scenarios"; over one that
// is there: "Ask first"): the name as typed or picked; the player's settings saved first, then the preset made from them
// (squeezedsp.saveas writes <name>.preset.json from what is stored; it was sent before the settings' save had landed)
function LocalSavePreset() {
    const box = document.getElementById('edt_NewPreset');
    let name = box ? box.value.trim() : '';
    if (!name || /[\\/]/.test(name)) { DisplayAlert('Preset', name ? 'Not a name' : 'Type a name', 2000); if (box) box.focus(); return; }
    function go() {
        SqueezeDSPData.Client.Last_preset = name;
        SqueezeDSPSaveAll(function (ok) {
            if (!ok) return;
            SqueezeDSPSavePreset(name, function () {
                delete box.dataset.typed;
                box.value = name;
                refreshPresetList();
                DisplayAlert('Preset', 'Saved', 2000);
            });
        });
    }
    // (a name in other capitals is that preset: on a Mac or Windows server the two are one file; 2026-12-11)
    const names = sqdspPresetNames();
    const there = names.indexOf(name) >= 0 ? name : names.filter(function (n) { return n.toLowerCase() === name.toLowerCase(); })[0];
    if (!there) { go(); return; }
    name = there;
    sqdspAsk((SQDSP_L.updateAsk || 'Update the preset %s?').replace('%s', name),
        [['update', SQDSP_L.update || 'Update'], ['cancel', SQDSP_L.cancel || 'Cancel']]).then(function (v) { if (v === 'update') go(); });
}



function LocalBuildLists(data) {
    LocalBuildList('FIRWavFile', data);
    LocalBuildList('Preset', data);
}

// a preset as the page shows it: its file's name without ".preset.json" (Simon 2026-12-10: "Presets only need to show their
// name ... ensure the mechanism will still load the file ths shortenig is purely for display purposes"): the list's values,
// what Load and Delete send, stay the file's full path; the name box gets the name, which Save turns back into the same
// file (UI_Functions.pm saveasCommand: <settings dir>/<name>.preset.json; a full path there named no file)
function sqdspPresetName(path) {
    return String(path || '').split(/[\\/]/).pop().replace(/\.preset\.json$/i, '');
}

function LocalBuildList(listType, data) {
    var select = document.getElementById("sel_" + listType);
    select.options.length = 1;
    
    var loop = data.result[listType + "_loop"];
    if (typeof loop == "object") {
        for (var j = 0; j < loop.length; j++) {
            var fullPath = loop[j][0];
            var fileName = fullPath.split(/[\\/]/).pop();
            
            var el = document.createElement("option");
            el.value = fullPath;
            el.textContent = listType === 'Preset' ? sqdspPresetName(fullPath) : fileName;
            el.dataset.fullPath = fullPath;
            
            select.appendChild(el);
        }
    }
}


function LocalUpdateSettings() {
    rebuildPEQUI('peqContainer');
    LocalDisplayVals();    
    
    myRadio = LocalSetupToggle('DSP', SqueezeDSPData.Client.Bypass, true);
    LocalSetupToggle('ExactLength', String(SqueezeDSPData.Client.ExactLength) === '1' ? 1 : 0);
    LocalSetupAll();

    myRadio = LocalSetupToggle('Loudness', replaceNull(SqueezeDSPData.Client.Loudness.enabled,0));
    ToggleControl(myRadio, 'control_Loudness', false); 
	myRadio = LocalSetupToggle('ReplayGain', replaceNull(SqueezeDSPData.Client.ReplayGain && SqueezeDSPData.Client.ReplayGain.enabled, 0));
    updateReplayGainToggle();
    
    ListenForSlide();
	GetLogSummary();
    // the engine's debug log (every player's), as the server holds it
    const debugBox = document.getElementById('DebugLog');
    if (debugBox && SqueezeDSPPlayer) debugBox.checked = !!SqueezeDSPPlayer.debugLog;
    sqdspDrawn('settings');   // the page shown whole (sqdsp_utils.js)
}

function LocalDisplayVals() {
    if (!SqueezeDSPData.Client) SqueezeDSPData.Client = {};
    DisplayVal('Delay.delay', replaceNull(SqueezeDSPData.Client.Delay.delay, 0));
    DisplayVal('Width', replaceNull(SqueezeDSPData.Client.Width, 0));
    DisplayVal('Balance', replaceNull(SqueezeDSPData.Client.Balance, 0));
    DisplayVal('Preamp', replaceNull(SqueezeDSPData.Client.Preamp, 0));
    DisplayVal('Loudness.listening_level', replaceNull(SqueezeDSPData.Client.Loudness.listening_level,85));
	// Replay Gain — use specific defaults if not set
	const rgFixed = (SqueezeDSPData.Client.ReplayGain && SqueezeDSPData.Client.ReplayGain.fixed_gain != null)
    ? SqueezeDSPData.Client.ReplayGain.fixed_gain
    : -6.0;
	document.getElementById('val_ReplayGain.fixed_gain').value = rgFixed;
	// Replay Gain Spotify gain — use specific default if not set ( spotify internal replaygain is targetting -14 LUFS, which is about -4 dB compared to the common -11 LUFS target)
	const rgSpotify = (SqueezeDSPData.Client.ReplayGain && SqueezeDSPData.Client.ReplayGain.spotify_gain != null)
    ? SqueezeDSPData.Client.ReplayGain.spotify_gain
    : -4.0;
	document.getElementById('val_ReplayGain.spotify_gain').value = rgSpotify;

	DisplayVal('FIRStrength', replaceNull(SqueezeDSPData.Client.FIRStrength, 100));

	// Crossfeed — restore radio state
	const cfVal = replaceNull(SqueezeDSPData.Client.Crossfeed, 'off');
	const cfRadio = document.querySelector(`#crossfeed-selector input[value="${cfVal}"]`);
	if (cfRadio) cfRadio.checked = true;
	setSelectValue(document.getElementById('sel_Crossfeed'), cfVal, 'off');


    // the name box and the Load list on the player's current preset (Simon 2026-12-10: "It should also default to show
    // current saved preset for that player"), unless a name is being typed there
    LocalShowCurrentPreset();
    
    const firPath = SqueezeDSPData.Client.FIRWavFile || 'none';
    highlightMatchingOption('sel_FIRWavFile', firPath);
}

function DisplayVal(ElName, MyVal) {
    try {
        document.getElementById(ElName).value = MyVal;
        document.getElementById('val_' + ElName).value = MyVal;
    } catch {
        DisplayAlert(ElName, "Function DisplayVal failing for:");
    }
}

function LocalSetupToggle(myControl, newValue, InvertToggle = false) {
    myCheck = document.getElementById(myControl);
    myCheck.value = newValue;
    
    if (myCheck.value == 1) {
        if (!InvertToggle) myCheck.checked = true;
        else myCheck.checked = false;
    }
    if (myCheck.value == 0) {
        if (InvertToggle) myCheck.checked = true;
        else myCheck.checked = false;
    }
    return myCheck;
}

// Output format: FLAC 24-bit (the default), or PCM as 24-bit WAV with its header, which only
// a player that reads the header can take (a squeezelite started with -W). A player that
// cannot take 24-bit FLAC gets no DSP at all. readclientSettings reports both (dsp_ok,
// wav_ok); the server applies the same rule whatever the page sends.
function LocalSetupOutput() {
    const can = (typeof SqueezeDSPPlayer === 'object' && SqueezeDSPPlayer) ? SqueezeDSPPlayer : { dspOk: true, wavOk: false };
    const outVal = replaceNull(SqueezeDSPData.Client.OutputFormat, 'FLAC');
    const flac = document.querySelector('#output-selector input[value="FLAC"]');
    const pcm  = document.querySelector('#output-selector input[value="PCM"]');
    const dsp  = document.getElementById('DSP');

    if (pcm) {
        pcm.disabled = !can.wavOk;
        pcm.checked = (outVal === 'PCM');
    }
    if (flac) flac.checked = (outVal !== 'PCM');
    if (dsp) dsp.disabled = !can.dspOk;

    // no line saying why a control is greyed or overridden (Simon 2026-12-10: "still text over explaining This player does not take native DSD, With the DSP rate Native on DSD")
    const toDsd = typeof srcMode === 'function' && srcMode() === 'dsd';
    const orow = document.getElementById('control_OutputFormat');
    if (orow) orow.classList.toggle('sqdsp-overridden', toDsd);
}

// The Sample Rate Converter (Upsample.pm, Configuration::dsdSpec; Simon 2026-11-03: "Call upsample Sample Rate Converter
// and we choose either DSD or PCM here"): the player's Upsample 'off', 'on' (PCM: every track to its PCM target, as
// before) or 'dsd' (every PCM track to DSD at UpsampleDSDRate, a DSD file as UpsampleDSDSource says). readclientSettings says whether each can run: PCM (up_ok: the
// stream-start hook, a known max; the engine resamples, since 0.1.72.37) and DSD (up_dsd_ok: the player lists dsf, and
// the hook; the engine takes PCM tracks up itself, with the converter's own filters, since 0.1.72.33). One that cannot
// shows as off, its button disabled with the reason on it, and the note says why when it is the one stored. PCM's rows
// (target, max rate) show with PCM, the DSD rate and its filters with DSD. PCM's own filters are on the PCM tab (its
// Resampler). The target rate is each track's own family (up_targets) or one fixed rate, the player's top (up_fixed); a
// max rate caps both, up to the player's top rate for its output (up_limits: FLAC out, WAV out), named as the server
// does (Upsample::targets).
const UPSAMPLE_MAX_RATES = [768000, 384000, 192000, 96000];
const DSD_RATE_NAMES = { 2822400: 'DSD64', 5644800: 'DSD128', 11289600: 'DSD256', 22579200: 'DSD512' };
// The engine's filters (Upsample.pm @FILTERS; 0.1.72.44, Simon 2026-11-06: "choose the filters from a drop down ... the
// name, lenght and phase"), in its order: [value, family, length, phase]. Kaiser's values as before, so a stored
// choice carries over. Each length's phases linear to minimum, the linear-leaning intermediates (80% and 70% linear,
// 2026-11-15) between.
const FILTER_PHASES = ['lin', 'int80', 'int70', 'int', 'min'];
const UPSAMPLE_FILTERS = (() => {
    const out = [];
    [['', 'Kaiser', ['short', 'long', 'xlong']], ['gauss-', 'Gaussian', ['short', 'medium', 'long']],
     ['halfband-', 'Half-band', ['']], ['slow-', 'Slow roll-off', ['']]].forEach(([pre, fam, lens]) =>
        lens.forEach(l => FILTER_PHASES.forEach(p => out.push([pre + (l ? l + '-' : '') + p, fam, l, p]))));
    out.push(['nonring', 'Non-ringing', '', '']);
    return out;
})();
const FILTER_LENGTH_NAMES = { short: 'Short', medium: 'Medium', long: 'Long', xlong: 'Extra-long' };
const FILTER_PHASE_NAMES = { lin: 'Linear', int80: 'Intermediate 80%', int70: 'Intermediate 70%', int: 'Intermediate', min: 'Minimum' };
// a filter dropdown's options, grouped by family, each named "Kaiser · Short · Linear"
function fillFilters(sel) {
    let group = null;
    UPSAMPLE_FILTERS.forEach(([v, fam, l, p]) => {
        if (!group || group.label !== fam) {
            group = sel.appendChild(document.createElement('optgroup'));
            group.label = fam;
        }
        const o = group.appendChild(document.createElement('option'));
        o.value = v;
        o.textContent = [fam, FILTER_LENGTH_NAMES[l], FILTER_PHASE_NAMES[p]].filter(Boolean).join(' · ');
    });
}
function playerCan() {
    return (typeof SqueezeDSPPlayer === 'object' && SqueezeDSPPlayer) ? SqueezeDSPPlayer
        : { dspOk: true, wavOk: false, upOk: false, upWhy: '', upTargets: '', upFixed: '', upLimits: '',
            dsdOutOk: false, upDsdOk: false, outReduced: '' };
}
// the converter's mode as stored ('off', 'on', 'dsd': Upsample::mode) and as the server runs it
function srcWant() {
    const v = String(replaceNull(SqueezeDSPData.Client.Upsample, 'off')).toLowerCase();
    return v === 'on' || v === 'dsd' ? v : 'off';
}
function srcMode() {
    const can = playerCan(), want = srcWant();
    return (want === 'on' && can.upOk) ? 'on' : (want === 'dsd' && can.upDsdOk) ? 'dsd' : 'off';
}
// what the converter to DSD does with a DSD file (Upsample::dsdSource: any case, spaces and quotes trimmed), else upsample
const DSD_SOURCES = ['upsample', 'source', 'untouched'];
function dsdSource() {
    const v = String(replaceNull(SqueezeDSPData.Client.UpsampleDSDSource, 'upsample')).replace(/^[ "]+|[ "]+$/g, '').toLowerCase();
    return DSD_SOURCES.includes(v) ? v : 'upsample';
}
// why the converter to PCM cannot run (readclientSettings up_why), and why not to DSD
function whyNoPcm(can) {
    const ids = { nomax: 'UpsampleNoMax_Help', hook: 'UpsampleNoHook_Help', reduced: 'UpsampleNoReduced_Help' };
    const el = ids[can.upWhy] ? document.getElementById(ids[can.upWhy]) : null;
    return el ? el.value : '';
}
function whyNoDsd(can) {
    if (!can.dsdOutOk) {
        const el = document.getElementById(can.outReduced ? 'DSDOutNoReduced_Help' : 'DSDOutNoDsf_Help');
        return el ? el.value : '';
    }
    return whyNoPcm(can);
}
function helpText(id) { const el = document.getElementById(id); return el ? el.value : ''; }
function LocalSetupUpsample() {
    const can = playerCan();
    const c = SqueezeDSPData.Client;
    const want = srcWant(), mode = srcMode();
    document.querySelectorAll('#src-selector input[type="radio"]').forEach(el => {
        const no = (el.value === 'on' && !can.upOk) ? whyNoPcm(can) : (el.value === 'dsd' && !can.upDsdOk) ? whyNoDsd(can) : '';
        el.disabled = (el.value === 'on' && !can.upOk) || (el.value === 'dsd' && !can.upDsdOk);
        el.checked = (el.value === mode);
        const lab = el.closest('label');
        if (lab && typeof SqdspTip !== 'undefined') SqdspTip.set(lab, no);   // why it is greyed, in the page's help box
    });
    document.querySelectorAll('.sqdsp-src-pcm').forEach(r => { r.style.display = mode === 'on' ? '' : 'none'; });
    document.querySelectorAll('.sqdsp-src-dsd').forEach(r => { r.style.display = mode === 'dsd' ? '' : 'none'; });

    // the target the server writes: one it knows, else each track's own family
    const targets = ['family', 'fixed'];
    let target = String(replaceNull(c.UpsampleTarget, 'family')).toLowerCase();
    if (!targets.includes(target)) target = 'family';
    targets.forEach(t => {
        const el = document.querySelector(`#upsample-target-selector input[value="${t}"]`);
        if (el) el.checked = (t === target);
    });

    // the max rate the server writes: one it knows, at or below the player's top rate for its output;
    // above it, or unknown, the player's own (0)
    const limits = String(can.upLimits || '').split(',').map(Number);
    const pcm = replaceNull(c.OutputFormat, 'FLAC') === 'PCM' && can.wavOk;
    const limit = (pcm ? limits[1] : limits[0]) || 0;
    let max = Number(replaceNull(c.UpsampleMax, 0));
    if (!UPSAMPLE_MAX_RATES.includes(max) || (limit && max > limit)) max = 0;
    document.querySelectorAll('#upsample-max-selector input[type="radio"]').forEach(el => {
        const v = Number(el.value);
        el.disabled = v > 0 && limit > 0 && v > limit;
        el.checked = (v === max);
    });

    // the DSD rate (Upsample::options): one of the four, in digits alone, else DSD64
    let dr = /^\d+$/.test(String(c.UpsampleDSDRate)) ? Number(c.UpsampleDSDRate) : 2822400;
    if (!DSD_RATE_NAMES[dr]) dr = 2822400;
    setChoice('dsd-rate-selector', dr, 2822400);
    const src = dsdSource();
    document.querySelectorAll('#dsd-source-selector input[type="radio"]').forEach(el => { el.checked = (el.value === src); });
    // its filters (0.1.72.33, Upsample::filters), and PCM's (0.1.72.37, Upsample::pcmFilters): a dropdown each of the
    // filter family (0.1.72.44), filled once; the stored one in any case, else the default (Kaiser short intermediate
    // 80% for a CD-rate source, short linear for hi-res)
    [['upsample-filter-cd-selector', 'UpsampleFilterCD', 'short-int80'], ['upsample-filter-hires-selector', 'UpsampleFilterHiRes', 'short-lin'],
     ['upsample-pcm-filter-cd-selector', 'UpsamplePCMFilterCD', 'short-int80'], ['upsample-pcm-filter-hires-selector', 'UpsamplePCMFilterHiRes', 'short-lin']].forEach(([id, key, def]) => {
        const sel = document.getElementById(id);
        if (!sel) return;
        if (!sel.options.length) fillFilters(sel);
        let v = String(replaceNull(c[key], def)).toLowerCase();
        if (!UPSAMPLE_FILTERS.some(f => f[0] === v)) v = def;
        sel.value = v;
    });

}

// DSD: how our engine decodes a DSF (ledger OUR OWN DSD DECODER), the player's DSDCutoff and DSDGain, shown as the engine
// takes them (LyrionDSPSettings buildConfig): unset, unreadable or out of range, its default, 30 kHz and 0 dB
function LocalSetupDSD() {
    const c = SqueezeDSPData.Client;
    const cs = c.DSDCutoff;   // (not replaceNull: None is 0, which it would take for none)
    const cut = (cs === undefined || cs === null || cs === '') ? 30000 : Number(cs);
    const gain = Number(replaceNull(c.DSDGain, 0));
    setChoice('dsd-cutoff-selector', (cut === 0 || (cut > 20000 && cut <= 60000)) ? cut : 30000, 30000);
    setChoice('dsd-gain-selector', (gain >= -24 && gain <= 12) ? gain : 0, 0);
}

// DSD Processing's Output (Configuration::dsdOut): with the converter off, a DSF goes out as PCM ('0', the default) or as
// DSD at its own rate ('1'), for a player that can have it (dsd_out_ok: it lists dsf itself, its output is not a reduced
// stream); with the converter on, the converter decides (the row shown overridden, still editable). A player that cannot
// shows DSD to PCM whatever is stored, and says why. The encoder's modulator and DSP rate as the plugin and the engine take them: the
// modulator standard unless clans or adaptive (spaces and quotes trimmed, any case), the DSP at DXD unless 176400.
function LocalSetupDSDOut() {
    const can = playerCan();
    const c = SqueezeDSPData.Client;
    const mode = srcMode();
    const on = !!can.dsdOutOk && /^(?:1|on|true)$/i.test(String(c.DSDOut));
    document.querySelectorAll('#dsd-output-selector input[type="radio"]').forEach(el => {
        el.disabled = el.value === '1' && !can.dsdOutOk;
        el.checked = el.value === (on ? '1' : '0');
    });
    const row = document.getElementById('control_DSDOut');
    if (row) row.classList.toggle('sqdsp-overridden', mode !== 'off');
    let mod = String(replaceNull(c.DSDOutMod, 'standard')).replace(/^[ "]+|[ "]+$/g, '').toLowerCase();
    if (!['standard', 'clans', 'adaptive'].includes(mod)) mod = 'standard';
    document.querySelectorAll('#dsdout-mod-selector input[type="radio"]').forEach(el => { el.checked = (el.value === mod); });
    // the DSP rate: DXD unless 176400, or native (Configuration::dsdNative: any case, quotes and spaces trimmed)
    const dsp = /^[ "]*native[ "]*$/i.test(String(c.DSDOutDSP)) ? 'native' : String(c.DSDOutDSP) === '176400' ? '176400' : '352800';
    document.querySelectorAll('#dsdout-dsp-selector input[type="radio"]').forEach(el => { el.checked = (el.value === dsp); });
    // the integrator, as the engine takes the player's DSDIntegrator (lin unless int, min or nonring): dimmed, still
    // editable, unless the DSP rate is native
    let integ = String(replaceNull(c.DSDIntegrator, 'lin')).replace(/^[ "]+|[ "]+$/g, '').toLowerCase();
    if (!['lin', 'int', 'min', 'nonring'].includes(integ)) integ = 'lin';
    document.querySelectorAll('#dsd-integrator-selector input[type="radio"]').forEach(el => { el.checked = (el.value === integ); });
    // the decoder and the DSP rate are a DSD file's alone: shown overridden, still editable, while the converter leaves it
    // untouched (the modulator is the PCM tracks' too)
    const leave = mode === 'dsd' && dsdSource() === 'untouched';
    ['control_DSDCutoff', 'control_DSDGain', 'control_DSDOutDSP'].forEach(id => {
        const r = document.getElementById(id);
        if (r) r.classList.toggle('sqdsp-overridden', leave);
    });
    const irow = document.getElementById('control_DSDIntegrator');
    if (irow) irow.classList.toggle('sqdsp-overridden', dsp !== 'native' || leave);
    // no line saying why (Simon 2026-12-10: "still text over explaining This player does not take native DSD, With the DSP rate Native on DSD")
}

// Every setup that reads the player's settings and the converter's mode, which each tab's notes follow
function LocalSetupAll() {
    LocalSetupNative();
    LocalSetupOutput();
    LocalSetupUpsample();
    LocalSetupDSD();
    LocalSetupDSDOut();
    LocalSetupDspOff();
    LocalSyncPhoneSelects();   // the phone's dropdowns show what the buttons now say
}

// LMS's "Prefer native format" on (readclientSettings prefer_native): the red bar at the top, with its button
// (sqdsp_data.js SqueezeDSPPreferNativeOff); hidden while it is off
function LocalSetupNative() {
    const bar = document.getElementById('sqdsp-native');
    if (!bar) return;
    const on = !!(typeof SqueezeDSPPlayer !== 'undefined' && SqueezeDSPPlayer && SqueezeDSPPlayer.preferNative);
    bar.style.display = on ? '' : 'none';
    const btn = document.getElementById('sqdsp-native-off');
    if (btn) btn.disabled = false;
}

// DSP off: each tab of what it drives shows only "DSP is off for this player." (Simon 2026-12-10: "If the DSP is off nothing
// should show other than the message DSP is off for this player. same for all the menus"), as on the SqueezeDSP page;
// the presets stay as they are (a preset carries its own DSP on or off). The note's table is kept (sqdsp-offhost), its
// other rows and every other part of the tab hidden (sqdsp_all.css .sqdsp-off)
function LocalSetupDspOff() {
    const on = String(SqueezeDSPData.Client.Bypass) === '0';
    document.querySelectorAll('.sqdsp-pane[data-dsp]').forEach(p => {
        p.classList.toggle('sqdsp-off', !on);
        const note = p.querySelector('.sqdsp-dspoff');
        const host = note && (note.parentElement === p ? note : note.closest('.sqdsp-pane > *'));
        if (host) host.classList.add('sqdsp-offhost');
    });
    document.querySelectorAll('.sqdsp-dspoff').forEach(n => { n.style.display = on ? 'none' : ''; });
    const exact = document.getElementById('control_ExactLength');
    if (exact) exact.classList.toggle('sqdsp-dimmed', !on);
}

// The tabs (Simon 2026-11-03, the SqueezeDSP page's, in its order): one pane shown, the last one picked remembered in
// this browser. The PEQ graph redraws itself when its pane gets a size (index.html's ResizeObserver).
// Signal first (Simon 2026-12-10: "this is the first button"), and the first shown to someone who has not picked one
const SQDSP_TABS = ['signal', 'presets', 'dsp', 'src', 'pcm', 'dsd', 'peq', 'conv', 'xfeed'];
function LocalShowTab(key) {
    if (!SQDSP_TABS.includes(key)) key = 'signal';
    SQDSP_TABS.forEach(t => {
        const pane = document.getElementById('pane_' + t);
        if (pane) pane.style.display = (t === key) ? '' : 'none';
    });
    // the tabs' dropdown (index.html #sel_Tab, 2026-12-10) shows the one shown
    setSelectValue(document.getElementById('sel_Tab'), key);
    LocalTabRowMark(key);
    try { localStorage.setItem('sqdsp-classic-tab', key); } catch (e) {}
    if (typeof SqdspFill !== 'undefined') SqdspFill.fit();   // the new tab's card down to the support links
    // the Presets tab opens on the player's current preset (Simon 2026-12-10: "when on that section")
    if (key === 'presets' && typeof LocalShowCurrentPreset === 'function') LocalShowCurrentPreset();
}
// A ROW OF CHOICE BUTTONS AS A DROPDOWN ON A PHONE (Simon 2026-12-10: Crossfeed, "on mobile it needs a selector like PEQ
// not buttons as they are not working"; DSD, "the intergrator on mobile needs a drop downas does lowpass"): each
// .sqdsp-phonesel holds a select of its buttons' values and words (index.html), shown in their place on a phone
// (sqdsp_all.css). One copy for every such row: a pick checks its button and runs the button's own change (its
// NewFieldValue); a button pressed moves the dropdown; a value the page sets on the buttons (LocalSetupAll,
// LocalDisplayVals) is followed by LocalSyncPhoneSelects.
// TWO BUTTON SIZES AND AT MOST THREE ON A PHONE'S ROW (Simon 2026-12-10: "only have two sizes of buttons and the rows use that
// size not mixed ... 3 buttons max on a row on phone, DSD rates become dropdown on phone, Max rate on phone needs to be a
// dropdown"): a row of two choices is marked Wide (sqdsp-two; sqdsp_all.css), and every row of more than three gets its
// phone's dropdown here, of its buttons' values and words, unless it has one already (Low-pass, Integrator, Crossfeed)
function LocalChoiceRows() {
    document.querySelectorAll('.filter-group.sqdsp-choice').forEach(function (g) {
        const opts = g.querySelectorAll('.filter-type-container');
        g.classList.toggle('sqdsp-two', opts.length === 2);
        if (opts.length <= 3 || !g.id || document.querySelector('.sqdsp-phonesel[data-for="' + g.id + '"]')) return;
        const box = document.createElement('div');
        box.className = 'sqdsp-phonesel';
        box.dataset.for = g.id;
        const sel = box.appendChild(document.createElement('select'));
        sel.className = 'sqdsp-select';
        const row = g.closest('tr'), lab = row && row.querySelector('.infoTitle');
        if (lab) sel.setAttribute('aria-label', lab.textContent.trim());
        g.querySelectorAll('input[type="radio"]').forEach(function (r) {
            const o = sel.appendChild(document.createElement('option'));
            o.value = r.value;
            o.textContent = (r.closest('label').querySelector('span') || r.closest('label')).textContent.trim();
        });
        g.parentNode.insertBefore(box, g.nextSibling);
    });
    if (typeof sqdspDressSelects === 'function') sqdspDressSelects();
}

function LocalPhoneSelects() {
    LocalChoiceRows();
    document.querySelectorAll('.sqdsp-phonesel[data-for]').forEach(function (box) {
        const sel = box.querySelector('select'), group = document.getElementById(box.dataset.for);
        if (!sel || !group) return;
        sel.addEventListener('change', function () {
            // (filter, never find: the skin's prototype.js replaces Array's find with one that fails on a list of elements)
            const r = [].filter.call(group.querySelectorAll('input[type="radio"]'), function (i) { return i.value === sel.value; })[0];
            // (one greyed on the buttons is not picked here either: the dropdown goes back)
            if (!r || r.checked || r.disabled) { LocalSyncPhoneSelects(); return; }
            r.checked = true;
            r.dispatchEvent(new Event('change', { bubbles: true }));
        });
        group.querySelectorAll('input[type="radio"]').forEach(function (r) {
            r.addEventListener('change', function () { if (r.checked) setSelectValue(sel, r.value); });
        });
    });
    LocalSyncPhoneSelects();
}
function LocalSyncPhoneSelects() {
    document.querySelectorAll('.sqdsp-phonesel[data-for]').forEach(function (box) {
        const on = document.querySelector('#' + box.dataset.for + ' input[type="radio"]:checked');
        const sel = box.querySelector('select');
        // what is greyed on the buttons (a rate over the player's top) is greyed here
        let greyed = false;
        document.querySelectorAll('#' + box.dataset.for + ' input[type="radio"]').forEach(function (r) {
            const o = [].filter.call(sel.options, function (x) { return x.value === r.value; })[0];
            if (o && o.disabled !== r.disabled) { o.disabled = r.disabled; greyed = true; }
        });
        if (on) setSelectValue(sel, on.value);
        if (greyed && typeof sqdspDressSelects === 'function') sqdspDressSelects();   // the skin's list follows
    });
}
function LocalInitTabs() {
    let key = null;
    try { key = localStorage.getItem('sqdsp-classic-tab'); } catch (e) { key = null; }
    LocalShowTab(key || 'signal');
}

// check the button of a choice group whose value is the stored one, compared as numbers ('0.90' is 0.9);
// none matching, the fallback's
function setChoice(groupId, value, fallback) {
    const inputs = document.querySelectorAll('#' + groupId + ' input[type="radio"]');
    const same = (a, b) => Number(a) === Number(b) && String(a).trim() !== '' && String(b).trim() !== '';
    const want = Array.prototype.some.call(inputs, i => same(i.value, value)) ? value : fallback;
    inputs.forEach(i => { i.checked = same(i.value, want); });
}

function ToggleControl(myElement, myControltoToggle, InvertToggle = false) {
    var myValue = myElement.value;
    var element = document.getElementById(myControltoToggle);

    if (InvertToggle) {
        if (myValue == 1) {
            element.style.display = 'none';
            
        } else {
            element.style.display = ''; // or 'block' depending on your layout
            
        }
    } else {
        if (myValue == 0) {
            element.style.display = 'none';
            
        } else {
            element.style.display = '';
            
        }
    }
}

function updateLoudnessToggle() {
    const loudnessEnabled = SqueezeDSPData.Client.Loudness && SqueezeDSPData.Client.Loudness.enabled == 1;
    const loudnessControl = document.getElementById('control_Loudness');
    
    if (loudnessControl) {
        loudnessControl.style.display = loudnessEnabled ? '' : 'none';
    }
    
    // Update graph visibility and content
    updateGraphVisibility();
    updatePEQGraph();
}

function updateReplayGainToggle() {
    const enabled = SqueezeDSPData.Client.ReplayGain && SqueezeDSPData.Client.ReplayGain.enabled == 1;
    const fixedGainInput  = document.getElementById('val_ReplayGain.fixed_gain');
    const spotifyGainInput = document.getElementById('val_ReplayGain.spotify_gain');
    const spotifyRow      = document.getElementById('control_ReplayGain.spotify_gain');
    const modeLabels      = document.getElementById('replaygain-mode-labels');
    const trackOnly       = document.getElementById('ReplayGainTrackOnly');
    const albumOnly       = document.getElementById('ReplayGainAlbumOnly');

    if (fixedGainInput) {
        fixedGainInput.disabled    = !enabled;
        fixedGainInput.style.opacity = enabled ? '1' : '0.4';
    }
    if (spotifyGainInput) {
        spotifyGainInput.disabled    = !enabled;
        spotifyGainInput.style.opacity = enabled ? '1' : '0.4';
    }
    if (spotifyRow) {
        spotifyRow.style.display = enabled ? '' : 'none';
    }

    // Show mode checkboxes only when ReplayGain is enabled
    if (modeLabels) {
        modeLabels.style.display = enabled ? '' : 'none';
    }

    // Reflect current mode onto checkboxes
    if (trackOnly && albumOnly) {
        const mode = SqueezeDSPData.Client.ReplayGain.mode || 3;
        trackOnly.checked = (mode === 1);
        albumOnly.checked = (mode === 2);
    }
}

// Called when either mode checkbox changes.
// The two are mutually exclusive — checking one clears the other.
// If both are unchecked the mode falls back to smart gain (3).
function onReplayGainModeChange(which, checkbox) {
    const trackOnly = document.getElementById('ReplayGainTrackOnly');
    const albumOnly = document.getElementById('ReplayGainAlbumOnly');

    if (which === 'track') {
        if (checkbox.checked) albumOnly.checked = false;
    } else {
        if (checkbox.checked) trackOnly.checked = false;
    }

    const mode = trackOnly.checked ? 1 : albumOnly.checked ? 2 : 3;
    SqueezeDSPData.Client.ReplayGain.mode = mode;
    NewFieldValue('ReplayGain.mode', { value: mode }, false);
}


function HideAlert() {
    myMessage.className = "bubble";
    myMessage.innerText = '';
}

function DisplayAlert(FieldName, Message, Duration = 2000) {
    myMessage.className = "localAlert";
    myMessage.innerText = Message + ' ' + FieldName + " ...";
    setTimeout(function() { HideAlert(); }, Duration);    
}

function GetLogSummary() {
    // the peaks of the player shown: an answer for one picked away from is dropped (the player buttons)
    const asked = getCurrentPlayer();
    SqueezeDSPLogSummary(function (d) { if (asked === getCurrentPlayer()) LocalDisplayLogSummary(d); });
}

function LocalDisplayLogSummary(logData) {
    let myHTML = '';
    const tracklimit = 10;
    let enabled = SqueezeDSPData.Client.ReplayGain && SqueezeDSPData.Client.ReplayGain.enabled == 1;
	if (enabled == undefined) enabled = 0;
    try {
        for (let i = 1; i <= tracklimit; i++) {
            let peakdBfs = logData.result ? logData.result['peakdBfs_' + i] : undefined;
            // (SqueezeDSP fork, 0.1.72.46) a DSF track's peak is against DSD's full swing: read against DSD's 0 dB (50%,
            // where PCM full scale goes), clipped only where the engine held samples at its limit (below)
            const dsd = !!(logData.result && /^dsf$/i.test(String(logData.result['outtype_' + i] || '')));
            if (dsd && isFinite(Number(peakdBfs))) peakdBfs = (Number(peakdBfs) + 6.02).toFixed(4);
            let peakStyle = 'peak peak-unknown';

           if (enabled == 1) {
                if (peakdBfs < -12) peakStyle = 'peak peak-toolow';
                else if (peakdBfs < -8) peakStyle = 'peak peak-bitlow'; // fixed name
                else if (peakdBfs < -3) peakStyle = 'peak peak-ok';
                else if (peakdBfs < 0) peakStyle = 'peak peak-high';
				else if (peakdBfs >= 0) peakStyle = 'peak peak-clipping';
                else peakStyle = 'peak peak peak-unknown';
            } else {
                if (peakdBfs < -5) peakStyle = 'peak peak-toolow';
                else if (peakdBfs < -1) peakStyle = 'peak peak-ok';
                else if (peakdBfs <= 0.1) peakStyle = 'peak peak-high';
                else if (peakdBfs >= 0) peakStyle = 'peak peak-clipping';
				else peakStyle = 'peak peak peak-unknown';
                // No final else – unknown stays unknown*/
            }
            // (SqueezeDSP fork) a DSD track over its 0 dB is high, not clipped: the engine takes a PCM source 2 dB past it
            if (dsd) {
                if (Number(logData.result['held_' + i]) > 0) peakStyle = 'peak peak-clipping';
                else if (peakStyle === 'peak peak-clipping') peakStyle = 'peak peak-high';
            }

            // Build tooltip with safe fallbacks
            const safeValue = (key) => (logData.result && logData.result[key] != null) ? logData.result[key] : '—';
				const tooltipContent = `
					<div class="tooltip-row">
						<div class="tooltip-label">Playerid:</div>
						<div class="tooltip-value">${safeValue('playerid_' + i)}</div>
					</div>
					<div class="tooltip-row">
						<div class="tooltip-label">Start Date:</div>
						<div class="tooltip-value">${safeValue('date_' + i)}</div>
					</div>
					<div class="tooltip-row">
						<div class="tooltip-label">Start Time:</div>
						<div class="tooltip-value">${safeValue('time_' + i)}</div>
					</div>
					<div class="tooltip-row">
						<div class="tooltip-label">Preamp Gain:</div>
						<div class="tooltip-value">${safeValue('preamp_' + i)}</div>
					</div>
					<div class="tooltip-row">
						<div class="tooltip-label">Internal Gain:</div>
						<div class="tooltip-value">${safeValue('internalgain_' + i)}</div>
					</div>
					<div class="tooltip-row">
						<div class="tooltip-label">Sample Rate:</div>
						<div class="tooltip-value">${safeValue('outputrate_' + i)}</div>
					</div>
					<div class="tooltip-row">
						<div class="tooltip-label">Peak Level:</div>
						<div class="tooltip-value">${peakdBfs}</div>
					</div>
					<div class="tooltip-row">
						<div class="tooltip-label">Input Peak:</div>
						<div class="tooltip-value">${safeValue('inputpeak_' + i)}</div>
					</div>
				`;

            myHTML += `
                <div class="led-container">
                    <div class="${peakStyle}"></div>
                    <div class="tooltiptext">
                        ${tooltipContent}
                    </div>
                </div>
            `;
        }
    } catch (error) {
        console.error("LocalDisplayLogSummary error:", error);
        DisplayAlert("LocalDisplayLogSummary", "Error building log summary", 3000);
    }

    document.getElementById('logSummary').innerHTML = myHTML;
    LocalClipStatus(logData, enabled == 1);
}

// THE LAST TRACK'S VERDICT, as the SqueezeDSP page words and colours it (Simon 2026-12-10: "Classic gets the status line",
// so both Clipping cards hold the same and stand the same height): a dot and "Clipped: last track's peak +0.7 dBFS" (or
// "None: ..."), the last track the log's last entry, read as the LEDs read it (a DSF track against DSD's 0 dB, clipped
// only where the engine held samples); nothing while the log has no track
function LocalClipStatus(logData, rg) {
    const el = document.getElementById('clipStatus');
    if (!el) return;
    const r = (logData && logData.result) || {};
    let last = null;
    for (let i = 1; i <= 10; i++) {
        const v = Number(r['peakdBfs_' + i]);
        if (r['peakdBfs_' + i] == null || !isFinite(v)) continue;
        const dsd = /^dsf$/i.test(String(r['outtype_' + i] || ''));
        last = { v: dsd ? v + 6.02 : v, dsd: dsd, held: dsd ? Number(r['held_' + i]) || 0 : 0 };
    }
    el.textContent = '';
    if (!last) return;
    let cls = rg ? (last.v < -12 ? 'low' : last.v < -8 ? 'bitlow' : last.v < -3 ? 'ok' : last.v < 0 ? 'high' : 'clip')
                 : (last.v < -5 ? 'low' : last.v < -1 ? 'ok' : last.v <= 0.1 ? 'high' : 'clip');
    if (last.dsd) cls = last.held > 0 ? 'clip' : cls === 'clip' ? 'high' : cls;
    const dot = el.appendChild(document.createElement('span'));
    dot.className = 'sqdsp-clipdot ' + cls;
    const db = (last.v > 0 ? '+' : '') + last.v.toFixed(1) + ' dBFS';
    el.appendChild(document.createElement('span')).textContent =
        (cls === 'clip' ? (SQDSP_L.clipYes || "Clipped: last track's peak %s") : (SQDSP_L.clipNone || "None: last track's peak %s")).replace('%s', db);
}

function getBaseFilename(fullPath) {
    // Extract filename with extension using both Windows and Unix path separators
    const filenameWithExt = fullPath.split(/[\\/]/).pop();
    
    // Remove all extensions (everything after the first dot)
    const baseFilename = filenameWithExt.split('.')[0];
    
    return baseFilename;
}

function highlightMatchingOption(selectElementId, targetFullPath) {
    const selectElement = document.getElementById(selectElementId);
    if (!selectElement) {
        console.warn('Element not found:', selectElementId);
        return;
    }

    if (!targetFullPath || targetFullPath === '-') {
        selectElement.selectedIndex = 0;
        setSelectValue(selectElement, selectElement.value);   // redraws the skin's custom-select
        return;
    }

    // Use getBaseFilename to extract the short name (keeps original case)
    const targetBaseName = getBaseFilename(targetFullPath);
    const normalizePath = path => path.replace(/\\/g, '/');
    
    console.log(`Matching target: ${targetFullPath}`);
    console.log(`Base filename: ${targetBaseName}`);

    const isMaterialUI = selectElement.classList.contains('MuiSelect-nativeInput') || 
                        selectElement.closest('.MuiInputBase-root');

    const setValue = (element, value) => {
        if (isMaterialUI) {
            const hiddenInput = element.closest('.MuiInputBase-root')?.querySelector('input[type="hidden"]');
            if (hiddenInput) {
                hiddenInput.value = value;
                const event = new Event('change', { bubbles: true });
                hiddenInput.dispatchEvent(event);
            }
            
            const displayNode = element.closest('.MuiInputBase-root')?.querySelector('.MuiSelect-select');
            if (displayNode) {
                displayNode.textContent = value;
            }
        } else {
            // SqueezeDSP fork (2026-11-25): shown, not changed: no change event, whose onchange (NewFieldValue) now SAVES a
            // choice at once (sqdsp_data.js LocalChanged): a redraw, Reset and a preset's load each saved the FIR again
            for (let i = 0; i < element.options.length; i++) {
                if (element.options[i].value === value) {
                    setSelectValue(element, value);
                    break;
                }
            }
        }
    };

    // First try: match by base filename in option text
    if (!isMaterialUI) {
        for (let i = 0; i < selectElement.options.length; i++) {
            const optionBaseName = getBaseFilename(selectElement.options[i].text);
            if (optionBaseName === targetBaseName) {
                console.log(`Matched by base filename in text: ${selectElement.options[i].text}`);
                setValue(selectElement, selectElement.options[i].value);
                return;
            }
        }
    }

    // Second try: match by full path in option value
    const targetPath = normalizePath(targetFullPath);
    for (let i = 0; i < selectElement.options.length; i++) {
        const optionValue = normalizePath(selectElement.options[i].value);
        if (optionValue === targetPath) {
            console.log(`Matched by full path: ${optionValue}`);
            setValue(selectElement, selectElement.options[i].value);
            return;
        }
    }

    // Third try: match by base filename in option value
    for (let i = 0; i < selectElement.options.length; i++) {
        const optionBaseName = getBaseFilename(selectElement.options[i].value);
        if (optionBaseName === targetBaseName) {
            console.log(`Matched by base filename in value: ${selectElement.options[i].value}`);
            setValue(selectElement, selectElement.options[i].value);
            return;
        }
    }

    console.warn('No matching option found for:', targetFullPath);
}

function ListenForSlide() {
    const allRanges = document.querySelectorAll(".Slide");
    allRanges.forEach(wrap => {
        const range = wrap.querySelector(".range");
        const bubble = wrap.querySelector(".bubble");

        range.addEventListener("input", () => {
            setBubble(range, bubble);
        });
        setBubble(range, bubble);
    });
}

function setBubble(range, bubble) {
    const val = range.value;
    const min = range.min ? range.min : 0;
    const max = range.max ? range.max : 100;
  
    var mySlideName = range.id;
    if (mySlideName.endsWith("freq") || mySlideName.endsWith("Frequency")) {
        bubble.innerHTML = logScaleMapper(val);
    } else {
        bubble.innerHTML = val;
    }    
}

function showBubble(myObj) {
    var myBubble = document.getElementById(myObj.id + 'Bubble');
    setBubble(myObj, myBubble);
    myBubble.style.display = 'block';
}

function hideBubble(myObj) {
    document.getElementById(myObj.id + 'Bubble').style.display = 'none';
}


// DELETE, BESIDE THE PRESET LIST (0.1.72.77; Simon 2026-12-10: "Clear preset button isnt very clear as to what its for and
// should be next to presets keeping its spacing as the other use same size button as the other buttons"): was the only item
// of a ⋮ menu in the Presets heading; the same delete (the file the list's choice names, asked first), the list then on None
// Delete: the preset named in the box (one menu for Load, Delete and Save, Simon 2026-12-10)
function LocalDeletePreset() {
    const sel = document.getElementById('sel_Preset'), nbox = document.getElementById('edt_NewPreset');
    const path = sqdspPresetPath(nbox ? nbox.value.trim() : '');
    if (!path) {
        DisplayAlert('Preset', 'No preset selected', 1500);
        return;
    }
    // the page's own question (sqdspAsk), never the browser's
    sqdspAsk((SQDSP_L.delAsk || 'Delete the preset %s?').replace('%s', sqdspPresetName(path)),
        [['del', SQDSP_L.del || 'Delete', 'button-red'], ['cancel', SQDSP_L.cancel || 'Cancel']]).then(function (v) {
    if (v !== 'del') return;
    SqueezeDSPDeletePreset(path, function () {
        for (let i = sel.options.length - 1; i >= 0; i--) {
            if (sel.options[i].value === path) { sel.remove(i); break; }
        }
        DisplayAlert('Preset', 'Deleted', 2000);
        // the current preset deleted: the server forgets it (deletepresetCommand), and so does the name box
        const gone = sqdspPresetName(path), box = document.getElementById('edt_NewPreset');
        if (sqdspCurrentPreset() === gone) { SqueezeDSPData.Client.Last_preset = ''; SqueezeDSPData.Client.Preset = ''; }
        if (box && box.value.trim() === gone) { box.value = ''; delete box.dataset.typed; }
        LocalPresetButtons();
    });
    });
}

/*---------------------------------------------------
SqueezeDSP fork (0.1.72.57, Simon 2026-11-20): the processing speed, the choice of interface and the engine's debug log
-----------------------------------------------------*/

// one JSON-RPC request with a time limit (the new page's way); done(result or null)
function SqueezeDSPRpc(player, cmd, done) {
    const x = new XMLHttpRequest();
    x.open('POST', '/jsonrpc.js', true);
    x.setRequestHeader('Content-Type', 'application/json');
    x.timeout = 8000;
    x.onload = function () {
        let r = null;
        try { r = JSON.parse(x.responseText); } catch (e) { r = null; }
        done(r && !r.error && r.result ? r.result : null);
    };
    // EVERY ENDING ANSWERED (Simon 2026-12-10: "Swithing views button is getting stuck ... on my iphine", New View greyed,
    // the server's choice unchanged): a request the browser stops (Safari freezing the page: an app switch, a lock) ends
    // in 'abort', none of the other three; unanswered, the switch's button stayed disabled for good
    x.onerror = x.ontimeout = x.onabort = function () { done(null); };
    x.send(JSON.stringify({ id: 1, method: 'slim.request', params: [player || '', cmd] }));
}

// A PAGE THE BROWSER KEPT AND SHOWS AGAIN (Safari's back-forward cache) comes back as it was left, a button greyed by a
// request it never heard from included: loaded afresh instead
window.addEventListener('pageshow', function (e) { if (e.persisted) window.location.reload(); });

// The processing speed (Simon: "would like to see processing speed on the old one"): the new page's headline figure,
// read as it reads it (squeezedsp.status: the engine's own figure, a finished track's kept), the figure alone; one
// request at a time, a 2 s gap after each, never a second one while one is out
let _speedTimer = null;
function LocalStartSpeed() {
    if (_speedTimer !== null) return;
    _speedTimer = 0;
    const turn = function () {
        const asked = getCurrentPlayer();
        SqueezeDSPRpc(asked, ['squeezedsp.status'], function (r) {
            if (asked === getCurrentPlayer()) LocalShowSpeed(r ? r.status : null);
            _speedTimer = setTimeout(turn, 2000);
        });
    };
    turn();
}
// THE SIGNAL TAB (0.1.72.77; Simon 2026-12-10: "The classic view can get this ... Signal just has all the signal path to
// show DSP being applied"): now playing, the speed and the path, in the SqueezeDSP page's words from the one copy both
// pages use (js/sqdsp_path.js SqdspPath.view), its labels the SqueezeDSP page's (index.html #sqdsp-strings)
const SQDSP_L = (function () {
    try { return JSON.parse((document.getElementById('sqdsp-strings') || {}).textContent || '{}') || {}; } catch (e) { return {}; }
})();
// the path's rows, once: Source, SRC, DSP, Output, Stages, as the SqueezeDSP page names them
function LocalBuildSignal() {
    const tb = document.querySelector('#tbl_signal > tbody') || document.getElementById('tbl_signal');
    if (!tb || document.getElementById('sig_source')) return;
    SqdspPath.rowNames(SQDSP_L).forEach(function (r) {
        const tr = document.createElement('tr');
        tr.id = 'sig_' + r[0];
        tr.style.display = 'none';
        const k = tr.appendChild(document.createElement('td'));
        k.className = 'rowTitle';
        k.appendChild(document.createElement('span')).className = 'infoTitle';
        k.firstChild.textContent = r[1];
        const v = tr.appendChild(document.createElement('td'));
        v.className = 'rowBody sqdsp-sigv';
        v.colSpan = 2;
        tb.appendChild(tr);
    });
}
function LocalShowSpeed(st) {
    const el = document.getElementById('sqdsp-speed');
    if (!el) return;
    const v = SqdspPath.view(st, SQDSP_L);
    el.textContent = v.speed;
    el.className = v.speedNone ? 'sqdsp-speed none' : 'sqdsp-speed';
    const np = document.getElementById('sig_np');
    if (np) {
        np.querySelector('.sqdsp-np-state').textContent = v.state;
        np.querySelector('.sqdsp-np-title').textContent = v.title;
        np.querySelector('.sqdsp-np-artist').textContent = v.artist;
        np.style.display = (v.state || v.title || v.artist) ? '' : 'none';
    }
    const note = document.getElementById('sig_note');
    if (note) {
        note.querySelector('.sqdsp-note').textContent = v.note;
        note.style.display = v.note ? '' : 'none';
    }
    LocalBuildSignal();
    Object.keys(v.rows).forEach(function (k) {
        const tr = document.getElementById('sig_' + k);
        if (!tr) return;
        tr.querySelector('.sqdsp-sigv').textContent = v.rows[k];
        tr.style.display = v.rows[k] ? '' : 'none';
    });
}

// The new interface instead of this page (the user's choice of one, kept on the server: squeezedsp.interface), then
// the new page for this player. Changes not saved yet (waiting for a Save): asked first, as the SqueezeDSP page asks.
function SqueezeDSPSwitchInterface(to) {
    // asked first, the page's own question (sqdspLeaveGuard: Save / Don't save / Cancel), never the browser's
    sqdspLeaveGuard(function () { LocalSwitchInterface(to); });
}
function LocalSwitchInterface(to) {
    const btn = document.getElementById('btn_NewInterface');
    if (btn) btn.disabled = true;
    SqueezeDSPRpc('', ['squeezedsp.interface', 'set:' + to], function (r) {
        if (!r) {
            if (btn) btn.disabled = false;
            DisplayAlert('Interface', 'Not changed', 2000);
            return;
        }
        if (typeof handleUnsavedChanges === 'function') window.removeEventListener('beforeunload', handleUnsavedChanges);
        // this page's own address (0.1.72.77): with the new interface chosen it serves the new page (Plugin.pm
        // handleWebIndex), so inside Material the page stays where Material's entries open it, under Material's switch
        const player = getCurrentPlayer();
        sqdspReplace(window.location.pathname + (player ? '?player=' + encodeURIComponent(player) : ''));
    });
}

// The engine's debug log, on or off for every player (squeezedsp.debuglog): saved at once, outside Apply
function SqueezeDSPSetDebugLog(on) {
    const box = document.getElementById('DebugLog');
    SqueezeDSPRpc('', ['squeezedsp.debuglog', 'set:' + (on ? 1 : 0)], function (r) {
        if (!r) {
            if (box) box.checked = !on;
            DisplayAlert('Debug', 'Not saved', 2000);
            return;
        }
        if (box) box.checked = Number(r.debug) === 1;
        DisplayAlert('Debug', 'Saved', 2000);
    });
}


/*---------------------------------------------------
THE PLAYER BUTTONS (0.1.72.77; Simon 2026-12-09: "Add butttons to the classic view"; the whole page reloading on a
player change "is not a good UI experience"): every player, by name, as the SqueezeDSP page's (sqdsp_live.js renderPick),
drawn as this page's tabs are; a pick switches the page in place: the player's settings and lists read again, as the
page reads them when it opens (initializeApp). Changes not saved yet (waiting for a Save) are asked first, as leaving.
-----------------------------------------------------*/
let SQDSP_PLAYERS = [];

// the players by name, any case, numbers as numbers (Kitchen 9 before Kitchen 10), the id last (the SqueezeDSP page's
// byName): LMS answers `players` in a Perl hash's order
function sqdspByName(a, b) {
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function LocalStartPlayers() {
    SqueezeDSPRpc('', ['players', 0, 100], function (r) {
        sqdspDrawn('players');    // after this call's draw (below), the page shown whole (sqdsp_utils.js)
        if (!r) return;
        SQDSP_PLAYERS = (r.players_loop || []).filter(function (p) {
            return p.playerid && (p.isplayer === undefined || Number(p.isplayer) !== 0);
        }).map(function (p) {
            return { id: String(p.playerid), name: p.name || String(p.playerid),
                     connected: p.connected === undefined || Number(p.connected) === 1 };
        }).sort(sqdspByName);
        LocalRenderPlayers();
    });
}

function LocalRenderPlayers() {
    // a section headed Player, as Presets is (Simon 2026-12-09: "have it say Player as the are below", "ensure spacing is
    // same as other menu headings"): its heading table and its body table, under the top bar (as the SqueezeDSP page has
    // its Player card under its top line: "should be on the top like web")
    let head = document.getElementById('tbl_players');
    let body = document.getElementById('tbl_players_body');
    if (SQDSP_PLAYERS.length < 2 || sqdspMaterialExtras()) {
        if (head) head.remove();
        if (body) body.remove();
        return;
    }
    if (!head) {
        // the top bar itself (New View now sits in its left group, 0.1.72.77)
        const btn = document.getElementById('btn_NewInterface');
        const bar = btn && btn.closest('.sqdsp-topbar');
        if (!bar || !bar.parentNode) return;
        head = document.createElement('table');
        head.className = 'table-container';
        head.id = 'tbl_players';
        head.innerHTML = '<tr class="row-header"><td class="rowTitle"><span class="infoTitle"></span></td>'
                       + '<td class="rowBody"></td><td class="rowSuffix"></td></tr>';
        head.querySelector('.infoTitle').textContent = helpText('Player_Desc') || 'Player';
        // THE PLAYER, A DROPDOWN (Simon 2026-12-10: "revert to use selector menus for player ... if there is a player with a
        // very long name buttons are not going to work"), as the tabs' and Load preset's; the name it shows cut short, never
        // wrapped (sqdsp_all.css); the chosen player's address on a long hover (sqdspMacTip)
        body = document.createElement('table');
        body.className = 'table-container section-body-table';
        body.id = 'tbl_players_body';
        body.innerHTML = '<tr><td class="rowBody" colspan="3"><div class="sqdsp-tabpick" id="sqdsp-players">'
                       + '<select class="sqdsp-select" id="sel_Player"></select></div></td></tr>';
        const sel = body.querySelector('select');
        sel.setAttribute('aria-label', helpText('Player_Desc') || 'Player');
        sel.addEventListener('change', function () { SqueezeDSPSelectPlayer(sel.value); });
        sqdspMacTip(body.querySelector('#sqdsp-players'), getCurrentPlayer);
        bar.parentNode.insertBefore(body, bar.nextSibling);
        bar.parentNode.insertBefore(head, body);
    }
    const sel = document.getElementById('sel_Player');
    const list = JSON.stringify(SQDSP_PLAYERS.map(function (p) { return [p.id, p.name]; }));
    if (sel.dataset.list !== list) {
        sel.dataset.list = list;
        sel.textContent = '';
        SQDSP_PLAYERS.forEach(function (p) {
            const o = document.createElement('option');
            o.value = p.id;
            o.textContent = p.name;
            sel.appendChild(o);
        });
        sel.value = getCurrentPlayer();
        sqdspDressSelects();    // the skin's list follows the new options
    }
    setSelectValue(sel, getCurrentPlayer());
}

// MATERIAL'S EXTRAS (Simon 2026-12-09: "The buttons are for oiur two views not extras that stays as it is"): opened from
// Material's Extras list, Material types the page 'extras' and draws its own player switch in the title, whose pick
// reloads this page with the address's player id swapped (iframe-dialog.js 760, 849, setPlayer 1156-1177): no buttons
// of this page's there. Every way in from Material opens that address (Plugin.pm postinitPlugin, 2026-12-10), so this
// page's player dropdown shows only outside Material (its own tab, LMS's skins).
function sqdspMaterialExtras() {
    try {
        if (!window.frameElement || window.frameElement.id !== 'embeddedIframe') return false;
        const dlg = window.parent.document.getElementById('iframe-page');
        if (dlg && dlg.__vue__ && dlg.__vue__.page) return dlg.__vue__.page === 'extras';
        return !!window.parent.document.querySelector('#iframe-toolbar .v-toolbar__title.pointer');
    } catch (e) { return false; }
}

// A PLAYER'S MAC ADDRESS ON A LONG HOVER (Simon 2026-12-10: "I want a log hover option on each player to show its mac
// addrress as we have lost that on screen and its a useful reference to sdp settnigs as they are saved per mac addrress"):
// the mouse held on the Player dropdown 0.6 s shows the chosen player's address under it; a tab's help (help) after the
// usual moment. In the help box both pages share (js/sqdsp_tip.js), on top, placed in the window; none on touch (Simon
// 2026-12-10: "None on touch"). The new page has the same.
function sqdspMacTip(el, mac, help) {
    if (el && typeof SqdspTip !== 'undefined') SqdspTip.set(el, mac, help ? 0 : 600);
}

// THE TABS AS A ROW WIDER THAN A PHONE (Simon 2026-12-10: "On Desktop/Landscape and if possible Tablet if it fits, Can I see an
// option for tabs again for the DSP row, not as how we had them before more similar to how it looks on the web view"): the
// SqueezeDSP page's tab row (words, the chosen one underlined, a fade and arrow where they run past an end), built from the
// tabs' dropdown, which a phone keeps (sqdsp_all.css); a tab picks as the dropdown does (LocalShowTab), each with its help
function LocalTabRow() {
    const sel = document.getElementById('sel_Tab'), pick = document.getElementById('sqdsp-tabs');
    if (!sel || !pick || document.getElementById('sqdsp-tabrow')) return;
    const bar = document.createElement('div');
    bar.id = 'sqdsp-tabrow';
    bar.className = 'sqdsp-tabrow';
    bar.setAttribute('role', 'tablist');
    [].forEach.call(sel.options, function (o) {
        const b = bar.appendChild(document.createElement('button'));
        b.type = 'button';
        b.className = 'sqdsp-tab';
        b.setAttribute('role', 'tab');
        b.dataset.t = o.value;
        b.textContent = o.textContent;
        b.addEventListener('click', function () { setSelectValue(sel, o.value); LocalShowTab(o.value); });
    });
    pick.parentNode.insertBefore(bar, pick);
    if (typeof SqdspMore !== 'undefined') SqdspMore.wrap(bar, 'sqdsp-tabwrap');
    LocalTabRowMark(sel.value);
}
function LocalTabRowMark(key) {
    const bar = document.getElementById('sqdsp-tabrow');
    if (!bar) return;
    bar.querySelectorAll('.sqdsp-tab').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.t === key ? 'true' : 'false'); });
    const on = bar.querySelector('.sqdsp-tab[aria-selected="true"]');
    if (on && typeof SqdspMore !== 'undefined') SqdspMore.inView(on);
}

// each tab's help (Simon 2026-12-10: "move tooltips to the buttons"; the headings under them are gone): the help the tab's
// heading had (index.html #sqdsp-tabhelp), the chosen tab's, on a long hover or press of the tabs' dropdown, as the
// player's address (sqdspMacTip)
function LocalTabHelp() {
    const box = document.getElementById('sqdsp-tabhelp');
    const pick = document.getElementById('sqdsp-tabs');
    if (!box || !pick) return;
    const help = {};
    box.querySelectorAll('span[data-t]').forEach(function (s) {
        help[s.dataset.t] = s.textContent.split('\n').map(function (l) { return l.trim(); }).filter(Boolean).join('\n');
    });
    sqdspMacTip(pick, function () {
        const sel = document.getElementById('sel_Tab');
        return (sel && help[sel.value]) || '';
    }, true);
    // the tab row's tabs, each its own (LocalTabRow)
    document.querySelectorAll('#sqdsp-tabrow .sqdsp-tab').forEach(function (b) { if (help[b.dataset.t]) sqdspMacTip(b, help[b.dataset.t], true); });
}

// another player: changes waiting for a Save asked first (sqdspLeaveGuard); Cancel puts the Player dropdown back
function SqueezeDSPSelectPlayer(id) {
    if (!id || id === getCurrentPlayer()) return;
    sqdspLeaveGuard(function () { LocalSelectPlayer(id); },
                    function () { setSelectValue(document.getElementById('sel_Player'), getCurrentPlayer()); });
}
function LocalSelectPlayer(id) {
    if (!id || id === getCurrentPlayer()) return;
    SQDSP_PID = id;
    const pbox = document.getElementById('edt_NewPreset');
    if (pbox) delete pbox.dataset.typed;
    if (window.history && window.history.replaceState) {
        try { window.history.replaceState(null, '', window.location.pathname + '?player=' + encodeURIComponent(id)); } catch (e) {}
    }
    // nothing of the last player's left waiting or shown as its: the band the graph drew alone, the speed figure
    SQDSP_WAITING = {};
    LocalRenderSave();
    if (typeof currentFilterIndex !== 'undefined') currentFilterIndex = null;
    LocalShowSpeed(null);
    LocalRenderPlayers();
    SqueezeDSPGetList(function (data) {
        if (id !== getCurrentPlayer()) return;
        LocalBuildLists(data);
        SqueezeDSPFetchCurrentSettings(LocalUpdateSettings);
    });
}

/*---------------------------------------------------
THE SWITCHES' ROW (0.1.72.77; Simon 2026-12-09: "On desktop and tablet we need to move Exact length and debug to same row
as DSP on/off"; 2026-12-10, a phone and a portrait tablet too: "lets get the DSP on/off exact length and Debig on same row
on mobile and portrait tablet"): Debug's row moves into the table of DSP and Exact length and the three sit side by side
on every device (sqdsp_all.css .sqdsp-swrow). Reset is not moved: it is in the top bar beside the version on every device (Simon 2026-12-10: "on classic lets move reset to next to version on all devices").
-----------------------------------------------------*/
function LocalPlaceSwitches() {
    const dsp = document.getElementById('control_Bypass');
    const exact = document.getElementById('control_ExactLength');
    const debug = document.getElementById('control_DebugLog');
    if (!dsp || !exact || !debug) return;
    const table = dsp.closest('table');
    if (debug.parentNode !== exact.parentNode) exact.parentNode.insertBefore(debug, exact.nextSibling);
    table.classList.add('sqdsp-swrow');
}
