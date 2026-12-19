/*---------------------------------------------------
THE SIGNAL PATH (0.1.72.77; Simon 2026-12-10: "add a new menu item on the DSP row for Signal ...
The classic view can get this ... We should do the same on Web, Signal just has all the signal path to show DSP being
applied"): what the player's stream goes through, as squeezedsp.status reports it, in words, drawn by the SqueezeDSP
page (live/sqdsp_live.js renderStatus; the classic page that drew it too was removed 2026-12-12). L: the page's strings
(Page.pm %LABELS), an English default for each one missing.
Since 2026-12-13 (Simon's plan: "each stage has its own row ... a row that is not used is hidden", "Ensure gains show
their value ... can be ignored on 0db"): only what is active; the DSP stage the parts that are on (the page's own reading
of the player's settings, as its controls show them); Stages on the Debug tab.
-----------------------------------------------------*/
var SqdspPath = (function () {
    'use strict';

    function fmt(s, v) { return String(s == null ? '' : s).replace('%s', v); }
    function num(v, d) { var n = Number(v); return (v === '' || v === null || v === undefined || !isFinite(n)) ? d : n; }
    function rate(hz) {
        hz = num(hz, 0);
        if (!hz) { return ''; }
        if (hz >= 1000000) { return (Math.round(hz / 10000) / 100) + ' MHz'; }
        return (Math.round(hz / 100) / 10) + ' kHz';
    }
    function speedText(n) { n = num(n, 0); return n >= 100 ? String(Math.round(n)) : n.toFixed(1); }
    // a gain in words, none at 0 dB (Simon 2026-12-12: "-6db if set ... can be ignored on 0db"): '-6.0 dB', '+1.5 dB', ''
    function gainText(v) { v = num(v, 0); return Math.abs(v) < 0.05 ? '' : (v > 0 ? '+' : '') + v.toFixed(1) + ' dB'; }
    // a stream in words, Source and Output alike (Simon 2026-12-16: "we need continuity"): the format, its rate (DSD's by its
    // name), then its depth, bitrate or quality: 'FLAC · 96 kHz · 24-bit', 'DSF · DSD64 · 1-bit', 'Opus · 48 kHz · 256 kbps'
    function streamText(format, hz, depth) {
        return [format, hz ? DSD_RATE_NAMES[hz] || rate(hz) : '', depth].filter(Boolean).join(' · ');
    }

    var DSD_RATE_NAMES = { 2822400: 'DSD64', 5644800: 'DSD128', 11289600: 'DSD256', 22579200: 'DSD512' };
    // the engine's filters (Upsample.pm @FILTERS, the engine's --upfilter), one for a source at 48 kHz and under and one
    // for hi-res; the converter to DSD's own (0.1.72.33) and PCM's own (0.1.72.37; Simon 2026-11-04: "Separate for PCM"),
    // with the defaults Simon asked for ("defaults set to what we consider best": ledger STAGE 1 STUDY). Since 0.1.72.44
    // the filter family, one dropdown each (Simon 2026-11-06: "choose the filters from a drop down ... the name, lenght and
    // phase"), in the engine's order: [value, family, length, phase]; Kaiser's values as before. Each length's phases
    // linear to minimum, the linear-leaning intermediates (80% and 70% linear, 2026-11-15) between
    var FILTERS = (function () {
        var out = [];
        [['', 'kaiser', ['short', 'long', 'xlong']], ['gauss-', 'gauss', ['short', 'medium', 'long']],
         ['halfband-', 'halfband', ['']], ['slow-', 'slow', ['']]].forEach(function (f) {
            f[2].forEach(function (l) {
                ['lin', 'int80', 'int70', 'int', 'min'].forEach(function (p) { out.push([f[0] + (l ? l + '-' : '') + p, f[1], l, p]); });
            });
        });
        out.push(['nonring', 'nonring', '', '']);
        return out;
    })();
    var FILTER_PHASE_NAMES = { lin: 'Linear', int80: 'Intermediate 80%', int70: 'Intermediate 70%', int: 'Intermediate', min: 'Minimum' };
    var PHASE_NAMES = { linear: 'Linear', intermediate: 'Intermediate', minimum: 'Minimum' };
    var ROLE_NAMES = { 'flac-dec': 'FLAC decode', 'flac-enc': 'FLAC encode', soxr: 'soxr', soxrate: 'SoX rate',
                       level: 'level', dsp: 'DSP', sox: 'SoX', ffmpeg: 'ffmpeg', wavlength: 'WAV length', dsd: 'DSD decode',
                       'mp3-enc': 'MP3 encode', 'opus-enc': 'Opus encode', 'ogg-enc': 'Vorbis encode' };
    var CODECS = { flc: 'FLAC', alc: 'ALAC', aif: 'AIFF', wav: 'WAV', mp3: 'MP3', aac: 'AAC', mp4: 'AAC', ogg: 'Ogg Vorbis',
                   ops: 'Opus', dsf: 'DSF', dff: 'DFF', wvp: 'WavPack', ape: 'APE', wma: 'WMA', mpc: 'Musepack' };

    function familyName(f, L) {
        return { kaiser: L.filterKaiser || 'Kaiser', gauss: L.filterGauss || 'Gaussian', halfband: L.filterHalfBand || 'Half-band',
                 slow: L.filterSlow || 'Slow roll-off', nonring: L.filterNonRinging || 'Non-ringing' }[f] || f;
    }
    // a filter as the pages name it: "Kaiser · Short · Linear", "Non-ringing"
    function filterName(v, L) {
        for (var i = 0; i < FILTERS.length; i++) {
            var f = FILTERS[i];
            if (f[0] !== v) { continue; }
            var len = { short: L.filterShort || 'Short', medium: L.filterMedium || 'Medium', long: L.filterLong || 'Long',
                        xlong: L.filterXLong || 'Extra-long' }[f[2]];
            return [familyName(f[1], L), len, FILTER_PHASE_NAMES[f[3]]].filter(Boolean).join(' · ');
        }
        return v;
    }
    function integratorName(i, L) {
        return { lin: L.dsdIntLin || 'Linear', int: L.dsdIntInt || 'Intermediate', min: L.dsdIntMin || 'Minimum',
                 nonring: L.filterNonRinging || 'Non-ringing' }[i] || i;
    }

    // the signal path's rows, in order: [key, the page's label] (Stages, view's 'stages', is the Debug tab's row)
    function rowNames(L) {
        return [['source', L.source || 'Source'], ['up', L.tabSrc || 'SRC'], ['dsp', L.dsp || 'DSP'],
                ['out', L.output || 'Output']];
    }

    // squeezedsp.status's answer (null: none yet) in words: { state, title, artist, speed, speedNone,
    // rows: { source, up, dsp, out, stages } }, a row '' where it has nothing to say (the page hides it). parts(track, dsp):
    // the DSP stage's lines, the parts that are on, in the engine's order (the page reads them from the saved settings)
    function view(STATUS, L, parts) {
        L = L || {};
        var st = STATUS || {}, now = st.now || {}, p = st.pipeline || {};
        var mode = now.mode || 'stop';
        var out = { state: mode === 'play' ? '' : (mode === 'pause' ? (L.paused || 'Paused') : (L.stopped || 'Not playing')),
                    title: now.title || '', artist: now.artist || '', speed: '-', speedNone: true, rows: {} };
        function row(name, text) { out.rows[name] = text || ''; }
        // A pipeline runs while LMS streams its track: near a track's end it has finished (the whole
        // track is with the player) and the server keeps its last figures (finished). The rows are the
        // playing track's until the track changes, the next one streamed ahead or not (Simon 2026-12-18).

        // the playing track's SRC, DSP and Output rows, from its command on every OS (Status _commandRows; Simon 2026-12-14),
        // whether its pipeline still runs or not (Simon 2026-12-18), none for a track not streamed through us; the Stages and
        // the speed only from a running or finished pipeline, the Stages /proc's (Linux)
        var live = !!(STATUS && (p.running || p.finished));
        var figures = !!(STATUS && p.output);
        // the engine's own speed (Status _engineSpeed), the one figure on every platform: how many times faster than real
        // time it runs flat out, measured in the engine while it plays (0.1.72.46, its runs) or at its stream's start (its
        // fill). Never a process's audio per CPU-second, which is no speed (ledger THE SPEED SHOWN IS ONE START'S FILL).
        // The figure alone (Simon 2026-11-05: "remove all the text thats after the speed its not needed at all")
        // (without its stages: a server with no /proc, the engine's report alone, Status _reportOnly)
        var real = !!(STATUS && (p.running || p.finished)) && p.realtime !== undefined && p.realtime !== null;
        if (real) {
            out.speed = fmt(L.realtime || '%sx realtime', speedText(p.realtime));
            out.speedNone = false;
        } else if (STATUS && p.running) {
            out.speed = L.measuring || 'Measuring...';
        }

        var track = now;
        row('source', (mode !== 'stop' || p.running) ? streamText(track.type ? CODECS[track.type] || String(track.type).toUpperCase() : '',
                                                                  track.rate, track.bits ? track.bits + '-bit' : '') : '');

        if (figures) {
            var r = p.resampler;
            if (r && r.tool === 'engine') {
                // the converter to DSD (0.1.72.33): the engine took the track up itself, by the filter for its rate
                row('up', filterName(r.filter, L) + ' → ' + rate(r.target));
            } else if (r && r.tool === 'decoder') {
                // our engine's own DSD decode (0.3.13): its low-pass and gain, as the engine takes them (Status _dsdSettings)
                var dd = [L.dsdDecoder || 'Our decoder'];
                if (r.cutoff) { dd.push(fmt(L.dsdLowpass || '%s low-pass', rate(r.cutoff))); }
                var dg = gainText(r.gain);       // written as every gain on the tab (review 2026-12-13), none at 0 dB
                if (dg) { dd.push(dg); }
                // native (the native round): its integrator, and the DSD rate it stays at
                if (r.native) { dd.splice(1, 0, L.dsdNative || 'Native', integratorName(r.integrator, L)); }
                row('up', fmt(L.dsdUp || 'DSD: %s', dd.join(' · ') + ' → ' + (r.native && DSD_RATE_NAMES[r.target] || rate(r.target))));
            } else if (r) {
                var u = [PHASE_NAMES[r.phase] || r.phase];
                if (r.precision) { u.push(r.precision + '-bit'); }
                if (r.passband) { u.push((Math.round(r.passband * 1000) / 10) + '%'); }
                if (r.steep) { u.push(L.steep || 'steep'); }
                var upText = u.join(' · ') + ' → ' + rate(r.target) + ' (' + (r.tool === 'sox' ? 'SoX' : 'soxr') + ')';
                // DSD's own rule takes it to the target through soxr, Upsample on or off: said so, not read as Upsample
                row('up', r.dsd ? fmt(L.dsdUp || 'DSD: %s', upText) : upText);
            } else {
                // SRC off, or the track already at its target (the stream start skipped the resampler): no SRC stage
                row('up', '');
            }
            // the parts that are on, one a line going down (none: no DSP stage)
            row('dsp', (typeof parts === 'function' ? parts(track, p.dsp || {}) : []).join('\n'));
            var o = p.output || {};
            if (o.format === 'DSF') {
                // native DSD out: the engine writes the DSF, at the DSD rate and with the modulator it took (Status _dsdOut)
                var mods = { standard: L.dsdOutStandard || 'Standard', clans: 'CLANS', adaptive: L.dsdOutAdaptive || 'Adaptive' };
                // no level: the PCM's -6 dB going in is DSD's 0 dB, so it never added up to the reader (Simon 2026-12-14: "Not sure we
                // need the modulator gain its confusing as they dont add up")
                row('out', [streamText('DSF', o.dsd, '1-bit'), o.mod ? fmt(L.dsdOutModulator || '%s modulator', mods[o.mod] || o.mod) : '']
                            .filter(Boolean).join(' · '));
            } else {
                // a reduced stream's encoder states a bitrate or a quality, not a depth
                var oq = o.kbps ? o.kbps + ' kbps' : (o.quality !== undefined && o.quality !== null ? 'q' + o.quality : (o.bits || 24) + '-bit');
                row('out', o.format ? streamText(o.format, o.rate, oq) : '');
            }
        } else {
            ['up', 'dsp', 'out'].forEach(function (n) { row(n, ''); });
        }
        if (live && p.stages) {
            // each stage's cost: its share of the server's whole CPU, every core, at real time (Simon 2026-11-05: "it needs
            // to be overall cpu performance"); none without the audio or a count of the cores (no /proc: macOS, Windows).
            // Never an 'x' per CPU-second, which would read as a second, slower speed
            var cores = num(p.cores, 0), share = num(p.audio, 0) > 0 && cores > 0;
            var stages = share ? (p.stages || []).map(function (s) {
                return (ROLE_NAMES[s.role] || s.role) + ' ' + (100 * num(s.cpu, 0) / num(p.audio, 1) / cores).toFixed(1) + '%';
            }).join(' · ') : '';
            row('stages', stages ? stages + ' ' + (L.totalCpu || 'of total CPU at real time') : '');
        } else {
            row('stages', '');
        }
        return out;
    }

    return { fmt: fmt, num: num, rate: rate, speedText: speedText, gainText: gainText, DSD_RATE_NAMES: DSD_RATE_NAMES, FILTERS: FILTERS,
             FILTER_PHASE_NAMES: FILTER_PHASE_NAMES, PHASE_NAMES: PHASE_NAMES, ROLE_NAMES: ROLE_NAMES, CODECS: CODECS,
             familyName: familyName, filterName: filterName, integratorName: integratorName, rowNames: rowNames, view: view };
})();
