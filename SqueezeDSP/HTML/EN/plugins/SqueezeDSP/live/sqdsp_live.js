/* The SqueezeDSP page: one player's signal path, its processing speed and its main controls.
   Page.pm serves the document (with window.SQDSP: the labels and the version); this builds it.

   PLAYER: ?player=<id> (Material's menu entry passes it), else the player Material has selected
   (lms-material::player, same origin), else the first. The Player dropdown picks another; the address then
   names it, so a reload keeps it.

   POLLING: one request at a time, and the period is a GAP after the last one settled, never a
   cadence: LMS speaks HTTP/1.1, a browser allows about six connections to it, and this page runs
   inside Material, whose own Now Playing lives on one of them (HQPlayer Bridge's Live page
   starved it once with overlapping polls). Each turn asks for the status, after whatever else is
   due (the player list every 30 s, the player's settings every 10 s, the presets every minute),
   one request after another, so the status keeps its 2 s whatever else is read. It never stops
   itself; a failure is shown and the next turn tries again.

   SAVING: squeezedsp.saveall writes the player's WHOLE settings file, so the page keeps the whole
   file it read (unknown fields included) and changes only the fields it shows. Switches and
   choices save at once; sliders, number boxes, the equaliser's bands, Reset and a filter file's
   import wait for Apply (PENDING, by settings path), because every save re-opens the playing
   stream (UI_Functions::saveallCommand seeks 0.5 s on) and a slider moves many times.

   PARITY (0.1.72.57, Simon 2026-11-20: "We need to ensure interface parity"): every setting the
   classic page had is here, with its help on hover. The ONE interface since 2026-12-12 (Simon: "We are
   using our view only": the classic page, its switch and its pref removed). */
(function () {
    'use strict';

    var CFG = window.SQDSP || {};
    var L = CFG.strings || {};
    var PERIOD = 2000;

    // ---------------------------------------------------------------- helpers
    function $(id) { return document.getElementById(id); }
    // the signal path's words and names are js/sqdsp_path.js's (0.1.72.77)
    function fmt(s, v) { return SqdspPath.fmt(s, v); }
    function num(v, d) { return SqdspPath.num(v, d); }
    function make(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) { e.className = cls; }
        if (text !== undefined && text !== null) { e.textContent = text; }
        return e;
    }
    // an element's help on hover (none when empty): the help box both pages share (js/sqdsp_tip.js: a mouse only, never a
    // finger, always on top), never the browser's title; a classic help text's <BR> a line break
    function tip(el, text) { window.SqdspTip.set(el, text); }
    function tipRefresh() { window.SqdspTip.refresh(); }
    function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
    function truthy(v) { return /^(1|on|true)$/i.test(String(v)); }
    // a setting by its path in the player's settings ('Preamp', 'Delay.delay', 'ReplayGain.mode')
    function getPath(o, path) {
        var parts = String(path).split('.');
        for (var i = 0; i < parts.length; i++) {
            if (o === null || o === undefined || typeof o !== 'object') { return undefined; }
            o = o[parts[i]];
        }
        return o;
    }
    function setPath(o, path, v) {
        var parts = String(path).split('.');
        for (var i = 0; i < parts.length - 1; i++) {
            if (o[parts[i]] === null || typeof o[parts[i]] !== 'object' || Array.isArray(o[parts[i]])) { o[parts[i]] = {}; }
            o = o[parts[i]];
        }
        o[parts[parts.length - 1]] = v;
    }
    // a file's name from its path, either separator
    function baseName(p) { return String(p).split(/[\\/]/).pop(); }
    // a label the classic page writes with a colon after it ("PEQ Bands:", "Load FIR File:")
    function noColon(s) { return String(s == null ? '' : s).replace(/\s*:\s*$/, ''); }
    function rate(hz) { return SqdspPath.rate(hz); }

    // one JSON-RPC request; resolves with its result, rejects with an Error that says why
    function rpc(player, cmd, ms) {
        return new Promise(function (resolve, reject) {
            var x = new XMLHttpRequest();
            x.open('POST', '/jsonrpc.js', true);
            x.setRequestHeader('Content-Type', 'application/json');
            x.timeout = ms || 8000;
            x.onload = function () {
                var r = null;
                try { r = JSON.parse(x.responseText); } catch (e) { r = null; }
                if (!r || r.error || !r.result) {
                    reject(new Error((r && r.error && (r.error.message || r.error)) || ('no result (HTTP ' + x.status + ')')));
                    return;
                }
                resolve(r.result);
            };
            x.onerror = function () { reject(new Error('request failed')); };
            x.ontimeout = function () { reject(new Error('request timed out')); };
            // every ending answered (Simon 2026-12-10: the switch's button "stuck" greyed on an iPhone): a request the
            // browser stops (Safari freezing the page) ends in 'abort' alone; unanswered, the button stayed disabled and the
            // poller (inFlight) and the saves (SAVE.busy) waited for good
            x.onabort = function () { reject(new Error('request stopped')); };
            x.send(JSON.stringify({ id: 1, method: 'slim.request', params: [player || '', cmd] }));
        });
    }

    // The defaults the classic page gives a player with no settings yet (sqdsp_data.js
    // InitialiseData), so a player first set up here gets the same file. Keep them in step.
    function defaults() {
        return {
            Bypass: 1, ExactLength: 1, OutputFormat: 'FLAC', Upsample: 'off', DSDCutoff: 30000, DSDGain: 0,
            UpsampleDSDRate: 2822400, UpsampleDSDSource: 'upsample', UpsampleFilterCD: 'short-int80', UpsampleFilterHiRes: 'short-lin', DSDOut: 0, DSDOutMod: 'standard',
            DSDOutDSP: 352800, DSDIntegrator: 'lin', UpsamplePCMFilterCD: 'short-int80', UpsamplePCMFilterHiRes: 'short-lin',
            UpsampleTarget: 'family', UpsampleMax: 0, Preamp: 0, Balance: 0, Width: 0,
            Delay: { delay: 0 }, Loudness: { enabled: 0, listening_level: 85 }, Filters: [],
            FIRWavFile: '-', Last_preset: '', Preset: 'None', FIRStrength: 100, Crossfeed: 'off',
            ReplayGain: { enabled: 0, mode: 3, fixed_gain: -6.0, spotify_gain: -4.0 }
        };
    }
    // sqdsp_data.js deepMerge: the source's values over the target's, objects merged, arrays replaced
    function merge(target, source) {
        var out = {}, k;
        for (k in target) { if (Object.prototype.hasOwnProperty.call(target, k)) { out[k] = target[k]; } }
        for (k in source) {
            if (!Object.prototype.hasOwnProperty.call(source, k)) { continue; }
            var s = source[k], t = target[k];
            if (s !== null && typeof s === 'object' && !Array.isArray(s) && t !== null && typeof t === 'object' && !Array.isArray(t)) {
                out[k] = merge(t, s);
            } else if (s !== undefined) {
                out[k] = s;
            }
        }
        return out;
    }
    // A player's settings or a preset as read from the server: a new player's values under it, the old equaliser keys as bands
    function settingsFrom(read) {
        var d = merge({ Client: defaults() }, read);
        if (d.Client) { oldBands(d.Client); }
        return d;
    }
    // THE OLD EQUALISER KEYS (EQBand_<n>, Lowshelf, Highshelf, Lowpass, Highpass; before v0.1.30) as Filters, each what the
    // ENGINE plays for it (translateLegacyFilters, LyrionDSPSettings.go): what is heard, shown and stored with the next save
    // are one (code review 2026-12-16). So every EQBand_ there is, whatever the count in EQBands, and a shelf's number as a Q.
    // The classic page (transformLegacyFilters, gone in 0.1.72.78) took EQBands of them and the number as a slope, which
    // changed the sound at the first save. A band with no frequency is left out
    function oldBands(c) {
        if (!Array.isArray(c.Filters)) { c.Filters = []; }
        function take(key, type, q) {
            var o = c[key];
            delete c[key];
            if (!o || !(num(o.freq, 0) > 0) || (type !== 'peak' && String(o.enabled) !== '1')) { return; }
            c.Filters.push({ FilterType: type, Frequency: num(o.freq, 0), Gain: /pass$/.test(type) ? 0 : num(o.gain, 0), SlopeType: 'Q', Slope: num(o[q], 0) });
        }
        Object.keys(c).filter(function (k) { return /^EQBand_\d+$/.test(k); })
            .sort(function (a, b) { return a.slice(7) - b.slice(7); })
            .forEach(function (k) { take(k, 'peak', 'q'); });
        delete c.EQBands;
        take('Lowshelf', 'lowshelf', 'slope');
        take('Highshelf', 'highshelf', 'slope');
        take('Lowpass', 'lowpass', 'q');
        take('Highpass', 'highpass', 'q');
    }

    // ---------------------------------------------------------------- state
    var PLAYERS = [];       // [{ id, name, connected }]
    var PID = null;         // the player shown
    var CAN = null;         // what it can take (readclientSettings)
    var DATA = null;        // its whole settings file, over the defaults
    var STATUS = null;      // squeezedsp.status
    var PRESETS = [];       // [{ path, name }]
    var PENDING = {};       // changes waiting for Apply, by settings path ('Preamp', 'Delay.delay', 'Filters')
    var FIRS = [];          // the impulse files on the server [{ path, file }] (squeezedsp.filters FIRWavFile_loop)
    var BAND = null;        // the equaliser band the graph draws on its own (the classic page's currentFilterIndex)
    var FIR_PICK = null;    // a FIR just imported from AutoEQ, to select once the server's list holds it
    var GEN = 0;            // bumped by every local change: a settings read sent before one is stale
    var NEED = { players: true, settings: true, presets: true, logs: true };
    var T = { players: 0, settings: 0, presets: 0, logs: 0 };
    // (null: this player's log not read yet, after another player was picked)
    var PEAKS = [];         // the player's last tracks' output peaks, oldest first (squeezedsp.logsummary): { v: dBFS,
                            // dsd: DSF out, held: its samples held at the limit }
    var DSD_0DB = 6.02;     // DSD's 0 dB (50% modulation) over its full swing
    var UI = null;          // the built controls

    // a DSF on our engine's own decoder (0.3.13): its low-pass (Hz, 0 none) and gain (dB), the player's DSDCutoff and DSDGain
    var DSD_CUTOFFS = [24000, 30000, 50000, 0];
    var DSD_GAINS = [0, 6];
    // DSD out: the converter's DSD rates (the player's UpsampleDSDRate; DSD to DSD keeps the source's own rate), the
    // modulators (DSDOutMod) and the DSP's rate in between (DSDOutDSP)
    var DSD_RATES = [2822400, 5644800, 11289600, 22579200];
    var DSD_RATE_NAMES = SqdspPath.DSD_RATE_NAMES;
    // what the converter to DSD does with a DSD file (the player's UpsampleDSDSource, Upsample::dsdSource): to its DSD rate,
    // at the file's own, or untouched
    var DSD_SOURCES = ['upsample', 'source', 'untouched'];
    var DSD_MODS = ['standard', 'clans', 'adaptive'];
    // the engine's filters (Upsample.pm @FILTERS, the engine's --upfilter), one for a source at 48 kHz and under and one
    // for hi-res; the converter to DSD's own (0.1.72.33) and PCM's own (0.1.72.37; Simon 2026-11-04: "Separate for PCM"),
    // with the defaults Simon asked for ("defaults set to what we consider best": ledger STAGE 1 STUDY). Since 0.1.72.44
    // the filter family, one dropdown each (Simon 2026-11-06: "choose the filters from a drop down ... the name, lenght and
    // phase"), in the engine's order: [value, family, length, phase]; Kaiser's values as before. Each length's phases
    // linear to minimum, the linear-leaning intermediates (80% and 70% linear, 2026-11-15) between
    var FILTERS = SqdspPath.FILTERS;
    var FILTER_DEFAULTS = { UpsampleFilterCD: 'short-int80', UpsampleFilterHiRes: 'short-lin',
                            UpsamplePCMFilterCD: 'short-int80', UpsamplePCMFilterHiRes: 'short-lin' };
    // the settings' tabs, in Simon's order (2026-11-03: "Presets first then DSP, then the rest as they are")
    // Signal first (Simon 2026-12-10: "this is the first button")
    var TABS = ['signal', 'presets', 'dsp', 'src', 'pcm', 'dsd', 'peq', 'conv', 'xfeed', 'debug'];
    var TAB = null;         // the tab shown
    // DSD out's DSP rate (DSDOutDSP): DXD, 176.4k, or native, a DSF's own DSD rate (Configuration::dsdNative); native's
    // integrator (DSDIntegrator), the engine's names
    var DSD_DSP_RATES = ['352800', '176400', 'native'];
    var DSD_INTEGRATORS = ['lin', 'int', 'min', 'nonring'];
    var TARGETS = ['family', 'fixed'];
    var TARGET_NAMES = { family: 'Per family', fixed: 'Player max' };
    var MAXRATES = [0, 768000, 384000, 192000, 96000];   // 0: the player's own top rate (Upsample.pm @MAXRATES)
    // the equaliser's band types (the classic page's filterTypes), crossfeed's settings (its crossfeed-selector)
    var PEQ_TYPES = ['peak', 'lowshelf', 'highshelf', 'lowpass', 'highpass'];
    var XFEEDS = ['off', 'light', 'medium', 'strong', 'bonkers'];
    var XFEED_NAMES = { off: 'Off', light: 'Light', medium: 'Medium', strong: 'Strong', bonkers: 'Bonkers' };
    // what Reset keeps (the classic page's LocalClearSettings): how the player is fed, not its DSP
    var RESET_KEEP = ['OutputFormat', 'Upsample', 'UpsamplePCMFilterCD', 'UpsamplePCMFilterHiRes', 'UpsampleTarget', 'UpsampleMax',
                      'UpsampleDSDRate', 'UpsampleDSDSource', 'UpsampleFilterCD', 'UpsampleFilterHiRes', 'DSDCutoff', 'DSDGain', 'DSDOut', 'DSDOutMod',
                      'DSDOutDSP', 'DSDIntegrator', 'ExactLength'];

    function client() { return DATA ? DATA.Client : null; }
    function dirty() { return Object.keys(PENDING).length > 0; }
    // the player's settings as the page shows them: what is stored, with what waits for Apply over it
    function view() {
        var c = client();
        if (!c || !dirty()) { return c; }
        var v = clone(c);
        Object.keys(PENDING).forEach(function (k) { setPath(v, k, clone(PENDING[k])); });
        return v;
    }

    // ---------------------------------------------------------------- the player
    function param(name) {
        try { return new URLSearchParams(window.location.search).get(name); } catch (e) { return null; }
    }
    function find(id) {
        if (!id) { return null; }
        id = String(id).toLowerCase();
        for (var i = 0; i < PLAYERS.length; i++) { if (PLAYERS[i].id.toLowerCase() === id) { return PLAYERS[i].id; } }
        return null;
    }
    function wanted() {
        var m = null;
        try { m = window.localStorage.getItem('lms-material::player'); } catch (e) { m = null; }
        return find(param('player')) || find(m) || (PLAYERS[0] ? PLAYERS[0].id : null);
    }
    function select(id, remember) {
        if (id === PID) { return; }
        PID = id; CAN = null; DATA = null; STATUS = null; PRESETS = []; PENDING = {};
        // the Clipping card stays as it is, shown or not, until this player's log is read: going and coming back, it moved
        // everything under it (code review 2026-12-16)
        PEAKS = PEAKS && !PEAKS.length ? [] : null;
        if (UI && UI.presetName) { delete UI.presetName.dataset.typed; }   // another player: its own current preset
        NEED.settings = true; NEED.presets = true; NEED.logs = true;
        if (remember && !materialExtras() && window.history && window.history.replaceState) {
            try { window.history.replaceState(null, '', '?player=' + encodeURIComponent(id)); } catch (e) {}
        }
        build();
        renderPick();
    }

    // ---------------------------------------------------------------- loading
    // the players by name (Simon 2026-11-25: "players in our UIs alphabetical order as they seem random"): LMS answers
    // `players` unsorted, in a Perl hash's order (Slim::Player::Client::clients = values %clientHash); any case, numbers as
    // numbers (Kitchen 9 before Kitchen 10), the id last so two of one name keep one order
    function byName(a, b) {
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true }) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    }
    function loadPlayers() {
        return rpc('', ['players', 0, 100]).then(function (r) {
            PLAYERS = (r.players_loop || []).filter(function (p) {
                return p.playerid && (p.isplayer === undefined || num(p.isplayer, 1) !== 0);
            }).map(function (p) {
                return { id: String(p.playerid), name: p.name || String(p.playerid), connected: num(p.connected, 1) === 1 };
            }).sort(byName);
            var keep = find(PID);
            if (!keep) { select(wanted(), false); } else { renderPick(); }
            if (!PID) { build(); }
        });
    }

    function loadSettings() {
        var pid = PID, gen = GEN;
        return rpc(pid, ['squeezedsp.readclientSettings']).then(function (r) {
            if (pid !== PID) { return; }
            CAN = {
                dspOk: num(r.dsp_ok, 1) !== 0,
                wavOk: num(r.wav_ok, 0) === 1,
                upOk: num(r.up_ok, 0) === 1,
                upWhy: r.up_why || '',
                upTargets: r.up_targets || '',
                upFixed: r.up_fixed || '',
                upLimits: r.up_limits || '',
                // a reduced stream (MP3, OPS, OGG), and the Bitrate Limiting an MP3 is at (0: an app's 320 kbps)
                outReduced: r.out_reduced || '',
                outKbps: num(r.out_kbps, 0),
                // native DSD out: a player that lists dsf itself, its output not a reduced stream (an older server: none)
                dsdOutOk: num(r.dsd_out_ok, 0) === 1,
                // the Sample Rate Converter to DSD: DSD out, and the resampler (an older server: none)
                upDsdOk: num(r.up_dsd_ok, 0) === 1,
                // LMS's "Prefer native format", which SqueezeDSP needs off (an older server: none)
                preferNative: num(r.prefer_native, 0) === 1,
                // the engine's debug log, every player's (squeezedsp.debuglog; an older server: none)
                debugLog: num(r.debug_log, 0) === 1
            };
            renderNative();
            // a change of ours went out after this was asked for, or is still going out
            if (gen !== GEN || SAVE.busy) { renderControls(); return; }
            var server = {};
            try { server = r.json ? JSON.parse(r.json) : {}; } catch (e) { server = {}; }
            if (!server || typeof server !== 'object') { server = {}; }
            DATA = settingsFrom(server);
            DATA.ClientName = r.clientName || DATA.ClientName;
            DATA.Revision = r.revision || DATA.Revision || 1;
            delete DATA.fresh_player;
            renderControls();
            renderPresets();
        });
    }

    // the engine's end-of-track lines for this player (UI_Functions::logsummaryQuery: up to 10, oldest first): each
    // finished track's output peak, which the clipping row shows (the classic page's peak bars)
    function loadLogs() {
        var pid = PID;
        return rpc(pid, ['squeezedsp.logsummary']).then(function (r) {
            if (pid !== PID) { return; }
            var n = num(r.trackcount, 0), out = [];
            for (var i = 1; i <= n; i++) {
                var v = num(r['peakdBfs_' + i], NaN);
                if (!isFinite(v)) { continue; }
                // a DSF track's peak is against DSD's full swing: read against DSD's 0 dB (50%, where PCM full scale
                // goes: TemplateConfig's --dsdoutgain=-6.02), as the same track on PCM out would read
                var dsd = /^dsf$/i.test(String(r['outtype_' + i] || ''));
                out.push({ v: dsd ? v + DSD_0DB : v, dsd: dsd, held: dsd ? num(r['held_' + i], 0) : 0,
                           pre: r['preamp_' + i], gain: r['internalgain_' + i], rate: r['outputrate_' + i], inp: r['inputpeak_' + i] });
            }
            PEAKS = out;
            renderStatus();
        });
    }

    function loadPresets() {
        var pid = PID;
        return rpc(pid, ['squeezedsp.filters']).then(function (r) {
            if (pid !== PID) { return; }
            PRESETS = (r.Preset_loop || []).map(function (p) {
                var path = String(p[0] !== undefined ? p[0] : p);
                var name = path.split(/[\\/]/).pop().replace(/\.preset\.json$/i, '');
                return { path: path, name: name };
            });
            // and the impulse files (the same answer: the classic page's LocalBuildLists)
            FIRS = (r.FIRWavFile_loop || []).map(function (p) {
                var path = String(p[0] !== undefined ? p[0] : p);
                return { path: path, file: baseName(path) };
            });
            renderPresets();
            renderFirs();
            // a FIR AutoEQ just imported: selected for this player once the list holds it (Simon 2026-11-20: loading it,
            // in place of the one there, "is to be expected")
            if (FIR_PICK && FIR_PICK.pid === pid) {
                var want = FIR_PICK.file.toLowerCase(), hit = null;
                FIRS.forEach(function (f) { if (f.file.toLowerCase() === want) { hit = f; } });
                if (hit) { FIR_PICK = null; change('FIRWavFile', hit.path); }
            }
        });
    }

    function loadStatus() {
        var pid = PID;
        return rpc(pid, ['squeezedsp.status']).then(function (r) {
            if (pid !== PID) { return; }
            STATUS = r.status || null;
            renderStatus();
        });
    }

    // ---------------------------------------------------------------- the poller
    var timer = null, inFlight = false;

    function schedule(ms) {
        if (timer) { clearTimeout(timer); }
        timer = setTimeout(poll, ms === undefined ? PERIOD : ms);
    }

    // Before the status, whatever else is due: what is NEEDED (the first load, after a preset
    // action) one after another, else at most one periodic re-read. A step that fails is put back
    // for the next turn. Still one request at a time: each waits for the one before.
    var STEPS = [['players', 30000, function () { return loadPlayers(); }],
                 ['settings', 10000, function () { return loadSettings(); }],
                 ['presets', 60000, function () { return loadPresets(); }],
                 ['logs', 15000, function () { return loadLogs(); }]];

    function housekeeping(periodicDone) {
        var now = Date.now();
        for (var i = 0; i < STEPS.length; i++) {
            var name = STEPS[i][0];
            if (name !== 'players' && !PID) { continue; }
            var due = NEED[name] || (!periodicDone && now - T[name] > STEPS[i][1]);
            if (!due) { continue; }
            var needed = NEED[name];
            NEED[name] = false;
            T[name] = now;
            return STEPS[i][2]().then(function () {
                return housekeeping(periodicDone || !needed);
            }, function (e) {
                NEED[name] = true;
                throw e;
            });
        }
        return Promise.resolve();
    }

    // THE FIRST ROUND (2026-12-12, Simon: "optomise the loading of the UI"): the players first (they name the player),
    // then its settings, the presets and impulse files, the clipping log and the status ALL AT ONCE, not one after another:
    // the page shows once all are in (sqdsp-wait), so it waited for five round trips in a row (on a phone's Wi-Fi each one
    // costs). Every later round is as before, one request at a time. A step that fails is put back for the next round.
    var FIRST_ROUND = true;
    function firstRound() {
        var now = Date.now();
        function step(name) {
            for (var i = 0; i < STEPS.length; i++) {
                if (STEPS[i][0] !== name) { continue; }
                NEED[name] = false;
                T[name] = now;
                return STEPS[i][2]().then(null, function (e) { NEED[name] = true; throw e; });
            }
            return Promise.resolve();
        }
        return step('players').then(function () {
            if (!PID) { return null; }
            var problem = null;
            function keep(e) { if (!problem) { problem = e; } }
            return Promise.all([step('settings').catch(keep), step('presets').catch(keep), step('logs').catch(keep), loadStatus().catch(keep)])
                .then(function () { if (problem) { throw problem; } });
        });
    }

    function poll() {
        if (inFlight) { schedule(); return; }
        inFlight = true;
        var problem = null;
        if (FIRST_ROUND) {
            FIRST_ROUND = false;
            firstRound().then(function () { done(true); }, function (e) { done(false, e && e.message); });
            return;
        }
        Promise.resolve().then(function () { return housekeeping(false); })
            .catch(function (e) { problem = e; })
            .then(function () { return PID ? loadStatus() : null; })
            .then(function () { done(!problem, problem && problem.message); },
                  function (e) { done(false, e && e.message); });
    }

    function done(ok, msg) {
        inFlight = false;
        document.documentElement.classList.remove('sqdsp-wait');   // the first round drawn: shown whole (Page.pm)
        stamp(ok, msg);
        schedule();
    }

    function stamp(ok, msg) {
        var d = $('dot'), e = $('err');
        // (its own state name, not the error line's 'err': that class's rules hid the dot, then lifted it; review 2026-12-13)
        if (d) { d.className = 'dot ' + (ok ? 'live' : 'down'); }
        if (e) { e.textContent = ok ? '' : (msg || ''); }
    }

    var flashTimer = null;
    function flash(text) {
        var f = $('flash');
        if (!f) { return; }
        f.textContent = text;
        if (flashTimer) { clearTimeout(flashTimer); }
        flashTimer = setTimeout(function () { f.textContent = ''; }, 2000);
    }

    // ---------------------------------------------------------------- saving
    // One save at a time. A change made while one is out is sent after it, as the whole file then. A waiting
    // save holds its player and that player's file, taken when the change is made, so picking another player
    // before it goes out neither drops it nor sends it to the other player.
    var SAVE = { busy: false, queue: [] };   // [{ pid, data, waiters }], one per player

    function save() {
        var pid = PID, data = DATA;
        return new Promise(function (resolve) {
            if (!pid || !data) { resolve(false); return; }
            var job = null;
            SAVE.queue.forEach(function (j) { if (j.pid === pid) { job = j; } });
            if (!job) { job = { pid: pid, waiters: [] }; SAVE.queue.push(job); }
            job.data = data;   // a preset load replaces the file
            job.waiters.push(resolve);
            if (!SAVE.busy) { runSave(); }
        });
    }

    function runSave() {
        var job = SAVE.queue.shift();
        if (!job) { return; }
        // a save for a player no longer shown says whose it was
        var who = function () { return job.pid === PID ? '' : nameOf(job.pid) + ': '; };
        SAVE.busy = true;
        rpc(job.pid, ['squeezedsp.saveall', 'val:' + JSON.stringify(job.data)], 15000).then(function (r) {
            if (!r || !r._done) { throw new Error('the server did not confirm the save'); }
            flash(who() + (L.saved || 'Saved'));
            return true;
        }).catch(function (e) {
            var el = $('err');
            if (el) { el.textContent = who() + fmt(L.saveFailed || 'Not saved: %s', e.message); }
            return false;
        }).then(function (ok) {
            SAVE.busy = false;
            job.waiters.forEach(function (w) { w(ok); });
            runSave();
            // a player picked while this was out had its first settings read held back (loadSettings)
            if (!DATA) { NEED.settings = true; }
            // the stream was re-opened through the new settings: look at it soon
            schedule(600);
        });
    }

    // Apply: what waits goes into the file and the file is saved; resolves true once saved (or nothing waited), false
    // when the save failed (its error on the page). Every Save button (saveRow), and the page's ways out before leaving.
    function applyPending() {
        var c = client();
        if (!c || !dirty()) { return Promise.resolve(true); }
        var was = clone(PENDING), pid = PID;
        Object.keys(PENDING).forEach(function (k) { setPath(c, k, clone(PENDING[k])); });
        PENDING = {};
        GEN++;
        renderControls();
        return save().then(function (ok) {
            // not saved (Simon 2026-11-25: users must be told settings will be lost): they wait again, said so, with Save
            // now to try again; one changed since keeps its newer value; another player picked meanwhile: not its settings
            if (!ok && PID === pid) {
                Object.keys(was).forEach(function (k) { if (!has(PENDING, k)) { PENDING[k] = was[k]; } });
                GEN++;
                renderControls();
            }
            return ok;
        });
    }

    // The page's own question (Simon 2026-11-25: "the UI needs to feedback and say settings will be lost or save now"):
    // drawn on the page, as its help is, since the browser's own shows nothing in LyrPlay. Resolves with the value of the
    // button pressed; Escape or a press beside the box is the last one (Cancel).
    // Inside Material's dialog Material's own question instead (js/sqdsp_ask.js, shared with the classic page; Simon
    // 2026-12-10: "could that not invoked here?").
    function ask(text, choices) {
        return window.SqdspAsk ? window.SqdspAsk.ask(text, choices, ownAsk) : ownAsk(text, choices);
    }
    function ownAsk(text, choices) {
        return new Promise(function (resolve) {
            var back = document.body.appendChild(make('div', 'askback'));
            var box = back.appendChild(make('div', 'askbox'));
            box.setAttribute('role', 'alertdialog');
            box.setAttribute('aria-modal', 'true');
            box.appendChild(make('p', 'askmsg', text));
            var row = box.appendChild(make('div', 'askbtns'));
            var last = choices[choices.length - 1][0];
            function key(e) { if (e.key === 'Escape') { e.preventDefault(); done(last); } }
            function done(v) {
                document.removeEventListener('keydown', key, true);
                if (back.parentNode) { back.parentNode.removeChild(back); }
                resolve(v);
            }
            choices.forEach(function (c, i) {
                var b = row.appendChild(make('button', 'btn ' + (c[2] || (i === 0 ? 'primary' : '')), c[1]));
                b.type = 'button';
                b.dataset.v = c[0];
                b.addEventListener('click', function () { done(c[0]); });
            });
            back.addEventListener('click', function (e) { if (e.target === back) { done(last); } });
            document.addEventListener('keydown', key, true);
            row.firstChild.focus();
        });
    }

    // Leaving the page by one of its own ways out (the filter guide in Material's frame, Classic interface, Back) with
    // settings not saved: asked first, Save (red, as the rows' own) / Don't save / Cancel. go() runs at once when nothing waits, once saved,
    // or on Don't save; Cancel, or a save that failed (its error on the page), stays. LEAVING: a leave already answered,
    // so the browser's own question (beforeunload, below) is not asked on top.
    var LEAVING = false, ASKING = false;
    // stay(): Cancel, or the save failed (the Player dropdown put back)
    function leaveGuard(go, stay) {
        if (ASKING) { if (stay) { stay(); } return; }
        if (!dirty()) { go(); return; }
        ASKING = true;
        ask(L.leaveAsk || 'Your settings are not saved and will be lost.',
            [['save', L.apply || 'Save', 'save'], ['lose', L.dontSave || "Don't save"], ['cancel', L.cancel || 'Cancel']]).then(function (v) {
            if (v === 'save') {
                return applyPending().then(function (ok) { ASKING = false; if (ok) { go(); } else if (stay) { stay(); } });
            }
            ASKING = false;
            if (v === 'lose') { LEAVING = true; go(); } else if (stay) { stay(); }
        });
    }

    // Material's own close question (its back, close and Home) while settings wait for Save, its Save sending them
    // (js/sqdsp_ask.js SqdspAsk.track): kept in step after every change on the page and every redraw
    var NOTE = function () {};
    function trackForMaterial() {
        if (!window.SqdspAsk) { return; }
        NOTE = window.SqdspAsk.track(dirty, function () {
            if (!dirty() || !PID || !DATA) { return null; }
            var d = clone(DATA);
            d.Client = view();
            return JSON.stringify({ id: 1, method: 'slim.request', params: [PID, ['squeezedsp.saveall', 'val:' + JSON.stringify(d)]] });
        });
        // Material's own player switch (its title bar) asks first too (leaveGuard; Don't save sets LEAVING, so the browser's
        // question is not asked on top)
        window.SqdspAsk.guardPlayer(dirty, function (go) { leaveGuard(go); });
        window.SqdspAsk.placePlayerMenu();      // (that switch's menu clear of a phone's status bar)
        ['change', 'input', 'click', 'keyup'].forEach(function (t) {
            document.addEventListener(t, function () { setTimeout(function () { NOTE(); }, 0); }, true);
        });
        NOTE();
    }

    // a switch or a choice: saved at once (key: its settings path); what waits for Apply under that path goes
    function change(key, value) {
        var c = client();
        if (!c) { return; }
        setPath(c, key, value);
        delete PENDING[key];
        GEN++;
        renderControls();
        save();
    }

    // ---------------------------------------------------------------- building the page
    function build() {
        var app = $('app');
        if (!app) { return; }
        app.textContent = '';
        UI = null;
        if (!PID) {
            app.appendChild(make('div', 'card note', L.noPlayer || 'No player is connected.'));
            return;
        }
        UI = {};

        // LMS's "Prefer native format" on: a red bar above everything, on every tab, with a button that turns it off
        // through LMS's own `pref` command (Simon 2026-11-08); shown only while the server says it is on
        UI.native = make('div', 'card nativebar hide');
        UI.native.appendChild(make('span', 'nativebar-t', L.preferNative || '"Prefer native format" is on in LMS\'s File Types settings. SqueezeDSP needs it off.'));
        UI.nativeOff = UI.native.appendChild(make('button', 'btn nativebar-b', L.preferNativeOff || 'Turn it off'));
        UI.nativeOff.type = 'button';
        UI.nativeOff.addEventListener('click', nativeOff);
        app.appendChild(UI.native);

        // DSP on or off, first, so every tab has it (Simon 2026-11-05: "The DSP on button needs to move to top of UI so
        // its availble on each page like the classic menu"); its settings stay on the DSP tab
        var db = make('div', 'card dspbar');
        // the switches' row, its own card (Simon 2026-12-12: "Change DSP so its says DSP Engine, and this row section has its
        // own grey card"): DSP Engine alone (Debug and Exact length on the Debug tab, 2026-12-12)
        UI.swRow = db.appendChild(make('div', 'swrow'));
        db = UI.swRow;
        UI.dsp = control(db, 'dsp', L.dspEngine || 'DSP Engine', L.dspHelp);
        UI.dspSw = UI.dsp.c.appendChild(switchButton(function (on) { change('Bypass', on ? 0 : 1); }));
        UI.dsp.row.classList.add('sw-row');
        db = db.parentNode;
        // Reset, on every tab: every DSP setting back to a new player's; at the top bar's right, as the classic page's
        // (Simon 2026-12-10: "Reset moves to the right"; Page.pm #topacts, emptied first as each build makes its own).
        // The Save for what no tab's own Save holds stays here, under the switches, shown only while something waits
        var topActs = $('topacts');
        if (topActs) { topActs.textContent = ''; }
        UI.reset = (topActs || db).appendChild(make('button', 'btn danger', L.reset || 'Reset'));
        UI.reset.type = 'button';
        UI.reset.addEventListener('click', resetAll);
        var acts = db.appendChild(make('div', 'dspacts hide'));   // (hidden until it has a Save to show, renderSave: empty, it moved the tabs while a player's settings were read)
        UI.dspActs = acts;
        UI.saveRows = {};
        saveRow(acts, 'top');
        app.appendChild(db);

        // Clipping stays above the tabs (Simon 2026-12-10: "leave clipping where it is"), its own card; the rest of the
        // signal path is the Signal tab's (below)
        UI.rows = {};
        var cl = UI.clipCard = make('div', 'card clipcard');
        var clRows = cl.appendChild(make('div', 'rows'));
        function pathRow(parent, key, label) {
            var row = make('div', 'row hide');
            row.appendChild(make('div', 'k', label));
            var v = row.appendChild(make('div', 'v'));
            parent.appendChild(row);
            UI.rows[key] = { row: row, v: v };
        }
        pathRow(clRows, 'clip', L.clipping || 'Clipping');
        // the clipping row's Clear Log (the classic page's): the engine's log, every player's
        UI.clearLog = UI.rows.clip.row.appendChild(make('button', 'btn small', L.clearLog || 'Clear'));   // "Clear" (Simon 2026-12-10: "Change Clear Log to just Clear")
        UI.clearLog.type = 'button';
        UI.clearLog.addEventListener('click', clearLog);
        app.appendChild(cl);
        // Clipping first, DSP Engine under it, on a portrait screen (Simon 2026-12-12: "Move clipping to top and the DSP Engine
        // row below it on Portrait"); the landscape layout places each by its grid area
        app.insertBefore(cl, UI.swRow.parentNode);

        // the settings, a tab per category (Simon 2026-11-03: "for this view we need tabs per settings category",
        // "Presets first then DSP, then the rest as they are"); the last one used comes back
        var bar = make('div', 'tabs');
        bar.setAttribute('role', 'tablist');
        UI.tabs = {};
        UI.panes = {};
        var names = { signal: L.tabSignal || 'Signal', presets: L.presets || 'Presets', dsp: L.tabDsp || 'DSP', src: L.tabSrc || 'SRC', pcm: L.tabPcm || 'PCM',
                      dsd: L.tabDsd || 'DSD', peq: L.tabPeq || 'PEQ', conv: L.tabConv || 'Convolution', xfeed: L.tabXfeed || 'Crossfeed', debug: L.debugLog || 'Debug' };
        // the short names' full ones, on hover (Simon: "use SRC for SampleRateConverter and leave the others as PCM and DSD"),
        // then the help the tab's heading had (Simon 2026-12-10: "move tooltips to the buttons"; no headings under them)
        function both(name, help) { return [name, help].filter(Boolean).join('\n'); }
        var titles = { signal: L.path || 'Signal path', dsp: L.dspHelp, src: both(L.src, L.srcHelp), pcm: both(L.pcmProc, L.pcmProcHelp),
                       dsd: both(L.dsdProc, L.dsdProcHelp), peq: L.peqHelp, conv: L.firHelp, xfeed: L.crossfeedHelp,
                       debug: L.debugLogHelp };   // (the Debug tab: Debug's help, 2026-12-12)
        // PEQ: the PEQ Bands label's help, its heading having had none (Simon 2026-12-10: "PEQ has lost its tooltip")
        TABS.forEach(function (t) {
            var b = make('button', 'tab', names[t]);
            b.type = 'button';
            b.setAttribute('role', 'tab');
            b.dataset.t = t;
            tip(b, titles[t]);
            b.addEventListener('click', function () { showTab(t); });
            bar.appendChild(b);
            UI.tabs[t] = b;
        });
        app.appendChild(moreTabs(bar));
        // no heading under the tab buttons on any tab: it repeated the button (Simon 2026-12-10: "remove all the immediate
        // headings under the buttons as its a repeat of the buttons"); its help is the tab button's (titles, above)
        function pane(key) {
            var p = make('div', 'card tabpane');
            p.dataset.t = key;
            app.appendChild(p);
            UI.panes[key] = p;
            return p;
        }

        // Signal, the first tab (Simon 2026-12-10: "add a new menu item ... for Signal this is the first button we move signal
        // path to"): what the stream goes through, and its speed (renderStatus, js/sqdsp_path.js's words). With
        // the DSP off, only "DSP is off for this player." as every other tab (Simon's plan, 2026-12-12)
        var sg = pane('signal');
        sg.classList.add('signalpane');
        UI.sgOffNote = sg.appendChild(make('div', 'note dspoffnote'));
        var np = make('div', 'np');
        UI.npState = np.appendChild(make('span', 'np-state'));
        UI.npTitle = np.appendChild(make('span', 'np-title'));
        UI.npArtist = np.appendChild(make('span', 'np-artist'));
        sg.appendChild(np);
        var sp = make('div', 'speed');
        sp.appendChild(make('span', 'speed-k', L.speed || 'Processing speed'));
        UI.speed = sp.appendChild(make('span', 'speed-v none', '-'));
        sg.appendChild(sp);
        var sgRows = UI.pathRows = sg.appendChild(make('div', 'rows'));
        SqdspPath.rowNames(L).forEach(function (r) { pathRow(sgRows, r[0], r[1]); });

        // Presets
        var pc = pane('presets');
        pc.classList.add('presets');
        // ONE ROW FOR PRESETS (Simon 2026-12-10: "could we actually use the one menu to load delete and save to exisiing
        // ones?", "create seems wastefull to have two"): the name box with the presets' list (js/sqdsp_combo.js, shared with
        // the classic page), on the player's current preset; Load and Delete act on the preset named there, Save saves it
        // (asking first over one that is there) or makes a new one. No row label: the buttons say what each does.
        var ps = control(pc, 'preset', '');
        UI.presetName = ps.c.appendChild(make('input'));
        UI.presetName.type = 'text';
        UI.presetName.placeholder = L.presetName || 'Preset name';
        UI.presetName.setAttribute('aria-label', L.presetName || 'Preset name');
        UI.presetLoad = ps.c.appendChild(make('button', 'btn', L.load || 'Load'));
        UI.presetDel = ps.c.appendChild(make('button', 'btn', L.del || 'Delete'));
        UI.presetSave = ps.c.appendChild(make('button', 'btn', L.apply || 'Save'));
        UI.presetLoad.type = UI.presetDel.type = UI.presetSave.type = 'button';
        UI.presetNote = pc.appendChild(make('div', 'note'));
        if (window.SqdspCombo) {
            // its list the page's own kind (Simon 2026-12-10: "on web the Preset loader uses a different look to the other
            // dropbox selectors so this should change to be like those"): a native select, as every other list here
            UI.presetList = window.SqdspCombo.attach(UI.presetName, { names: function () { return PRESETS.map(function (p) { return p.name; }); },
                label: L.presets || 'Presets', native: true,
                onPick: function () { UI.presetName.dataset.typed = '1'; presetButtons(); } });
        }
        UI.presetName.addEventListener('input', function (e) { if (e.isTrusted) { UI.presetName.dataset.typed = '1'; } presetButtons(); });
        UI.presetLoad.addEventListener('click', loadPreset);
        UI.presetDel.addEventListener('click', deletePreset);
        UI.presetSave.addEventListener('click', savePreset);
        // (this Enter ends here: the question Save asks over a preset that is there takes the focus at once, and the same press
        // would go on to its Update button)
        UI.presetName.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.defaultPrevented) { e.preventDefault(); savePreset(); } });
        tip(UI.presetName.closest('.sqdsp-combo') || UI.presetName, L.presetHelp);

        // DSP: its settings (on or off is at the top), the classic page's DSP tab in its order: preamp, ReplayGain (its
        // mode and gains shown while it is on), delay, balance, width, loudness (its level shown while it is on)
        var cc = pane('dsp');
        cc.classList.add('controls');
        UI.dspOffNote = cc.appendChild(make('div', 'note dspoffnote'));
        UI.sliders = {};
        UI.numbers = {};
        slider(cc, 'Preamp', L.preamp || 'Preamp (dB)', L.preampHelp, -30, 0, 0.1, ' dB', 0, false);
        UI.rg = control(cc, 'replaygain', L.replayGain || 'Replay Gain', L.replayGainHelp);
        UI.rgSw = UI.rg.c.appendChild(switchButton(function (on) { change('ReplayGain.enabled', on ? 1 : 0); }));
        UI.rg.row.classList.add('sw-row');
        UI.rgOpts = cc.appendChild(make('div', 'opts'));
        UI.rgMode = control(UI.rgOpts, 'rgmode', L.rgMode || 'Mode', L.rgModeHelp, true);
        UI.rgModeSeg = segment(UI.rgMode.c, [['3', L.rgSmart || 'Smart'], ['1', L.rgTrack || 'Track only'], ['2', L.rgAlbum || 'Album only']],
                               function (v) { change('ReplayGain.mode', Number(v)); });
        numberBox(UI.rgOpts, 'ReplayGain.fixed_gain', L.rgFixed || 'Fixed fallback gain (dB)', null, -20, 0, 0.1, -6);
        numberBox(UI.rgOpts, 'ReplayGain.spotify_gain', L.spotifyGain || 'Spotify Gain (dB)', L.spotifyGainHelp, -20, 0, 0.1, -4);
        // the classic page's own gesture: a double click puts delay, balance and width back to centre
        slider(cc, 'Delay.delay', L.delay || 'Delay (ms)', L.delayHelp, -20, 20, 0.1, '', 0, true);
        slider(cc, 'Balance', L.balance || 'Balance', L.balanceHelp, -12, 12, 0.1, '', 0, true);
        slider(cc, 'Width', L.width || 'Width', L.widthHelp, -12, 12, 0.1, '', 0, true);
        UI.loud = control(cc, 'loudness', L.loudness || 'Loudness', L.loudnessHelp);
        UI.loudSw = UI.loud.c.appendChild(switchButton(function (on) { change('Loudness.enabled', on ? 1 : 0); }));
        UI.loud.row.classList.add('sw-row');
        UI.loudOpts = cc.appendChild(make('div', 'opts'));
        slider(UI.loudOpts, 'Loudness.listening_level', L.loudLevel || 'Listening Level', L.loudLevelHelp, 50, 85, 0.1, '', 85, false, true);
        saveRow(cc, 'dsp');

        // Sample Rate Converter: off, PCM (its target and max rate) or DSD (its rate)
        var sc = pane('src');
        sc.classList.add('controls');
        UI.srcOffNote = sc.appendChild(make('div', 'note dspoffnote'));
        UI.src = control(sc, 'src', L.convertTo || 'Convert to', L.srcHelp);
        UI.srcSeg = segment(UI.src.c, [['off', L.off || 'Off'], ['pcm', 'PCM'], ['dsd', 'DSD']], function (v) {
            change('Upsample', v === 'pcm' ? 'on' : v);
        });
        UI.upOpts = sc.appendChild(make('div', 'upopts'));
        UI.target = control(UI.upOpts, 'target', L.target || 'Target rate', L.upTargetHelp, true);
        UI.targetSeg = segment(UI.target.c, TARGETS.map(function (t) { return [t, TARGET_NAMES[t]]; }),
                               function (v) { change('UpsampleTarget', v); });
        UI.max = control(UI.upOpts, 'max', L.max || 'Max rate', L.upMaxHelp, true);
        UI.maxSeg = segment(UI.max.c, MAXRATES.map(function (m) { return [String(m), m ? rate(m) : (L.maxNone || 'DAC max')]; }),
                            function (v) { change('UpsampleMax', Number(v)); });
        // its filters (0.1.72.37, PCM's own): the engine takes every track to its target itself, up or down, by the one for
        // the track's rate; with the converter's PCM options, as DSD's are with its DSD ones (Simon 2026-11-05: "PCM
        // filters should also be on SRC and show when in PCM mode, Like they do for DSD")
        UI.filters = {};
        filterGroups(UI.upOpts, [['UpsamplePCMFilterCD', L.filterCd || 'Filter, 44.1/48 kHz', L.filterCdHelp],
                                 ['UpsamplePCMFilterHiRes', L.filterHiRes || 'Filter, HiRes', L.filterHiResHelp]], true);
        guideLink(UI.filters.UpsamplePCMFilterCD.parentNode, 'src');
        UI.dsdOpts = sc.appendChild(make('div', 'dsdopts'));
        UI.dsdRate = control(UI.dsdOpts, 'dsdrate', L.dsdRate || 'DSD rate', L.upDsdRateHelp, true);
        UI.dsdRateSeg = segment(UI.dsdRate.c, DSD_RATES.map(function (r) { return [String(r), DSD_RATE_NAMES[r]]; }),
                                function (v) { change('UpsampleDSDRate', Number(v)); });
        UI.dsdSrc = control(UI.dsdOpts, 'dsdsource', L.dsdSource || 'DSD sources', L.dsdSourceHelp, true);
        UI.dsdSrcSeg = segment(UI.dsdSrc.c, [['upsample', L.dsdSourceUp || 'Upsample'], ['source', L.dsdSourceOwn || 'Source rate'],
                                             ['untouched', L.dsdSourceLeave || 'Untouched']],
                               function (v) { change('UpsampleDSDSource', v); });
        // what each does, on its own button (Simon 2026-11-25); the row's help keeps the DSF caveat
        tip(UI.dsdSrcSeg.upsample, L.dsdSourceUpHelp);
        tip(UI.dsdSrcSeg.source, L.dsdSourceOwnHelp);
        tip(UI.dsdSrcSeg.untouched, L.dsdSourceLeaveHelp);
        // its filters: the engine takes every PCM track to 705.6k itself, by the one for the track's rate
        filterGroups(UI.dsdOpts, [['UpsampleFilterCD', L.filterCd || 'Filter, 44.1/48 kHz', L.filterCdHelp],
                                  ['UpsampleFilterHiRes', L.filterHiRes || 'Filter, HiRes', L.filterHiResHelp]], true);
        guideLink(UI.filters.UpsampleFilterCD.parentNode, 'src');

        // PCM Processing: the output (its resampler's filters are the converter's, on the SRC tab)
        var pp = pane('pcm');
        pp.classList.add('controls');
        UI.pcmOffNote = pp.appendChild(make('div', 'note dspoffnote'));
        UI.out = control(pp, 'output', L.output || 'Output', L.outputHelp);
        UI.outSeg = segment(UI.out.c, [['FLAC', 'FLAC 24-bit'], ['PCM', 'WAV 24-bit']],
                            function (v) { change('OutputFormat', v); });
        tip(UI.outSeg.PCM, L.outputWavHelp);   // WAV's 4 GB limit, on the WAV button

        // DSD Processing: the output (with the converter off), the decoder, the encoder
        var dp = pane('dsd');
        dp.classList.add('controls');
        UI.dsdOffNote = dp.appendChild(make('div', 'note dspoffnote'));
        UI.dsdOutput = control(dp, 'dsdoutput', L.output || 'Output', L.dsdOutHelp);
        UI.dsdOutputSeg = segment(UI.dsdOutput.c, [['pcm', L.dsdToPcm || 'DSD to PCM'], ['dsd', L.dsdToDsd || 'DSD to DSD']],
                                  function (v) { change('DSDOut', v === 'dsd' ? 1 : 0); });
        dp.appendChild(make('div', 'grp', L.decoder || 'Decoder'));
        UI.dsdCut = control(dp, 'dsdcutoff', L.dsdCutoff || 'Low-pass', L.dsdCutoffHelp);
        UI.dsdCutSeg = segment(UI.dsdCut.c, DSD_CUTOFFS.map(function (h) { return [String(h), h ? rate(h) : (L.dsdNone || 'None')]; }),
                               function (v) { change('DSDCutoff', Number(v)); });
        UI.dsdGain = control(dp, 'dsdgain', L.dsdGain || 'Gain', L.dsdGainHelp);
        UI.dsdGainSeg = segment(UI.dsdGain.c, DSD_GAINS.map(function (g) { return [String(g), (g > 0 ? '+' : '') + g + ' dB']; }),
                                function (v) { change('DSDGain', Number(v)); });
        UI.dsdInt = control(dp, 'dsdintegrator', L.dsdIntegrator || 'Integrator', L.dsdIntegratorHelp);
        UI.dsdIntSeg = segment(UI.dsdInt.c, DSD_INTEGRATORS.map(function (i) { return [i, integratorName(i)]; }),
                               function (v) { change('DSDIntegrator', v); });
        dp.appendChild(make('div', 'grp', L.encoder || 'Encoder'));
        UI.dsdMod = control(dp, 'dsdoutmod', L.dsdOutMod || 'Modulator', L.dsdModHelp);
        UI.dsdModSeg = segment(UI.dsdMod.c, [['standard', L.dsdOutStandard || 'Standard'], ['clans', 'CLANS'],
                                             ['adaptive', L.dsdOutAdaptive || 'Adaptive']],
                               function (v) { change('DSDOutMod', v); });
        guideLink(UI.dsdMod.c, 'mod');
        UI.dsdDsp = control(dp, 'dsdoutdsp', L.dsdOutDsp || 'DSP rate', L.dsdDspHelp);
        UI.dsdDspSeg = segment(UI.dsdDsp.c, DSD_DSP_RATES.map(function (r) {
                                   return [r, r === '352800' ? 'DXD' : r === 'native' ? (L.dsdNative || 'Native') : rate(r)];   // "DXD", as the classic page (Simon 2026-12-10: "DXD is enough")
                               }), function (v) { change('DSDOutDSP', v === 'native' ? v : Number(v)); });

        // PEQ (the classic page's equaliser): the response graph (Fox's own plotter and filter maths, sqdsp_graph.js and
        // sqdsp_peq_lib.js, so both pages draw the same curve), a type and Add, the bands, a filter file's import and
        // AutoEQ's headphone search
        var pq = pane('peq');
        pq.classList.add('controls', 'peq');
        UI.peqOffNote = pq.appendChild(make('div', 'note dspoffnote'));
        UI.graphBox = pq.appendChild(make('div', 'graph hide'));
        UI.graphBox.id = 'peqGraphContainer';     // the plotter reads its theme from this element ('dark')
        // (review 2026-12-13: the root's class LIST holds 'lt', beside sqdsp-wait at the first build and sqdsp-native or
        // sqdsp-nopick later; compared whole, a light theme drew the dark graph)
        UI.graphBox.classList.toggle('dark', !document.documentElement.classList.contains('lt'));
        UI.graph = UI.graphBox.appendChild(make('div'));
        UI.graph.id = 'peqGraph';
        // PEQ Bands' help with each type's (Simon 2026-12-10: "Took tip shoud run on PEQ Bands explaing the PEQ types")
        var add = control(pq, 'peqadd', noColon(L.peqBands || 'PEQ Bands'),
                          [L.peqHelp].concat(PEQ_TYPES.map(typeHelp)).filter(Boolean).join('\n\n'));
        // no type buttons here (0.1.72.77, Simon: "Having the peq type twice seems on odd choice"): Add makes a peak and
        // each band's own buttons change it (peqTakeDefaults, sqdsp_peq_lib.js), as on the classic page
        UI.addBtn = add.c.appendChild(make('button', 'btn', L.add || 'Add'));
        UI.addBtn.type = 'button';
        UI.addBtn.addEventListener('click', addBand);
        UI.bands = pq.appendChild(make('div', 'bands'));
        saveRow(pq, 'peq');   // under the bands; an import's bands wait here too
        pq.appendChild(make('div', 'grp', L.importFilters || 'Import Filters'));
        UI.drop = pq.appendChild(make('div', 'drop'));
        UI.drop.appendChild(make('span', 'drop-t', L.dropZone || 'Drop a REW or FIR WAV file here'));
        UI.filePick = UI.drop.appendChild(make('input', 'hide'));
        UI.filePick.type = 'file';
        UI.filePick.accept = '.txt,.wav,text/plain,audio/wav';
        var choose = UI.drop.appendChild(make('button', 'btn', L.chooseFile || 'Choose file'));
        choose.type = 'button';
        choose.addEventListener('click', function () { UI.filePick.click(); });
        UI.filePick.addEventListener('change', function () {
            var files = UI.filePick.files;
            if (files && files.length > 1) { fileNote(L.fileOne || 'One file at a time'); }
            else if (files && files.length) { importFile(files[0]); }
            UI.filePick.value = '';
        });
        ['dragenter', 'dragover'].forEach(function (ev) {
            UI.drop.addEventListener(ev, function (e) { e.preventDefault(); e.stopPropagation(); UI.drop.classList.add('over'); });
        });
        UI.drop.addEventListener('dragleave', function () { UI.drop.classList.remove('over'); });
        UI.drop.addEventListener('drop', function (e) {
            e.preventDefault();
            e.stopPropagation();
            UI.drop.classList.remove('over');
            var files = e.dataTransfer && e.dataTransfer.files;
            if (files && files.length > 1) { fileNote(L.fileOne || 'One file at a time'); }
            else if (files && files.length) { importFile(files[0]); }
        });
        UI.fileNote = pq.appendChild(make('div', 'note filenote'));
        UI.aeq = control(pq, 'autoeq', [L.headphoneEq || 'Headphone', L.headphoneEqExp || 'EQ'].join(' '), L.headphoneEqHelp);
        UI.aeqInput = UI.aeq.c.appendChild(make('input', 'aeq'));
        UI.aeqInput.type = 'text';
        UI.aeqInput.autocomplete = 'off';
        UI.aeqInput.spellcheck = false;
        UI.aeqInput.placeholder = L.headphoneEqFind || 'Type headphone name (min. 2 chars)...';
        UI.aeqInput.setAttribute('aria-label', [L.headphoneEq || 'Headphone', L.headphoneEqExp || 'EQ'].join(' '));
        UI.aeqList = pq.appendChild(make('div', 'aeqlist hide'));
        UI.aeqInput.addEventListener('focus', function () { aeqIndex(); });
        UI.aeqInput.addEventListener('input', aeqSearchSoon);
        UI.aeqInput.addEventListener('keydown', function (e) { if (e.key === 'Escape') { aeqShow([]); } });

        // Convolution (the classic page's): the room-correction impulse, which saves at once, and its strength
        var cv = pane('conv');
        cv.classList.add('controls');
        UI.convOffNote = cv.appendChild(make('div', 'note dspoffnote'));
        UI.fir = control(cv, 'fir', noColon(L.firFile || 'Load FIR File'), L.firHelp);
        UI.firSel = UI.fir.c.appendChild(make('select', 'filter'));
        UI.firSel.setAttribute('aria-label', noColon(L.firFile || 'Load FIR File'));
        UI.firSel.addEventListener('change', function () { change('FIRWavFile', UI.firSel.value); });
        slider(cv, 'FIRStrength', L.firStrength || 'FIR Strength', L.firStrengthHelp, 0, 100, 1, '', 100, false);
        saveRow(cv, 'conv');

        // Crossfeed (the classic page's): saves at once
        var xf = pane('xfeed');
        xf.classList.add('controls');
        UI.xfOffNote = xf.appendChild(make('div', 'note dspoffnote'));
        // "Crossfeed Levels" the row's own label, the five beside it as every tab's first row (Simon 2026-12-12, option B
        // from the examples: the heading over the buttons "doesnt line up or the buttons when switching view"); where the
        // five do not fit beside it (a phone, a 1024 px landscape tablet) its dropdown instead ("on mobile it needs a
        // selector like PEQ not buttons", sqdsp_live.css; fitRows)
        UI.xf = control(xf, 'crossfeed', L.xfeedSettings || 'Crossfeed Levels', L.crossfeedHelp);
        UI.xfSeg = segment(UI.xf.c, XFEEDS.map(function (x) { return [x, XFEED_NAMES[x]]; }), function (v) { change('Crossfeed', v); }, true);
        UI.xfSel = UI.xf.c.appendChild(make('select', 'xfsel'));
        UI.xfSel.setAttribute('aria-label', L.crossfeed || 'Crossfeed');
        XFEEDS.forEach(function (x) { var o = UI.xfSel.appendChild(make('option', null, XFEED_NAMES[x])); o.value = x; });
        UI.xfSel.addEventListener('change', function () { change('Crossfeed', UI.xfSel.value); });

        // support: Fox's Ko-fi and Simon's Buy Me a Coffee (Simon 2026-11-20), plain links, no outside script
        var sup = make('div', 'support');
        [['https://ko-fi.com/Y8Y31UOE3D', 'Ko-fi (Foxenfurter)'], ['https://buymeacoffee.com/crystalgipsy', 'Buy me a coffee (CrystalGipsy)']].forEach(function (l) {
            var a = sup.appendChild(make('a', 'btn', l[1]));
            a.href = l[0];
            a.target = '_blank';
            a.rel = 'noopener';
        });
        app.appendChild(sup);

        // Debug, the last tab (Simon 2026-12-12: "a new settings tab menu called Debug and we move debug and exact length as
        // those are for debugging"): the engine's debug log (every player's, saved at once) and the player's Exact length
        // (on by default since 0.1.72.57; dimmed while the DSP is off)
        var dbg = pane('debug');
        dbg.classList.add('controls');
        UI.debug = control(dbg, 'debuglog', L.debugLog || 'Debug', L.debugLogHelp);
        UI.debugSw = UI.debug.c.appendChild(switchButton(setDebug));
        UI.debug.row.classList.add('sw-row');
        UI.exact = control(dbg, 'exact', L.exact || 'Exact length', L.exactHelp);
        UI.exactSw = UI.exact.c.appendChild(switchButton(function (on) { change('ExactLength', on ? 1 : 0); }));
        UI.exact.row.classList.add('sw-row');
        // Stages (Simon 2026-12-12: "keep stages but we move it to debug where its useful"): each stage's share of the CPU,
        // from /proc (Linux), hidden where there is none; renderStatus fills it with the Signal tab's rows
        pathRow(dbg.appendChild(make('div', 'rows stagerows')), 'stages', L.stages || 'Stages');

        var saved = null;
        try { saved = window.localStorage.getItem('sqdsp-tab'); } catch (e) { saved = null; }
        showTab(TAB || saved || 'signal');
        renderControls();
        renderPresets();
        renderStatus();
    }

    // A filter choice per group (the engine's --upfilter): one dropdown of the filters, grouped by family, labelled by
    // the group. sub: the rows as sub-rows (the converter's options).
    function filterGroups(parent, groups, sub) {
        groups.forEach(function (g) {
            var key = g[0], row = control(parent, key, g[1], g[2] || null, sub), sel = row.c.appendChild(make('select', 'filter'));
            var group = null;
            sel.setAttribute('aria-label', g[1]);
            FILTERS.forEach(function (f) {
                if (!group || group.dataset.f !== f[1]) {
                    group = sel.appendChild(make('optgroup'));
                    group.dataset.f = f[1];
                    group.label = familyName(f[1]);
                }
                var o = group.appendChild(make('option', null, filterName(f[0])));
                o.value = f[0];
            });
            sel.addEventListener('change', function () { change(key, sel.value); });
            UI.filters[key] = sel;
        });
    }

    // the filter guide (filters.html, 0.1.72.59; Simon 2026-11-23): a plain link beside the choice, at the part it is
    // about ('src', 'mod'); the version in its address, as the page's own files. Framed, in the frame (Simon 2026-11-25:
    // "It should just open in its iframe"): Material's dialog takes a plain link's click into its own frame and its back
    // arrow returns here, so a new tab there opened a second window as well. A new tab only when the page has the window.
    // Framed with settings not saved (Simon 2026-11-25: "when moving to guide ... ask user to save before moving"): the
    // click waits, Material's handler too, for the page's question (leaveGuard); answered, the same click again, which
    // Material and the browser then take. Standalone the guide is a new tab and the page stays: nothing is asked.
    // the filter guide: at the row's end wider than a phone, on its label's line on a phone (a second link in the label;
    // sqdsp_live.css), as the classic page has it
    function guideLink(parent, part) {
        var a = guideLinkOne(parent, part, 'guide');
        var row = parent.closest && parent.closest('.ctl'), k = row && row.querySelector(':scope > .k');
        if (k) { guideLinkOne(k, part, 'guide guide-k'); }
        return a;
    }
    function guideLinkOne(parent, part, cls) {
        var a = parent.appendChild(make('a', cls, L.filterGuide || 'Filter guide'));
        a.href = '/plugins/SqueezeDSP/filters.html?v=' + encodeURIComponent(CFG.version || '') + '#' + part;
        if (!inFrame()) { a.target = '_blank'; }
        a.rel = 'noopener';
        a.addEventListener('click', function (e) {
            if (a.dataset.go) { delete a.dataset.go; return; }   // the click sent once answered: let it through
            if (!inFrame() || (!dirty() && !ASKING)) { return; }
            e.preventDefault();
            e.stopPropagation();   // Material listens on the document: it waits for the answer as well
            leaveGuard(function () { if (a.isConnected) { a.dataset.go = '1'; a.click(); } });
        });
        return a;
    }

    // inside another page's frame (Material's dialog); a frame of another origin throws on window.top: framed too
    function inFrame() {
        try { return window.top !== window.self; } catch (e) { return true; }
    }

    // MATERIAL'S EXTRAS (Simon 2026-12-09: "The buttons are for oiur two views not extras that stays as it is"): opened
    // from Material's Extras list, Material types the page 'extras' and draws its own player switch in the title, whose
    // pick reloads this page with the address's player id swapped (iframe-dialog.js 760, 849, setPlayer 1156-1177); so
    // there the page draws no player dropdown of its own and its address keeps its player. Material's player menu opens the
    // same address (Plugin.pm postinitPlugin).
    function materialExtras() {
        try {
            if (!window.frameElement || window.frameElement.id !== 'embeddedIframe') { return false; }
            var dlg = window.parent.document.getElementById('iframe-page');
            if (dlg && dlg.__vue__ && dlg.__vue__.page) { return dlg.__vue__.page === 'extras'; }
            return !!window.parent.document.querySelector('#iframe-toolbar .v-toolbar__title.pointer');
        } catch (e) { return false; }
    }

    function familyName(f) { return SqdspPath.familyName(f, L); }

    function filterName(v) { return SqdspPath.filterName(v, L); }

    function nameOf(id) {
        for (var i = 0; i < PLAYERS.length; i++) { if (PLAYERS[i].id === id) { return PLAYERS[i].name; } }
        return id;
    }

    // one tab shown, the last one used remembered in this browser
    // MORE TABS THAT WAY (Simon 2026-12-10: "For a view that goes off page is it possible to indicate in some way?"; a fade
    // and an arrow): where the row of tabs is wider than the screen, the end it runs past fades and shows an arrow, gone
    // once scrolled to that end; the arrow moves the row along (most of a screen). Nothing shows where every tab fits.
    // (the fade and arrow: js/sqdsp_width.js SqdspMore, shared with the classic page's tab row)
    function moreTabs(bar) {
        var holder = document.createElement('div');
        holder.appendChild(bar);
        return window.SqdspMore.wrap(bar, 'tabwrap');
    }

    // (one copy: js/sqdsp_width.js SqdspMore.inView, kept inside the row's ends)
    function inView(el) {
        if (window.SqdspMore) { window.SqdspMore.inView(el); }
    }

    function showTab(key) {
        if (!UI || !UI.panes[key]) { key = 'signal'; }
        TAB = key;
        if (key === 'presets') { showCurrentPreset(); }   // the Presets tab opens on the player's current preset
        if (window.SqdspFill) { setTimeout(window.SqdspFill.fit, 0); }   // the new tab's card down to the support links
        Object.keys(UI.panes).forEach(function (k) {
            UI.panes[k].classList.toggle('on', k === key);
            UI.tabs[k].setAttribute('aria-selected', k === key ? 'true' : 'false');
        });
        fitRowsNow();   // its rows measured now they are shown, before it is painted (a row never seen wide, then narrow)
        try { window.localStorage.setItem('sqdsp-tab', key); } catch (e) {}
        inView(UI.tabs[key]);
        if (key === 'peq') { drawGraphSoon(); }    // the graph has a size only while its tab shows
    }

    // a slider with its number box (the classic page's pair), both waiting for Apply. key: its settings path; dflt: its
    // value when the settings hold none; centre: a double click puts it back to 0; sub: a sub-row
    function slider(parent, key, label, help, min, max, step, unit, dflt, centre, sub) {
        var ctl = control(parent, key, label, help, sub);
        var range = make('input', 'range');
        range.type = 'range'; range.min = min; range.max = max; range.step = String(step);
        range.setAttribute('aria-label', label);
        var val = make('span', 'val');
        var box = val.appendChild(make('input', 'num'));
        box.type = 'number'; box.min = min; box.max = max; box.step = String(step);
        box.setAttribute('aria-label', label);
        if (unit) { val.appendChild(make('span', 'unit', unit)); }
        ctl.c.appendChild(range);
        ctl.c.appendChild(val);
        var s = { ctl: ctl, range: range, val: val, box: box, unit: unit, min: min, max: max, step: step, dflt: dflt };
        function pend(v) {
            PENDING[key] = clampStep(v, s);
            renderSliders();
            if (key === 'Loudness.listening_level') { drawGraphSoon(); }
        }
        range.addEventListener('input', function () { pend(range.value); });
        // a typed value, once committed, shown as kept (held to its range and step) though the box still has the focus
        box.addEventListener('change', function () {
            if (box.value === '') {
                var was = has(PENDING, key) ? PENDING[key] : num(getPath(client() || {}, key), dflt);
                box.value = Number(was).toFixed(decimals(step));
                return;
            }
            pend(box.value);
            box.value = PENDING[key].toFixed(decimals(step));
        });
        if (centre) { range.addEventListener('dblclick', function () { range.value = 0; pend(0); }); }
        UI.sliders[key] = s;
        return s;
    }

    // a number box alone (ReplayGain's gains, as on the classic page), waiting for Apply
    function numberBox(parent, key, label, help, min, max, step, dflt) {
        var ctl = control(parent, key, label, help, true);
        var val = ctl.c.appendChild(make('span', 'val'));
        var box = val.appendChild(make('input', 'num'));
        box.type = 'number'; box.min = min; box.max = max; box.step = String(step);
        box.setAttribute('aria-label', label);
        var s = { ctl: ctl, val: val, box: box, min: min, max: max, step: step, dflt: dflt };
        box.addEventListener('change', function () {
            if (box.value === '') {
                var was = has(PENDING, key) ? PENDING[key] : num(getPath(client() || {}, key), dflt);
                box.value = Number(was).toFixed(decimals(step));
                return;
            }
            PENDING[key] = clampStep(box.value, s);
            renderSliders();
            box.value = PENDING[key].toFixed(decimals(step));
        });
        UI.numbers[key] = s;
        return s;
    }

    function decimals(step) { var t = String(step); return t.indexOf('.') < 0 ? 0 : t.length - t.indexOf('.') - 1; }
    // a typed or slid value inside its range, on its step (the classic page's valInputDecimal holds it to the range)
    function clampStep(v, s) {
        var n = Number(v);
        if (!isFinite(n)) { n = s.dflt; }
        n = Math.min(s.max, Math.max(s.min, n));
        var f = Math.pow(10, decimals(s.step));
        return Math.round(n * f) / f;
    }

    function control(parent, key, label, help, sub) {
        var row = make('div', 'ctl' + (sub ? ' sub-ctl' : ''));
        row.dataset.k = key;
        var k = row.appendChild(make('div', 'k', label));
        tip(k, help);
        var c = row.appendChild(make('div', 'c'));
        var note = row.appendChild(make('div', 'note'));
        parent.appendChild(row);
        return { row: row, c: c, note: note };
    }

    // a switch: its row keeps label and switch on one line at any width (.sw-row)
    function switchButton(onToggle) {
        var b = make('button', 'sw');
        b.type = 'button';
        b.setAttribute('role', 'switch');
        b.setAttribute('aria-checked', 'false');
        b.addEventListener('click', function () {
            if (b.disabled) { return; }
            onToggle(b.getAttribute('aria-checked') !== 'true');
        });
        return b;
    }

    function setSwitch(b, on, disabled) {
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        b.disabled = !!disabled;
    }

    // A ROW OF CHOICES (Simon 2026-12-10: "only two sizes of buttons and the rows use that size not mixed ... 3 buttons max on
    // a row on phone"): every choice Small (Wide is gone, sqdsp_live.css); more than three also a dropdown, the
    // row's form on a phone (noSelect: a row with its own already, Crossfeed's and a PEQ band's type)
    function segment(parent, options, onPick, noSelect) {
        var seg = make('div', 'seg' + (options.length > 3 && !noSelect ? ' many' : ''));
        seg.setAttribute('role', 'radiogroup');
        var buttons = {};
        options.forEach(function (o) {
            var b = make('button', null, o[1]);
            b.type = 'button';
            b.setAttribute('role', 'radio');
            b.setAttribute('aria-checked', 'false');
            b.dataset.value = o[0];
            b.addEventListener('click', function () {
                if (b.disabled || b.getAttribute('aria-checked') === 'true') { return; }
                onPick(o[0]);
            });
            buttons[o[0]] = b;
            seg.appendChild(b);
        });
        parent.appendChild(seg);
        if (options.length > 3 && !noSelect) {
            var sel = parent.appendChild(make('select', 'segsel'));
            options.forEach(function (o) { var op = sel.appendChild(make('option', null, o[1])); op.value = o[0]; });
            sel.addEventListener('change', function () { onPick(sel.value); });
            seg.sqdspSel = sel;
        }
        return buttons;
    }

    function setSegment(buttons, value, disabledValues) {
        Object.keys(buttons).forEach(function (v) {
            buttons[v].setAttribute('aria-checked', v === String(value) ? 'true' : 'false');
            buttons[v].disabled = !!(disabledValues && disabledValues.indexOf(v) >= 0);
        });
        // the phone's dropdown of the same row (segment)
        var first = buttons[Object.keys(buttons)[0]], sel = first && first.parentNode && first.parentNode.sqdspSel;
        if (sel) {
            sel.value = String(value);
            [].forEach.call(sel.options, function (o) { o.disabled = !!(disabledValues && disabledValues.indexOf(o.value) >= 0); });
        }
    }

    // ---------------------------------------------------------------- rendering
    // A PLAYER'S MAC ADDRESS ON A LONG HOVER (Simon 2026-12-10: "I want a log hover option on each player to show its mac
    // addrress ... its a useful reference to sdp settnigs as they are saved per mac addrress"): the mouse held on the Player
    // dropdown 0.6 s shows the chosen player's address under it, in the help box both pages share (js/sqdsp_tip.js); none
    // on touch (Simon 2026-12-10: "None on touch"). The classic page had the same.

    // THE PLAYER, A DROPDOWN (Simon 2026-12-10: "revert to use selector menus for player ... if there is a player with a very
    // long name buttons are not going to work"; the name shown cut short, never wrapped: sqdsp_live.css .picksel). Only
    // where nothing else picks the player: in Material every way in is its Extras address, its own switch in the title
    // (materialExtras; Plugin.pm postinitPlugin). The chosen player's address on a long hover, as the buttons had (macTip).
    function renderPick() {
        var none = PLAYERS.length < 2 || materialExtras();
        var card = $('pickcard');
        if (card) { card.classList.toggle('hide', none); }
        document.documentElement.classList.toggle('sqdsp-nopick', none);   // (sqdsp_live.css: the sections straight under DSP Engine)
        var pick = $('pick');
        if (!pick) { return; }
        if (none) { pick.textContent = ''; return; }
        var sel = pick.querySelector('select');
        if (!sel) {
            pick.textContent = '';
            sel = pick.appendChild(make('select', 'picksel'));
            sel.setAttribute('aria-label', L.player || 'Player');
            // changes waiting for Save asked first (leaveGuard); Cancel puts the dropdown back
            sel.addEventListener('change', function () {
                var to = sel.value;
                // the page stays: the browser's question on a later way out is asked again (LEAVING back off)
                leaveGuard(function () { LEAVING = false; select(to, true); schedule(0); }, function () { sel.value = PID || ''; });
            });
            window.SqdspTip.set(sel, function () { return PID || ''; }, 600);
        }
        sel.textContent = '';
        PLAYERS.forEach(function (p) {
            var o = make('option', p.connected ? '' : 'off', p.name);
            o.value = p.id;
            sel.appendChild(o);
        });
        sel.value = PID || '';
    }

    // what the server will actually do with a stored value (Upsample::options, Configuration.pm)
    function effective(c, can) {
        var tg = String(c.UpsampleTarget || '').toLowerCase();
        if (TARGETS.indexOf(tg) < 0) { tg = 'family'; }
        // the converter's mode as stored (Upsample::mode: 'on' PCM, 'dsd' DSD, else off) and as the server runs it: PCM
        // needs the stream-start hook and the player's top rate, DSD the player's DSD and the hook (dsdSpec; the engine
        // resamples for both, no soxr: 0.1.72.33, 0.1.72.37); and its DSD rate (Upsample::options): one of the four, in
        // digits alone, else DSD64
        var want = converter(c);
        var mode = (want === 'pcm' && can.upOk) ? 'pcm' : (want === 'dsd' && can.upDsdOk) ? 'dsd' : 'off';
        var dr = /^\d+$/.test(String(c.UpsampleDSDRate)) ? Number(c.UpsampleDSDRate) : 2822400;
        if (DSD_RATES.indexOf(dr) < 0) { dr = 2822400; }
        // the max rate: one the server knows, at or below the player's top rate for its output (up_limits:
        // FLAC out, WAV out); above it, the player's own
        var limits = String(can.upLimits || '').split(',');
        var limit = num(c.OutputFormat === 'PCM' && can.wavOk ? limits[1] : limits[0], 0);
        var mx = num(c.UpsampleMax, 0);
        if (MAXRATES.indexOf(mx) < 0 || (limit && mx > limit)) { mx = 0; }
        return { target: tg, max: mx, limit: limit, want: want, mode: mode, dsdrate: dr };
    }

    // an engine filter as the plugin reads it (Upsample::filters, pcmFilters): one of FILTERS, in any case, else its default
    function filterOf(c, key) {
        var v = String(c && c[key] != null ? c[key] : '').toLowerCase();
        return FILTERS.some(function (f) { return f[0] === v; }) ? v : FILTER_DEFAULTS[key];
    }

    // the Sample Rate Converter's mode as the plugin reads the player's Upsample (Upsample::mode)
    function converter(c) {
        var v = String(c.Upsample == null ? '' : c.Upsample).toLowerCase();
        return v === 'on' ? 'pcm' : v === 'dsd' ? 'dsd' : 'off';
    }

    function whyNoUpsample(can) {
        if (can.upWhy === 'reduced') { return L.noUpReduced || ''; }
        if (can.upWhy === 'nomax') { return L.noMax || ''; }
        if (can.upWhy === 'hook') { return L.noHook || ''; }
        return '';
    }

    // the red bar: shown while the server reports "Prefer native format" on
    function renderNative() {
        if (!UI || !UI.native) { return; }
        UI.native.classList.toggle('hide', !(CAN && CAN.preferNative));
        // the page's root marked while the red bar shows (sqdsp_live.css: the player's dropdown level with it in the landscape
        // layout); a class, not a :has() rule on the body, which re-tests on every change anywhere in the page
        document.documentElement.classList.toggle('sqdsp-native', !!(CAN && CAN.preferNative));
        UI.nativeOff.disabled = false;
    }

    // its button: LMS's own `pref` command (no player), then the settings read again, so the bar goes once it is off
    function nativeOff() {
        if (!UI || !UI.nativeOff) { return; }
        UI.nativeOff.disabled = true;
        rpc('', ['pref', 'prioritizeNative', '0']).then(function () { return loadSettings(); },
            function () { return loadSettings(); }).then(renderNative, renderNative);
    }

    function renderControls() {
        NOTE();
        if (!UI) { return; }
        renderNative();
        // what is stored, with what waits for Apply over it (Reset, a slider, a band)
        var c = view(), can = CAN;
        var ready = !!(c && can);
        Object.keys(UI.panes).forEach(function (k) { if (k !== 'presets') { UI.panes[k].classList.toggle('dimmed', !ready); } });
        if (!ready) {
            UI.dspSw.disabled = true;
            UI.exactSw.disabled = true;
            UI.debugSw.disabled = true;
            UI.reset.disabled = true;
            return;
        }
        var dspOn = String(c.Bypass) === '0';
        setSwitch(UI.dspSw, dspOn && can.dspOk, !can.dspOk);
        setSwitch(UI.exactSw, String(c.ExactLength) === '1', !can.dspOk);
        UI.exact.row.classList.toggle('dimmed', !(dspOn && can.dspOk));

        // the Sample Rate Converter as the server runs it (effective): one it cannot run shows as off, and says why
        var e = effective(c, can);
        var want = e.want, mode = e.mode;
        var noDsd = !can.dsdOutOk ? (can.outReduced ? (L.dsdOutNoReduced || '') : (L.dsdOutNoDsf || '')) : whyNoUpsample(can);
        setSegment(UI.srcSeg, mode, [].concat(can.upOk ? [] : ['pcm'], can.upDsdOk ? [] : ['dsd']));
        tip(UI.srcSeg.pcm, can.upOk ? '' : whyNoUpsample(can));
        tip(UI.srcSeg.dsd, can.upDsdOk ? '' : noDsd);
        UI.upOpts.classList.toggle('hide', mode !== 'pcm');
        UI.dsdOpts.classList.toggle('hide', mode !== 'dsd');
        // no line saying why a control is greyed or overridden (Simon 2026-12-10: "still text over explaining This player does not take native DSD, With the DSP rate Native on DSD"); a greyed converter button keeps its why on hover
        setSegment(UI.targetSeg, e.target);
        setSegment(UI.maxSeg, String(e.max), MAXRATES.filter(function (m) { return m && e.limit && m > e.limit; }).map(String));
        setSegment(UI.dsdRateSeg, String(e.dsdrate));
        setSegment(UI.dsdSrcSeg, dsdSource(c));
        Object.keys(UI.filters).forEach(function (key) {
            if (document.activeElement !== UI.filters[key]) { UI.filters[key].value = filterOf(c, key); }
        });

        // PCM processing: the output (every track's but on the converter to DSD)
        var pcm = c.OutputFormat === 'PCM' && can.wavOk;
        setSegment(UI.outSeg, pcm ? 'PCM' : 'FLAC', can.wavOk ? [] : ['PCM']);
        UI.out.row.classList.toggle('overridden', mode === 'dsd');

        // DSD processing: the output, only with the converter off (Configuration::dsdOut); a player that cannot take DSD
        // gets PCM, and says why; the decoder; the encoder, as the plugin and the engine take them
        var dsdOutOn = can.dsdOutOk && dsdOut(c);
        setSegment(UI.dsdOutputSeg, dsdOutOn ? 'dsd' : 'pcm', can.dsdOutOk ? [] : ['dsd']);
        UI.dsdOutput.row.classList.toggle('overridden', mode !== 'off');
        setSegment(UI.dsdCutSeg, String(dsdCutoff(c)));
        setSegment(UI.dsdGainSeg, String(dsdGain(c)));
        setSegment(UI.dsdModSeg, dsdOutMod(c));
        setSegment(UI.dsdDspSeg, String(dsdOutDsp(c)));
        // the integrator: native's alone, greyed (still editable) with its why on the other DSP rates
        var native = dsdOutDsp(c) === 'native';
        setSegment(UI.dsdIntSeg, dsdIntegrator(c));
        UI.dsdInt.row.classList.toggle('dimmed', !native);
        // the decoder and the DSP rate are a DSD file's alone: shown overridden, still editable, while the converter leaves
        // it untouched (the modulator is the PCM tracks' too)
        var leave = mode === 'dsd' && dsdSource(c) === 'untouched';
        [UI.dsdCut, UI.dsdGain, UI.dsdInt, UI.dsdDsp].forEach(function (r) { r.row.classList.toggle('overridden', leave); });

        // what DSP on drives: dimmed while it is off, still editable, and the tabs that hold it say so
        // DSP tab: ReplayGain and loudness, their options shown only while they are on (as the classic page)
        var rg = c.ReplayGain || {}, rgOn = truthy(rg.enabled);
        setSwitch(UI.rgSw, rgOn, false);
        UI.rgOpts.classList.toggle('hide', !rgOn);
        var mode = String(num(rg.mode, 3));
        setSegment(UI.rgModeSeg, ['1', '2', '3'].indexOf(mode) >= 0 ? mode : '3');
        var loudOn = truthy((c.Loudness || {}).enabled);
        setSwitch(UI.loudSw, loudOn, false);
        UI.loudOpts.classList.toggle('hide', !loudOn);
        // Crossfeed as the engine takes it (any case), else off
        var xv = String(c.Crossfeed == null ? '' : c.Crossfeed).toLowerCase();
        setSegment(UI.xfSeg, XFEEDS.indexOf(xv) >= 0 ? xv : 'off');
        UI.xfSel.value = XFEEDS.indexOf(xv) >= 0 ? xv : 'off';
        // the engine's debug log, every player's
        setSwitch(UI.debugSw, !!can.debugLog, false);
        UI.reset.disabled = false;

        // what DSP on drives: every tab but Presets and Debug shows only "DSP is off for this player." while it is off (Simon
        // 2026-12-10: "If the DSP is off nothing should show other than the message DSP is off for this player. same for
        // all the menus"; sqdsp_live.css .dspoff), as the classic page's
        ['signal', 'dsp', 'src', 'pcm', 'dsd', 'peq', 'conv', 'xfeed'].forEach(function (k) { UI.panes[k].classList.toggle('dspoff', !dspOn); });
        [UI.sgOffNote, UI.dspOffNote, UI.srcOffNote, UI.pcmOffNote, UI.dsdOffNote, UI.peqOffNote, UI.convOffNote, UI.xfOffNote].forEach(function (n) {
            n.textContent = dspOn ? '' : (L.dspOffTab || '');
        });
        Object.keys(UI.sliders).forEach(function (k) { UI.sliders[k].ctl.row.classList.toggle('dimmed', !dspOn); });
        renderSliders();
        renderFirs();
        renderPEQ();
        // the Signal tab drawn again with the settings: Clipping judges a peak against the player's ReplayGain and the DSP
        // stage lists the parts that are on, both read from client() (review 2026-12-13: the first round's reads go
        // together, so the status could be drawn before the settings came, as if ReplayGain were off, until the next read)
        renderStatus();
        tipRefresh();   // a greyed button's why may have changed, and the clipping dots are new elements
        fitRows();
    }

    // ROWS THAT DO NOT FIT (Simon 2026-12-12, "Yes, in this build": DAC max's rates ran up to 86px past their card at
    // 605-720px wide, Crossfeed's five up to 53px at 565-620, five rows 5-10px at 390-399 with a scrollbar that takes width):
    // a row of choice buttons wider, at its buttons' own widths, than the room its card gives it takes its narrow form at
    // ANY width: more than three choices, or Crossfeed's five, the dropdown; two or three, the row's width shared. The phone
    // rules (<=600, <=560, <=389) stay as they are. A hidden tab's rows are measured when it is shown.
    var FIT_RAF = null;
    function fitRows() {
        if (FIT_RAF) { return; }
        FIT_RAF = (window.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(function () {
            FIT_RAF = null;
            fitRowsNow();
        });
    }
    var LANDSCAPE_Q = window.matchMedia ? '(orientation: landscape) and (min-width: 900px) and (min-height: 500px)' : null;
    function fitRowsNow() {
        var cs = getComputedStyle(document.documentElement);
        var small = parseFloat(cs.getPropertyValue('--sqdsp-btn-s')) || 106;
        // every shown row measured first, then each marked: a mark between two measures made the browser lay the page out
        // again for each row
        var marks = [], land = LANDSCAPE_Q && window.matchMedia(LANDSCAPE_Q).matches;
        Array.prototype.forEach.call(document.querySelectorAll('.tabpane.on .seg, .card .seg'), function (seg) {
            var c = seg.parentNode;
            if (!c) { return; }
            // a band's type (2026-12-12, review): its dropdown where the five do not fit the band (they ran past it at
            // 561-600px); measured whether the buttons show or not, as the dropdown hides them; landscape has its own,
            // unmarked before the check below (review 2026-12-13: its .band-h is display: contents there, no boxes, so a
            // mark made in portrait stayed after the turn)
            var band = c.classList.contains('band-h');
            if (band && land) { marks.push([seg, false, c]); return; }
            if (!c.getClientRects().length) { return; }   // hidden: later
            var pc = getComputedStyle(c), room = c.clientWidth - (parseFloat(pc.paddingLeft) || 0) - (parseFloat(pc.paddingRight) || 0);
            var n = seg.children.length;
            if (room <= 0 || !n) { return; }
            marks.push([seg, n * small + (n - 1) * 8 > room + 0.5, band ? c : null]);
        });
        marks.forEach(function (m) {
            if (m[2]) { m[2].classList.toggle('narrowtype', m[1]); return; }
            m[0].classList.toggle('narrow', m[1]);
            var ctl = m[0].closest('.ctl');
            if (ctl && ctl.dataset.k === 'crossfeed') { ctl.classList.toggle('narrow', m[1]); }
        });
    }

    // the DSD settings as the engine takes them (LyrionDSPSettings buildConfig): unset or out of range, its default
    function dsdCutoff(c) { var v = num(c.DSDCutoff, NaN); return (v === 0 || (v > 20000 && v <= 60000)) ? v : 30000; }
    function dsdGain(c) { var v = num(c.DSDGain, NaN); return (v >= -24 && v <= 12) ? v : 0; }
    // a DSD file under the converter to DSD, as the plugin takes the player's UpsampleDSDSource (trimmed, any case), else upsample
    function dsdSource(c) {
        var v = String(c.UpsampleDSDSource == null ? '' : c.UpsampleDSDSource).replace(/^[ "]+|[ "]+$/g, '').toLowerCase();
        return DSD_SOURCES.indexOf(v) >= 0 ? v : 'upsample';
    }
    // DSD out as the plugin takes it (Configuration::dsdOut: 1, on or true; dsdOutDSP: DXD unless 176400) and the engine
    // (LyrionDSPSettings: the modulator standard, clans or adaptive, spaces and quotes trimmed as the engine trims them,
    // else standard)
    function dsdOut(c) { return /^(?:1|on|true)$/i.test(String(c.DSDOut)); }
    function dsdOutMod(c) {
        var v = String(c.DSDOutMod == null ? '' : c.DSDOutMod).replace(/^[ "]+|[ "]+$/g, '').toLowerCase();
        return DSD_MODS.indexOf(v) >= 0 ? v : 'standard';
    }
    function dsdOutDsp(c) {
        return /^[ "]*native[ "]*$/i.test(String(c.DSDOutDSP)) ? 'native' : String(c.DSDOutDSP) === '176400' ? 176400 : 352800;
    }
    // native's integrator as the engine takes the player's DSDIntegrator (lin unless int, min or nonring, trimmed, any case)
    function dsdIntegrator(c) {
        var v = String(c.DSDIntegrator == null ? '' : c.DSDIntegrator).replace(/^[ "]+|[ "]+$/g, '').toLowerCase();
        return DSD_INTEGRATORS.indexOf(v) >= 0 ? v : 'lin';
    }
    function integratorName(i) { return SqdspPath.integratorName(i, L); }

    function renderSliders() {
        if (!UI) { return; }
        var c = client() || {};
        function shown(s, k) {
            var pending = has(PENDING, k);
            var v = pending ? PENDING[k] : num(getPath(c, k), s.dflt);
            // never move a thumb the user is holding, nor a number being typed
            if (s.range && (document.activeElement !== s.range || !pending)) { s.range.value = v; }
            if (document.activeElement !== s.box) { s.box.value = v.toFixed(decimals(s.step)); }
            if (s.range) { s.range.disabled = !DATA; }
            s.box.disabled = !DATA;
            s.val.classList.toggle('pending', pending);
        }
        Object.keys(UI.sliders).forEach(function (k) { shown(UI.sliders[k], k); });
        Object.keys(UI.numbers).forEach(function (k) { shown(UI.numbers[k], k); });
        renderSave();
    }

    // Save beside what waits (Simon 2026-11-25: "put the apply button/ or call it Save in Red if it needs saving, next to
    // the areas that it applies to rather than at top the others all save with buttons"): a row at the foot of each tab
    // whose controls wait (DSP, PEQ under its bands, Convolution), and one beside Reset for what Reset left waiting that
    // no tab's row holds; each shown, red, only while one of its own settings waits, and each saves all that waits
    function saveRow(parent, area) {
        var r = parent.appendChild(make('div', 'applyrow hide'));
        r.dataset.area = area;
        // said plainly (Simon 2026-11-25: "say settings will be lost or save now")
        r.appendChild(make('span', 'unsaved', L.unsaved || 'Not saved: settings will be lost unless you save now.'));
        var b = r.appendChild(make('button', 'btn save', L.apply || 'Save'));
        b.type = 'button';
        b.disabled = true;
        b.addEventListener('click', function () { applyPending(); });
        UI.saveRows[area] = r;
        return r;
    }
    // the row a waiting setting shows in: the tab holding its control (the bands: PEQ's); else beside Reset
    function areaOf(k) {
        if (k === 'Filters') { return 'peq'; }
        var s = UI.sliders[k] || UI.numbers[k];
        var p = s ? s.ctl.row.closest('.tabpane') : null;
        return p && UI.saveRows[p.dataset.t] ? p.dataset.t : 'top';
    }
    function renderSave() {
        var want = {};
        Object.keys(PENDING).forEach(function (k) { want[areaOf(k)] = true; });
        Object.keys(UI.saveRows).forEach(function (a) {
            UI.saveRows[a].classList.toggle('hide', !want[a]);
            UI.saveRows[a].lastChild.disabled = !want[a];
        });
        // Reset's old row under the switches: only while its Save shows
        if (UI.dspActs) {
            UI.dspActs.classList.toggle('hide', !want.top);
            UI.dspActs.parentNode.classList.toggle('acts', !!want.top);   // its card grows to hold it (sqdsp_live.css .acts)
        }
    }

    // Reset (the classic page's LocalClearSettings): every DSP setting back to a new player's, SAVED AT ONCE (Simon
    // 2026-11-25: "reset should reset it should not need a save"); how the player is fed kept (RESET_KEEP); the DSP left
    // on. Whatever else waited goes in the same save; a save that fails leaves it all waiting (applyPending), Save beside
    // Reset for what no tab holds
    function resetAll() {
        if (!client()) { return; }
        var d = defaults();
        d.Bypass = 0;
        Object.keys(d).forEach(function (k) {
            if (RESET_KEEP.indexOf(k) >= 0) { return; }
            var v = d[k];
            if (v && typeof v === 'object' && !Array.isArray(v)) {
                Object.keys(v).forEach(function (sub) { PENDING[k + '.' + sub] = v[sub]; });
            } else {
                PENDING[k] = clone(v);
            }
        });
        BAND = null;
        applyPending();
    }

    // Clear Log (the classic page's): the engine's log emptied, every player's; the peaks read again
    function clearLog() {
        var pid = PID;
        rpc(pid, ['squeezedsp.clearlog']).then(function (r) {
            if (r && r._success !== undefined && num(r._success, 0) !== 1) { throw new Error(r._message || 'not cleared'); }
            if (pid !== PID) { return; }
            PEAKS = [];
            NEED.logs = true;
            renderStatus();
        }).catch(function (e) {
            var el = $('err');
            if (el) { el.textContent = e.message; }
        });
    }

    // the engine's debug log, on or off for every player (squeezedsp.debuglog), saved at once
    function setDebug(on) {
        if (!UI || !CAN) { return; }
        UI.debugSw.disabled = true;
        rpc('', ['squeezedsp.debuglog', 'set:' + (on ? 1 : 0)]).then(function (r) {
            if (CAN) { CAN.debugLog = num(r.debug, 0) === 1; }
            flash(L.saved || 'Saved');
        }, function (e) {
            var el = $('err');
            if (el) { el.textContent = fmt(L.saveFailed || 'Not saved: %s', e.message); }
        }).then(renderControls);
    }

    // ---------------------------------------------------------------- Convolution
    // The impulse files as a dropdown, None first; the stored one matched by its path, else by its file's name (the
    // classic page's highlightMatchingOption), else shown by its name. Rebuilt only when its options change.
    function renderFirs() {
        if (!UI || !UI.firSel) { return; }
        var c = view() || {};
        var stored = String(c.FIRWavFile == null || c.FIRWavFile === '' ? '-' : c.FIRWavFile);
        var cur = firValue(stored);
        var opts = [['-', L.firNone || 'None']].concat(FIRS.map(function (f) { return [f.path, f.file]; }));
        if (cur !== '-' && !opts.some(function (o) { return o[0] === cur; })) { opts.push([cur, baseName(cur)]); }
        var sig = JSON.stringify(opts);
        if (sig !== UI.firSig) {
            UI.firSig = sig;
            UI.firSel.textContent = '';
            opts.forEach(function (o) {
                var e = UI.firSel.appendChild(make('option', null, o[1]));
                e.value = o[0];
            });
        }
        if (document.activeElement !== UI.firSel) { UI.firSel.value = cur; }
        UI.firSel.disabled = !DATA;
    }
    function firValue(stored) {
        if (!stored || stored === '-') { return '-'; }
        var norm = function (p) { return String(p).replace(/\\/g, '/'); };
        var stem = function (p) { return baseName(p).split('.')[0]; };
        var i;
        for (i = 0; i < FIRS.length; i++) { if (norm(FIRS[i].path) === norm(stored)) { return FIRS[i].path; } }
        for (i = 0; i < FIRS.length; i++) { if (stem(FIRS[i].path) === stem(stored)) { return FIRS[i].path; } }
        return stored;
    }

    // ---------------------------------------------------------------- the equaliser
    function typeName(t) {
        return { peak: L.peak || 'Peak', lowshelf: L.lowShelf || 'Low Shelf', highshelf: L.highShelf || 'High Shelf',
                 lowpass: L.lowPass || 'Low Pass', highpass: L.highPass || 'High Pass' }[t] || t;
    }
    function typeHelp(t) {
        return { peak: L.peakHelp, lowshelf: L.lowShelfHelp, highshelf: L.highShelfHelp, lowpass: L.lowPassHelp, highpass: L.highPassHelp }[t];
    }
    function bandsOf(c) { return Array.isArray(c && c.Filters) ? c.Filters : []; }
    // a band that changes the sound: a low or high pass, or a peak or shelf with a gain (one at 0 dB is flat; review 2026-12-14)
    function peqActs(f) {
        var t = String((f && f.FilterType) || 'peak').toLowerCase();
        return t === 'lowpass' || t === 'highpass' || Math.abs(num(f && f.Gain, 0)) >= 0.05;
    }
    // the bands to change: those waiting for Apply, else a copy of the stored ones, which then wait
    function editBands() {
        if (!has(PENDING, 'Filters')) { PENDING.Filters = clone(bandsOf(client())); }
        return PENDING.Filters;
    }
    // a band as Add makes it (the classic page's AddPEQBand: PEQ_BAND_DEFAULTS, sqdsp_peq_lib.js)
    function addBand() {
        if (!client() || typeof PEQ_BAND_DEFAULTS === 'undefined') { return; }
        var list = editBands(), d = PEQ_BAND_DEFAULTS.peak;
        list.push({ FilterType: 'peak', Frequency: d.Frequency, Gain: d.Gain, Slope: d.Slope, SlopeType: d.SlopeType });
        BAND = list.length - 1;
        renderControls();
        graphToTop();
    }
    // THE GRAPH TO THE TOP AFTER ADD (Simon 2026-12-10: "when user press add should focus to the PEQ so graph is at top of
    // screen"), as far as the page scrolls; the frame's own page only (scrollIntoView would move Material's too). The
    // classic page: sqdsp_peq_ctl.js AddPEQBand.
    // (in the next frame, after drawGraphSoon's: the graph is shown and sized there)
    function graphToTop() {
        (window.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(function () {
            var g = UI.graphBox;
            if (!g || !g.offsetHeight) { return; }
            window.scrollTo({ top: Math.max(0, window.pageYOffset + g.getBoundingClientRect().top - 8), behavior: 'smooth' });
        });
    }
    function removeBand(i) {
        var list = editBands();
        if (i < 0 || i >= list.length) { return; }
        list.splice(i, 1);
        BAND = null;
        renderControls();
    }
    // a band's type: between peak and shelf its Q and Slope convert exactly at its gain (the classic page's
    // handleFilterTypeChange, as fixed in 0.1.72.57); a shelf holding a Q keeps it
    function bandType(i, t) {
        var list = editBands(), f = list[i];
        if (!f) { return; }
        var wasShelf = /shelf/.test(String(f.FilterType).toLowerCase()), isShelf = /shelf/.test(t);
        var took = typeof peqTakeDefaults === 'function' && peqTakeDefaults(f, t);   // still at Add's values: the new type's
        f.FilterType = t;
        if (!took && wasShelf !== isShelf && typeof peqShelfQToSlope === 'function') {
            if (isShelf && f.SlopeType === 'Q') { f.SlopeType = 'slope'; f.Slope = peqShelfQToSlope(f.Slope, f.Gain); }
            else if (!isShelf && f.SlopeType === 'slope') { f.SlopeType = 'Q'; f.Slope = peqShelfSlopeToQ(f.Slope, f.Gain); }
        }
        BAND = i;
        renderControls();
    }
    // the frequency slider's position, log scaled from 20 Hz to 20 kHz, and back (the classic page's log2LinearMapper,
    // and logScaleMapper with its rounding)
    function freqToPos(f) {
        var lo = Math.log10(20), hi = Math.log10(20000);
        return Math.max(0, Math.min(100, (Math.log10(Math.max(1, Number(f) || 1000)) - lo) / (hi - lo) * 100));
    }
    function posToFreq(p) {
        var lo = Math.log10(20), hi = Math.log10(20000);
        var f = Math.round(Math.pow(10, lo + (hi - lo) * Number(p) / 100));
        var r = f > 12000 ? 1000 : f >= 5000 ? 100 : f >= 1000 ? 10 : f > 30 ? 5 : 1;
        return Math.round(f / r) * r;
    }

    // The bands, rebuilt only when they change from outside their own rows (a settings read, Add, a type, a file);
    // a band's own slider or number changes only its values, so a thumb in use is never replaced
    function renderPEQ() {
        if (!UI || !UI.bands) { return; }
        var list = bandsOf(view() || {});
        var sig = JSON.stringify(list);
        var busy = UI.bands.contains(document.activeElement) && document.activeElement.tagName === 'INPUT';
        if (sig !== UI.bandSig && !busy) {
            UI.bandSig = sig;
            UI.bands.textContent = '';
            list.forEach(function (f, i) { UI.bands.appendChild(bandCard(f, i)); });
            fitRowsNow();   // (a new band's type row fitted at once)
        }
        var waiting = has(PENDING, 'Filters');
        Array.prototype.forEach.call(UI.bands.querySelectorAll('.val'), function (v) { v.classList.toggle('pending', waiting); });
        Array.prototype.forEach.call(UI.bands.querySelectorAll('input, select'), function (e) { e.disabled = !DATA; });
        drawGraphSoon();
    }

    function bandCard(f, i) {
        var card = make('div', 'band');
        card.dataset.i = i;
        var head = card.appendChild(make('div', 'band-h'));
        head.appendChild(make('span', 'band-n', fmt(L.band || 'Band %s', i + 1)));
        var type = String(f.FilterType || 'peak').toLowerCase();
        if (PEQ_TYPES.indexOf(type) < 0) { type = 'peak'; }
        var seg = segment(head, PEQ_TYPES.map(function (t) { return [t, typeName(t)]; }), function (v) { bandType(i, v); }, true);
        PEQ_TYPES.forEach(function (t) { tip(seg[t], typeHelp(t)); });
        setSegment(seg, type);
        // a phone: the type as a dropdown, the buttons hidden (Simon 2026-12-10: "on both views on mobie lets have a dropdown
        // selector for the PEQ type"; sqdsp_live.css), the types' help on PEQ Bands
        var sel = head.appendChild(make('select', 'peqtype'));
        sel.setAttribute('aria-label', fmt(L.band || 'Band %s', i + 1));
        PEQ_TYPES.forEach(function (t) { var o = sel.appendChild(make('option', null, typeName(t))); o.value = t; });
        sel.value = type;
        sel.addEventListener('change', function () { bandType(i, sel.value); });
        // (a Small button with its word, as the classic page's: one of the two button sizes, Simon 2026-12-10)
        var x = head.appendChild(make('button', 'btn x', L.remove || 'Remove'));
        x.type = 'button';
        x.setAttribute('aria-label', fmt(L.band || 'Band %s', i + 1) + ': ' + (L.remove || 'Remove'));
        x.addEventListener('click', function () { removeBand(i); });
        var pass = type === 'lowpass' || type === 'highpass', slope = f.SlopeType === 'slope';
        bandRow(card, f, i, 'Frequency', L.freq || 'Frequency', null, 20, 20000, 1, true);
        if (!pass) { bandRow(card, f, i, 'Gain', L.gain || 'Gain', null, -25, 15, 0.1, false); }
        bandRow(card, f, i, 'Slope', slope ? 'Slope' : 'Q', slope ? L.slopeHelp : L.qHelp, slope ? 0.05 : 0.1, slope ? 1.2 : 20, 0.01, false);
        card.addEventListener('pointerdown', function () { if (BAND !== i) { BAND = i; drawGraphSoon(); } });
        card.addEventListener('focusin', function () { if (BAND !== i) { BAND = i; drawGraphSoon(); } });
        return card;
    }

    // one of a band's values: a slider (log scaled for the frequency) and its number box, both waiting for Apply; a
    // double click puts the gain back to 0 (the classic page's)
    function bandRow(card, f, i, prop, label, help, min, max, step, log) {
        var ctl = control(card, 'band' + i + prop, label, help, true);
        var range = make('input', 'range');
        range.type = 'range';
        if (log) { range.min = 0; range.max = 100; range.step = '0.01'; } else { range.min = min; range.max = max; range.step = String(step); }
        range.setAttribute('aria-label', fmt(L.band || 'Band %s', i + 1) + ' ' + label);
        var val = make('span', 'val');
        var box = val.appendChild(make('input', 'num'));
        box.type = 'number'; box.min = min; box.max = max; box.step = String(step);
        box.setAttribute('aria-label', fmt(L.band || 'Band %s', i + 1) + ' ' + label);
        ctl.c.appendChild(range);
        ctl.c.appendChild(val);
        var lim = { min: min, max: max, step: step, dflt: num(f[prop], min) };
        function show(v) {
            if (document.activeElement !== range) { range.value = log ? freqToPos(v) : v; }
            if (document.activeElement !== box) { box.value = Number(v).toFixed(decimals(step)); }
        }
        show(clampStep(f[prop], lim));
        function set(v) {
            var list = editBands();
            if (!list[i]) { return; }
            v = clampStep(v, lim);
            list[i][prop] = v;
            UI.bandSig = JSON.stringify(list);    // its rows already show it: no rebuild
            BAND = i;
            show(v);
            renderSliders();                      // PEQ's Save shows
            renderPEQ();
        }
        range.addEventListener('input', function () { set(log ? posToFreq(range.value) : range.value); });
        // a typed value, once committed, shown as kept (held to the range and step) though the box still has the focus
        box.addEventListener('change', function () {
            if (box.value !== '') { set(box.value); }
            var b = bandsOf(view() || {})[i];
            if (b) { box.value = clampStep(b[prop], lim).toFixed(decimals(step)); }
        });
        if (prop === 'Gain') { range.addEventListener('dblclick', function () { set(0); }); }
    }

    // The graph, as the classic page draws it (its updatePEQGraph, with Fox's FrequencyResponsePlotter): loudness, all
    // the bands, the band in use, and everything together; shown while loudness is on or a band is there; drawn at
    // the card's width (Fox's plotter is 300 px at least: the drawing is scaled to fit, CSS); at most once a frame
    var GRAPH_RAF = null;
    function drawGraphSoon() {
        if (GRAPH_RAF !== null) { return; }
        GRAPH_RAF = (window.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(function () { GRAPH_RAF = null; drawGraph(); });
    }
    function drawGraph() {
        if (!UI || !UI.graph) { return; }
        var c = view() || {}, list = bandsOf(c), loud = c.Loudness || {}, loudOn = truthy(loud.enabled);
        UI.graphBox.classList.toggle('hide', !(loudOn || list.length));
        if (!(loudOn || list.length) || TAB !== 'peq') { return; }
        if (typeof FrequencyResponsePlotter !== 'function' || typeof SqueezeDSPHelper !== 'function') { return; }
        var w = UI.graphBox.clientWidth;
        if (!w) { return; }
        try {
            // (wider than a phone the window's 24%, 200 to 300px (the plotter's least is 200), as the classic page's: the graph and a band fit on a desktop's
            // screen, Simon 2026-12-10: "we need to be able to fit at least 1 band of peq on the screen like the orginal does")
            // the landscape / desktop layout (sqdsp_live.css): the graph 33% of the window, 200-460px
            var gh = window.matchMedia('(orientation: landscape) and (min-width: 900px) and (min-height: 500px)').matches
                ? Math.round(Math.max(200, Math.min(460, window.innerHeight * 0.33)))
                : window.innerWidth > 600 ? Math.round(Math.max(200, Math.min(300, window.innerHeight * 0.24))) : Math.round(Math.max(200, Math.min(320, w * 0.45)));
            var plotter = new FrequencyResponsePlotter(w, gh);
            var responses = [], labels = [], data = { Client: { Filters: list } }, lr = null, pr = null;
            if (loudOn && typeof generateLoudnessCoefficients === 'function') {
                lr = generateLoudnessCoefficients(num(loud.listening_level, 85));
                if (lr && lr.coefficients.length) {
                    responses.push(plotter.calculateCombinedResponse(lr.coefficients.map(function (x) { return x.coefficients; }), 48000));
                    labels.push('Loudness');
                }
            }
            if (list.length) {
                pr = SqueezeDSPHelper.generateFromAllFilters(data, 48000);
                if (pr.coefficients.length) {
                    responses.push(plotter.calculateCombinedResponse(pr.coefficients.map(function (x) { return x.coefficients; }), 48000));
                    labels.push('All Bands');
                    if (BAND !== null && BAND >= 0 && BAND < list.length) {
                        try {
                            var one = SqueezeDSPHelper.generateFromFilterIndex(data, BAND, 48000);
                            responses.push(plotter.calculateFrequencyResponse(one.coefficients, 48000));
                            labels.push('Band ' + (BAND + 1));
                        } catch (e) { /* a band the maths refuses: drawn with the rest only */ }
                    }
                    if (lr && lr.coefficients.length) {
                        var all = lr.coefficients.map(function (x) { return x.coefficients; }).concat(pr.coefficients.map(function (x) { return x.coefficients; }));
                        responses.push(plotter.calculateCombinedResponse(all, 48000));
                        labels.push('Everything');
                    }
                }
            }
            UI.graph.innerHTML = responses.length ? plotter.generateSVGPlot(responses, labels, '') : '';
        } catch (e) {
            UI.graph.textContent = '';
        }
    }

    // ---------------------------------------------------------------- filter files and AutoEQ
    function fileNote(text) { if (UI && UI.fileNote) { UI.fileNote.textContent = text || ''; } }

    // A dropped or chosen file (the classic page's handleFileSelection): a .txt is REW's / AutoEQ's filter text, its
    // bands (Preamp to 0) then waiting for Apply; a .wav goes to the server's impulse folder (the FIR list)
    function importFile(file) {
        if (!file || !PID) { return; }
        var ext = String(file.name).split('.').pop().toLowerCase();
        var rd = new FileReader();
        if (ext === 'txt') {
            rd.onload = function () { loadEQText(String(rd.result || ''), file.name); };
            rd.readAsText(file);
        } else if (ext === 'wav') {
            ask((L.wavAsk || 'Import the filter impulse response file:') + '\n' + file.name,
                [['load', L.load || 'Load'], ['cancel', L.cancel || 'Cancel']]).then(function (v) {
                if (v !== 'load') { return; }
                rd.onload = function () { uploadWav(file.name, String(rd.result || '').split(',')[1] || '', false); };
                rd.readAsDataURL(file);
            });
        } else {
            fileNote(L.fileType || 'Only a .txt (REW) or .wav (FIR) file');
        }
    }

    // a filter file's text (parseEQText, sqdsp_peq_lib.js): asked first with the text shown, as the classic page asks;
    // its bands replace the player's and Preamp goes to 0, waiting for Apply; nothing else changes (Simon
    // 2026-11-20: the classic page's import reset every other DSP setting)
    function loadEQText(text, name) {
        if (typeof parseEQText !== 'function' || !client()) { return; }
        var parsed = parseEQText(text);
        if (!parsed.filters.length) { fileNote(fmt(L.fileNoFilters || '%s holds no filters', name)); return; }
        var pid = PID;
        ask((L.rewAsk || 'Load the settings:') + '\n' + text, [['load', L.load || 'Load'], ['cancel', L.cancel || 'Cancel']]).then(function (v) {
            if (v === 'load' && pid === PID && client()) { useEQText(parsed, name); }
        });
    }
    // The file's Preamp line is not used: Preamp goes to 0 (Simon 2026-12-17). The engine already lowers the level by
    // the bands' largest boost, so a negative preamp cut twice (an AutoEQ file 6 dB down), and it holds a positive one at 0
    function useEQText(parsed, name) {
        PENDING.Filters = parsed.filters;
        PENDING.Preamp = 0;
        BAND = null;
        fileNote(fmt(L.fileLoaded || '%s loaded', name));
        renderControls();
    }

    // a WAV to the impulse folder (squeezedsp.importwav, the server's sanitised name); the FIR list then read again,
    // and with pick, that file selected for this player once the list holds it (AutoEQ's)
    function uploadWav(name, b64, pick) {
        var pid = PID;
        var file = String(name).replace(/.*[\\\/]/, '').replace(/[^\w.\-]/g, '').replace(/\.wav$/i, '') + '.wav';
        if (file === '.wav') { file = 'audio_import.wav'; }
        return rpc(pid, ['squeezedsp.importwav', '_p0:' + name, '_p1:' + b64], 60000).then(function (r) {
            if (!r || num(r._success, 0) !== 1) { throw new Error('not imported'); }
            fileNote(fmt(L.fileImported || '%s imported', file));
            if (pick) { FIR_PICK = { pid: pid, file: file }; }
            NEED.presets = true;
            schedule(0);
        }).catch(function () {
            fileNote(fmt(L.fileFailed || '%s not imported', name));
        });
    }

    // AutoEQ's headphone list (AutoEQIndex, sqdsp_autoeq.js), read from GitHub when the search box is first used
    var AEQ = { timer: null, state: 'none' };
    function aeqIndex(then) {
        if (typeof AutoEQIndex === 'undefined') { return; }
        if (AEQ.state === 'ready') { if (then) { then(); } return; }
        AEQ.state = 'loading';
        AutoEQIndex.loadIndex(function (entries) {
            AEQ.state = entries ? 'ready' : 'none';
            if (!entries && UI && UI.aeq) { UI.aeq.note.textContent = L.aeqIndexFailed || 'The AutoEQ list could not be read'; }
            if (entries && then) { then(); }
        });
    }
    function aeqSearchSoon() {
        clearTimeout(AEQ.timer);
        var q = UI.aeqInput.value.trim();
        if (q.length < 2) { aeqShow([]); return; }
        AEQ.timer = setTimeout(function () {
            aeqIndex(function () { aeqShow(AutoEQIndex.search(UI.aeqInput.value.trim())); });
        }, 250);
    }
    function aeqShow(list) {
        UI.aeqList.textContent = '';
        UI.aeqList.classList.toggle('hide', !list.length);
        list.forEach(function (e) {
            var b = UI.aeqList.appendChild(make('button', 'aeq-o'));
            b.type = 'button';
            b.appendChild(make('span', 'aeq-n', e.name));
            b.appendChild(make('span', 'aeq-s', e.source));
            b.addEventListener('click', function () { UI.aeqInput.value = ''; aeqShow([]); aeqPick(e); });
        });
    }
    // a headphone picked: its FIR WAV first (48k, then 44.1k), loaded for this player in place of the FIR there (Simon
    // 2026-11-20: "Loading the fir file for AUtoEQ and replacing the current one is to be expected"), and kept in the
    // FIR folder to swap back; its ParametricEQ.txt only when it has no WAV
    function aeqPick(e) {
        if (typeof AutoEQIndex === 'undefined' || !AutoEQIndex.fetchBest) { return; }
        var note = UI.aeq.note;
        note.textContent = fmt(L.aeqFetch || 'Downloading %s', e.name);
        AutoEQIndex.fetchBest(e).then(function (best) {
            if (!best) { note.textContent = fmt(L.aeqNone || 'No filter found for %s', e.name); return; }
            note.textContent = '';
            var name = AutoEQIndex.fileName(e, best.type === 'wav' ? 'wav' : 'txt');
            if (best.type === 'wav') {
                ask((L.wavAsk || 'Import the filter impulse response file:') + '\n' + name,
                    [['load', L.load || 'Load'], ['cancel', L.cancel || 'Cancel']]).then(function (v) {
                    if (v !== 'load') { return; }
                    var rd = new FileReader();
                    rd.onload = function () { uploadWav(name, String(rd.result || '').split(',')[1] || '', true); };
                    rd.readAsDataURL(best.blob);
                });
            } else {
                best.blob.text().then(function (t) { loadEQText(t, name); });
            }
        }, function () {
            note.textContent = fmt(L.aeqFailed || '%s: download failed', e.name);
        });
    }

    // The options are rebuilt only when the list changed: this runs after every settings read,
    // and rebuilding a select's options closes it if the user has it open.
    function renderPresets() {
        if (!UI) { return; }
        var none = PRESETS.length === 0;
        showCurrentPreset();
        if (UI.presetList && UI.presetList.refresh) { UI.presetList.refresh(); }   // the box's list (greyed while it was empty)
        UI.presetNote.textContent = none ? (L.noPresets || '') : '';
    }

    // the Signal tab (Simon 2026-12-10: "Signal just has all the signal path to show DSP being applied"): the shared
    // copy's words (js/sqdsp_path.js)
    function renderStatus() {
        if (!UI) { return; }
        var v = SqdspPath.view(STATUS, L, dspParts);
        UI.npState.textContent = v.state;
        UI.npTitle.textContent = v.title;
        UI.npArtist.textContent = v.artist;
        renderClip();
        tipRefresh();   // the clipping dots are new elements now
        UI.speed.textContent = v.speed;
        UI.speed.className = v.speedNone ? 'speed-v none' : 'speed-v';
        Object.keys(v.rows).forEach(function (name) {
            UI.rows[name].v.textContent = v.rows[name];
            UI.rows[name].row.classList.toggle('hide', !v.rows[name]);
        });
        // nothing to say (nothing playing): no empty block, no line under the speed
        UI.pathRows.classList.toggle('hide', !SqdspPath.rowNames(L).some(function (r) { return v.rows[r[0]]; }));
    }

    // The Signal tab's DSP stage (Simon's plan 2026-12-12: "names the parts that are on, in process order"): read from the
    // player's settings as stored (a switch saves at once; a slider or band waiting for Save is not in the stream yet, so
    // not here), with the page's own checks, in the engine's order; a gain with its value, none at 0 dB ("Ensure gains
    // show their value ... can be ignored on 0db"); Headroom is the Preamp ("call it headroom not preamp in the path");
    // Replay Gain's value the playing track's: the gain on its song (squeezedsp.status now.replay_gain, Status _now). Balance, Width and Crossfeed not on a mono track (dsp.channels
    // 1, the stream's --channels): the engine skips them there (review 2026-12-16)
    function dspParts(track, dsp) {
        var c = client() || {}, out = [], stereo = num((dsp || {}).channels, 2) !== 1;
        function name(s, d) { return String(s || d).replace(/\s*\(.*\)\s*$/, ''); }   // 'Delay (ms)' -> 'Delay'
        function gain(n, v) { var g = SqdspPath.gainText(v); if (g) { out.push(n + ' ' + g); } }
        if (num(getPath(c, 'Delay.delay'), 0)) { out.push(name(L.delay, 'Delay')); }
        var fir = String(c.FIRWavFile == null ? '' : c.FIRWavFile);
        if (fir && fir !== '-' && num(c.FIRStrength, 100) > 0) { out.push(L.tabConv || 'Convolution'); }
        if (truthy((c.Loudness || {}).enabled)) { out.push(name(L.loudness, 'Loudness')); }
        if (bandsOf(c).some(peqActs)) { out.push(L.tabPeq || 'PEQ'); }
        gain(L.headroom || 'Headroom', num(c.Preamp, 0));
        // Replay Gain as LMS writes one: two decimals, no plus sign (Slim/Menu/TrackInfo.pm "%2.2f dB"; Simon 2026-12-14: "needs
        // to show it as LMS does"); none at 0 dB
        var rgv = truthy((c.ReplayGain || {}).enabled) ? num((track || {}).replay_gain, 0) : 0;
        if (Math.abs(rgv) >= 0.005) { out.push(name(L.replayGain, 'Replay Gain') + ' ' + rgv.toFixed(2) + ' dB'); }
        var bal = num(c.Balance, 0), bg = SqdspPath.gainText(-Math.abs(bal));
        if (bg && stereo) { out.push(fmt(bal > 0 ? (L.balanceLeft || 'Balance: left %s') : (L.balanceRight || 'Balance: right %s'), bg)); }
        if (num(c.Width, 0) && stereo) { out.push(name(L.width, 'Width')); }
        var xv = String(c.Crossfeed == null ? '' : c.Crossfeed).toLowerCase();
        if (XFEEDS.indexOf(xv) > 0 && stereo) { out.push(L.tabXfeed || 'Crossfeed'); }
        return out;
    }

    // The clipping row (Simon 2026-11-03: "also want the clipping indicator in signal path"): the last finished track's
    // output peak, and a dot for each of the last tracks (oldest first), coloured as the classic page colours its peak
    // bars (the classic page's LocalDisplayLogSummary): with ReplayGain on, under -12 too low, under -8 a bit low, under -3
    // fine, up to 0 high; with it off, under -5 too low, under -1 fine, up to 0 high
    // Over 0 is clipped, always: the engine holds those samples at full scale (Simon 2026-12-16; the classic page let +0.1 pass
    // with ReplayGain off, and called 0 itself clipped with it on: 0 just fits)
    function peakClass(v, rg) {
        if (v > 0) { return 'clip'; }
        if (rg) { return v < -12 ? 'low' : v < -8 ? 'bitlow' : v < -3 ? 'ok' : 'high'; }
        return v < -5 ? 'low' : v < -1 ? 'ok' : 'high';
    }
    // a track's colour: PCM's is peakClass's; a DSD track over its 0 dB is high, not clipped (the engine takes a PCM
    // source 2 dB past it), and clipped only where the engine held samples at its limit (0.1.72.46, Simon 2026-11-06)
    function trackClass(p, rg) {
        var cls = peakClass(p.v, rg);
        if (!p.dsd) { return cls; }
        return p.held > 0 ? 'clip' : cls === 'clip' ? 'high' : cls;
    }
    // a level to d decimals, one that rounds to nothing with no minus sign ('0.00', never '-0.00')
    function fixed(n, d) { var t = n.toFixed(d); return Number(t) ? t : t.replace('-', ''); }
    function renderClip() {
        var r = UI.rows.clip;
        r.v.textContent = '';
        var none = !!PEAKS && !PEAKS.length;
        r.row.classList.toggle('hide', none);
        // the card sizes to what it holds (Simon 2026-12-14: "if the card doesnt resize it needs to"): nothing logged, no card
        UI.clipCard.classList.toggle('hide', none);
        if (none) { return; }
        if (!PEAKS) {   // not read yet: a dash where the verdict goes, its dot's place kept, so the card is as tall as with one
            var w = r.v.appendChild(make('span', 'clipwait'));
            w.appendChild(make('span', 'pk'));
            w.appendChild(make('span', null, '-'));
            return;
        }
        var c = client() || {};
        var rg = /^(1|on|true)$/i.test(String((c.ReplayGain || {}).enabled));
        var last = PEAKS[PEAKS.length - 1], cls = trackClass(last, rg);
        var box = r.v.appendChild(make('span', 'clip'));
        box.appendChild(make('span', 'pk ' + cls));
        var db = (last.v > 0 ? '+' : '') + fixed(last.v, 1) + ' dBFS';
        box.appendChild(make('span', null, fmt(cls === 'clip' ? (L.clipYes || 'Clipped: peak %s')
                                                              : (L.clipNone || 'None: peak %s'), db)));
        var hist = box.appendChild(make('span', 'pkhist'));
        tip(hist, L.clipHistory);
        PEAKS.forEach(function (p) {
            var d = hist.appendChild(make('span', 'pk ' + trackClass(p, rg)));
            tip(d, peakTip(p));
        });
    }

    // a peak dot's help: the track's gains and levels, as the classic page's hover had them (Simon 2026-12-14: "Hovering over
    // the peak would read out a breakdown of the gains"; its player and start date/time left out: "we dont need these");
    // the peak level as the dot reads it (a DSF track's against DSD's 0 dB); a value the log has not, its line not shown
    function peakTip(p) {
        function db(x, unit) { var n = num(x, NaN); return isFinite(n) ? (n > 0 ? '+' : '') + fixed(n, 1) + ' ' + unit : ''; }
        var hz = num(String(p.rate == null ? '' : p.rate).split('/').pop(), NaN);
        // the internal gain to two decimals, as LMS writes a Replay Gain (so -8.46 and -8.52 do not both read -8.5)
        var ig = num(p.gain, NaN);
        return [[L.peakPreamp || 'Preamp gain', db(p.pre, 'dB')], [L.peakInternal || 'Internal gain', isFinite(ig) ? fixed(ig, 2) + ' dB' : ''],
                [L.peakRate || 'Sample rate', hz > 0 ? rate(hz) : ''],
                // a DSF track (Simon 2026-12-14: "that isnt showing its DSD"): the rate above is the PCM going into DSD, the peak
                // below against DSD's 0 dB
                [L.peakOutput || 'Output', p.dsd ? 'DSD' : ''], [L.peakLevel || 'Peak level', db(p.v, 'dBFS')],
                [L.peakInput || 'Input peak', db(p.inp, 'dBFS')]]
            .filter(function (x) { return x[1]; }).map(function (x) { return x[0] + ': ' + x[1]; }).join('\n');
    }

    // ---------------------------------------------------------------- presets
    // the preset named in the box (one menu for Load, Delete and Save), or null for a name that is no preset
    function selectedPreset() {
        var v = UI && UI.presetName ? UI.presetName.value.trim() : '';
        for (var i = 0; i < PRESETS.length; i++) { if (PRESETS[i].name === v) { return PRESETS[i]; } }
        return null;
    }

    function loadPreset() {
        var p = selectedPreset(), pid = PID;
        if (!p || !pid) { return; }
        rpc(pid, ['squeezedsp.readpresetSettings', 'presetFileName:' + p.path], 15000).then(function (r) {
            if (pid !== PID) { return; }
            var loaded = {};
            try { loaded = JSON.parse(r.json || '{}'); } catch (e) { loaded = {}; }
            DATA = settingsFrom(loaded);
            DATA.ClientName = r.clientName || DATA.ClientName;
            DATA.Revision = r.revision || DATA.Revision || 1;
            PENDING = {};
            // as the classic page does: remember it, and save, which re-opens the stream through it
            change('Last_preset', p.path);
            if (UI && UI.presetName) { UI.presetName.value = p.name; delete UI.presetName.dataset.typed; presetButtons(); }
        }).catch(function (e) {
            var el = $('err');
            if (el) { el.textContent = e.message; }
        });
    }

    // THE PLAYER'S CURRENT PRESET by name (its Last_preset: a path after a Load, a name after a Save; else its Preset), in
    // the name box unless a name is being typed there (Simon 2026-12-10: "It should also default to show current saved
    // preset for that player when on that section"); never "<name>.preset.json"
    function presetNameOf(v) { return String(v || '').split(/[\\/]/).pop().replace(/\.preset\.json$/i, ''); }
    function currentPreset() {
        var c = client() || {}, v = String(c.Last_preset || c.Preset || '');
        return /^(none|-)?$/i.test(v) ? '' : presetNameOf(v);
    }
    function showCurrentPreset() {
        if (!UI || !UI.presetName) { return; }
        var box = UI.presetName;
        if (!box.dataset.typed && document.activeElement !== box) { box.value = currentPreset(); }
        presetButtons();
    }
    // Load and Delete for a preset that is there, Save for any name
    function presetButtons() {
        if (!UI || !UI.presetName) { return; }
        var name = UI.presetName.value.trim();
        UI.presetLoad.disabled = UI.presetDel.disabled = !selectedPreset();
        UI.presetSave.disabled = !name;
    }

    // SAVE, A NEW PRESET OR ONE THAT IS THERE: over one that is there asked first ("Ask first"), Update / Cancel
    function savePreset() {
        var name = UI ? UI.presetName.value.trim() : '';
        if (!name || /[\\/]/.test(name) || !PID || !DATA) { if (UI) { UI.presetName.focus(); } return; }
        // (a name in other capitals is that preset: on a Mac or Windows server the two are one file; 2026-12-11)
        var low = name.toLowerCase(), there = null;
        PRESETS.forEach(function (p) { if (p.name === name || (!there && p.name.toLowerCase() === low)) { there = p.name; } });
        if (!there) { savePresetNow(name); return; }
        ask(fmt(L.updateAsk || 'Update the preset %s?', there), [['update', L.update || 'Update'], ['cancel', L.cancel || 'Cancel']]).then(function (v) {
            if (v === 'update') { savePresetNow(there); }
        });
    }
    function savePresetNow(name) {
        var pid = PID;
        if (!pid || !DATA) { return; }
        DATA.Client.Last_preset = name;
        GEN++;
        save().then(function (ok) {
            if (!ok || pid !== PID) { return; }
            return rpc(pid, ['squeezedsp.saveas', 'preset:' + name]).then(function () {
                delete UI.presetName.dataset.typed;
                UI.presetName.value = name;
                NEED.presets = true;
                NEED.settings = true;
                schedule(0);
            });
        }).catch(function (e) {
            var el = $('err');
            if (el) { el.textContent = e.message; }
        });
    }

    function deletePreset() {
        var p = selectedPreset(), pid = PID;
        if (!p || !pid) { return; }
        ask(fmt(L.delAsk || 'Delete the preset %s?', p.name), [['del', L.del || 'Delete', 'danger'], ['cancel', L.cancel || 'Cancel']]).then(function (v) {
            if (v === 'del' && pid === PID) { removePreset(p, pid); }
        });
    }
    function removePreset(p, pid) {
        rpc(pid, ['squeezedsp.deletepreset', 'preset:' + p.path]).then(function () {
            // the current preset deleted: the server forgets it, and so does the name box
            if (UI && UI.presetName && UI.presetName.value.trim() === p.name) { UI.presetName.value = ''; delete UI.presetName.dataset.typed; }
            NEED.presets = true;
            NEED.settings = true;
            schedule(0);
        }).catch(function (e) {
            var el = $('err');
            if (el) { el.textContent = e.message; }
        });
    }

    // ---------------------------------------------------------------- help on hover
    // Simon 2026-11-16: "Tool tips dont seem to be working in the new interface". The help was the browser's own title
    // tooltip, which never showed for him (in Material's frame). The page's own box instead, on elements with data-tip
    // (tip()): js/sqdsp_tip.js, shared with the classic page.

    // ---------------------------------------------------------------- start
    // Back to Material: only when standalone. Framed, Material's own dialog has its close, and
    // the only way out of a frame (window.top.location) would throw the whole app away.
    var back = $('back');
    var framed = inFrame();
    if (back) {
        if (framed) {
            back.parentNode.removeChild(back);
        } else {
            back.textContent = L.back || 'Back';
            // settings not saved: asked first (leaveGuard)
            back.addEventListener('click', function () {
                leaveGuard(function () {
                    window.close();
                    setTimeout(function () { window.location.href = '/material/'; }, 80);
                });
            });
        }
    }

    // the wiki: Material's info icon at the top bar's right (Simon 2026-12-10: "We have the material info icon to show the
    // wiki this replaces the ?"), as on the classic page
    var wiki = $('wiki');
    if (wiki) {
        tip(wiki, L.wiki || 'Help');
        wiki.setAttribute('aria-label', L.wiki || 'Help');
        wiki.addEventListener('click', function () { window.open('https://github.com/SimonArnold002/SqueezeDSP/wiki', '_blank'); });
    }
    // any other way out with settings not saved (Material's back arrow, a reload, the window closed): the browser's own
    // question, as the classic page asks (its handleUnsavedChanges). Material's close and Home remove the frame unasked.
    window.addEventListener('beforeunload', function (e) {
        if (!dirty() || LEAVING) { return; }
        e.preventDefault();
        e.returnValue = '';
    });
    window.addEventListener('resize', function () { drawGraphSoon(); fitRows(); });
    // a page the browser kept and shows again (Safari's back-forward cache) comes back as it was left, a button greyed by a
    // request it never heard from included: loaded afresh instead
    window.addEventListener('pageshow', function (e) { if (e.persisted) { window.location.reload(); } });

    window.SqdspTip.start();
    trackForMaterial();
    // the open tab's card down to the support links (js/sqdsp_width.js SqdspFill)
    if (window.SqdspFill) { window.SqdspFill.start(function () { return document.querySelector('.tabpane.on'); }, 'minHeight'); }
    build();
    poll();

    // for the test harness only: what the page holds
    window.__sqdsp = function () {
        return { pid: PID, players: PLAYERS, can: CAN, data: DATA, status: STATUS, presets: PRESETS, pending: PENDING, gen: GEN,
                 firs: FIRS, band: BAND };
    };
}());
