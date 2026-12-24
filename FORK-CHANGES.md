# What this fork changes in SqueezeDSP

A guide for Jonathan Fox to the changes this fork makes to his code: the plugin, forked at v0.1.72, and the engine,
taken from his `foxLyrionDSP` and `foxAudioLib` at the commits in [`engine/UPSTREAM`](engine/UPSTREAM). Each entry says
what changed and why. The code itself:

    git diff 1487b51 -- SqueezeDSP           # the plugin, against v0.1.72
    sh engine/merge-upstream.sh diff         # the engine, against your commits; in your repo: git apply -p2

Parts that are wholly ours are named `gipsy…` (engine packages) or sit in files of their own (plugin modules), so
anything named `fox…` is yours, changed where listed below.

Take any of it, all of it or none: that is entirely your choice. This fork is maintained in its own right either way.

## Why the fork

- The plugin wrote its transcoding rules for every player and removed LMS's own native rules server-wide, so every
  player went through them, DSP on or off, and anything that needs LMS's pass-through rule (the HQPlayer Bridge, for
  example) stopped working. Rules are now written per player, only for players with the DSP on; LMS's rules are never
  touched.
- Qobuz streams had static once 0.1.71 moved FLAC encoding into the engine (the suspected cause, never proven). The
  rules go back to the engine writing WAV and LMS's own `flac` encoding it, the route that ran without static.

## ReplayGain without asking LMS (0.1.72.82)

**What changed.** The engine no longer asks LMS for a track's ReplayGain over HTTP. The plugin puts the gains on the
engine's command line as the stream starts:

    --replaygain=TRACK:TRACKPEAK:ALBUM:ALBUMPEAK:MATCH     (dB and peaks, empty for none; MATCH 1 in album order)
    --replaygain=spotify

The engine still picks the gain from the player's settings (track, album or smart, the cap by the peak, the fixed gain,
the Spotify gain), and picks the same one as before. It is the same on every platform.

**Why.** On Windows the request could not be answered. For a rule that reads the file itself (an "F" rule), LMS on
Windows opens a plain blocking pipe and waits in it for the engine's first bytes. The engine was waiting for LMS to
answer. Neither moved until the engine's 1 s limit ran out, so the track took the fixed gain and all of LMS stood still
for that second. A Windows user's logs show it: 8 of 8 FLAC starts timed out, with LMS stalled about 1 s at each of the
5 starts measured, while MP3, fed through LMS's `socketwrapper`, was answered in under 10 ms. An earlier fix (asking
`127.0.0.1`, not `localhost`) removed a 2 s IPv6 delay but not this.

**Confirmed.** The same user's rerun with the gains on the command line: 7 of 7 FLAC starts took their album's gain, six of
them ready in 6-7 ms (38 ms where the filter was rebuilt), with no stall at a start.

By its rules, 0.1.72 should meet the same wait on Windows wherever it uses an F rule: seeks in a FLAC, and ALAC, APE,
MP4, WMA, WavPack and DSD from the start. We have not run it there to confirm.

**What else it fixes, on every platform.**
- ReplayGain works with LMS's password protection on. LMS refused the engine's request (401), so the fixed gain applied.
- A busy LMS can no longer miss the 1 s limit and cost a track its gain.
- Now playing shows the gain the engine was really given.

**What to know.**
- The engine refuses an option it doesn't know, so this plugin needs this engine: take both or neither.
- Smart's album-order test is made as the stream opens, when LMS makes its own, a few milliseconds earlier than before.
  With shuffle on, LMS reshuffles just after it opens a track you choose, so that one track can go the other way
  between album and track gain.

**Where.** Plugin: `Utils.pm` (`withGain`, `_trackGains`, `_gainArg`), called from `Upsample.pm`. Engine:
`LyrionDSPSettings/gipsyGains.go`, `ResolveReplayGain`. Removed: the `squeezedsp.trackgain` query, the `LyrionClient`
package, `StartGainRetrieval`, and the `lmsHost` and `lmsPort` settings, which only the request used.

## The plugin (Perl)

**`Plugin.pm`**
- Rules per player (`Configuration.pm`); LMS's native rules are left alone.
- New commands: `squeezedsp.status` (the page's live signal path) and `squeezedsp.debuglog`. `squeezedsp.trackgain` is
  gone: the engine is given the gains instead (above).
- Material: one entry in each player's menu, opening the page inside Material.
- The page at `/squeezedsp` and `plugins/SqueezeDSP/index.html`, the filter guide, the engine's log at
  `/squeezedsp/log` and its loop timings at `/squeezedsp/bench`.
- `shutdownPlugin` (the name LMS calls; `shutdown` was never called).
- Follows a player's Bitrate Limiting and reconnects.

**`Configuration.pm`**
- Writes each player's rules in its own section, with a marker recording the state they were written for, and rewrites
  only when that state changes. A player with the DSP off gets no rules.
- Updates LMS's live transcode table directly (a reload never removes a rule).
- Sets each DSP-on player's format list, so every format reaches our rules ahead of LMS's native ones; DSP off puts the
  player's own list back.
- The options behind the new routes: WAV out for players that read a WAV header, MP3/Opus/Ogg when a player asks for a
  smaller stream, upsampling, DSD out, the converter to DSD.

**`TemplateConfig.pm`**
- Rules generated from one table of decoders, for each output.
- Raw PCM into the engine where a decoder's length isn't known (a WAV header on a pipe had the engine print a warning
  into its audio). AAC is the exception: faad writes its own header, because its rate can be twice what LMS reports.
- A local file is read directly (an "F" rule) rather than fed on stdin, which LMS paces slowly: tracks with cover art
  took seconds to start.
- Seeking: each rule that can start part way in says so, so a seek stays on our rule.
- DSD: a DSF decoded by the engine, a DFF by ffmpeg, DSDPlayer's `dsdplay` or LMS's sox; native DSD out; the converter
  to DSD.
- Raw FLAC for streams (a resumed remote FLAC has no STREAMINFO).

**`UI_Functions.pm`**
- `saveall` re-opens the playing track through the new rules so a change is heard at once (a track that can't seek
  restarts from the beginning); a player with the DSP off isn't restarted.
- `readclientSettings` also returns what the page needs to offer: WAV, upsampling, DSD out, "Prefer native format".
- `logsummary` adds a DSF track's held samples; date, time, player and input rate are no longer sent (only the
  removed classic page read them).
- A preset load leaves "Exact track length" (a per-player setting) alone.

**`Utils.pm`**
- ReplayGain in now playing: LMS shows none when the player's own ReplayGain is off, so the gain the engine applies is
  shown instead.
- `withGain` puts the track's gains on the engine's command line (above). A gain is always sent as a number; anything
  that isn't one counts as none.
- A repeating failure (a missing settings file) is logged once.
- Unused helpers removed.

**`Binary.pm`**
- The engine's path is kept for the page's bench.
- The debug log switch writes the engine's config.
- `lmsHost` and `lmsPort` are no longer written: nothing reads them now.

**`strings.txt`, `install.xml`**: the new page's strings; LMS 8.1 or later.

**Removed**: the classic page (`index.html`, `css/sqdsp_all.css`, `js/sqdsp_core/data/file/init/peq_ctl/utils.js`,
`restart.html`), `Settings.pm` (a player settings page pointing at a template, `settings/basic.html`, that the plugin
doesn't ship) and unused images. The page that replaces it is ours (`Page.pm`, `live/`).

**New, ours**: `Status.pm` (the live signal path), `Gapless.pm` (tells the engine when a track continues the last),
`Upsample.pm` (picks each track's target rate at stream start, and calls the modules that add to its command), `WavLength.pm` (the WAV header's length),
`NowPlaying.pm` (what the stream really sends, for LMS 9.2's now playing), `Page.pm` and `live/` (the page).

## The plugin (JavaScript)

- **`sqdsp_peq_lib.js`**: your filter maths kept. Added: reading a REW / AutoEQ / Equalizer APO file by its words, not
  fixed positions; a shelf's Q kept as Q; exact Q↔Slope conversion; the values Add gives each type.
- **`sqdsp_graph.js`**: your plotter kept; the classic page's controls that called it removed.
- **`sqdsp_autoeq.js`**: a headphone's files fetched from raw.githubusercontent.com by name (no GitHub API rate
  limit), source names shown decoded; the classic page's AutoEQ panel removed.

## The engine

**Options added**: `--upsample`, `--upfilter` (resampling in the engine); `--dsdrate`, `--dsdmax`, `--dsdmod`,
`--dsdoutgain`, `--dsdsource` (DSD out); `--dsdcutoff`, `--dsdgain` (DSD decode); `--samplerate=native`; `--wavlength`,
`--insamples`, `--flacseek`, `--tail` (a stream's true length); `--replaygain` (the track's gains, above); `--until` (where a decode ends); `--bench` (loop
timings). Values: `--formatin=DSD`, `--formatout=DSF`.

**`LyrionDSPProcessAudio`**
- Gapless: each stage carries its state into the next track (`gapless.go`). A rate change at a join plays the last
  track's end out first; a gain change scales what's carried across (`joingain.go`).
- A stream's true length in its header (`length.go`, `flacseek.go`, `tail.go`).
- The upsampler stage, DSD decode and encode, and native DSD.
- ReplayGain capped by its peak, as LMS does.
- ReplayGain read from the command line, not asked of LMS (above).
- A FIR impulse scaled by its own rate over the stream's.
- The engine's own speed: every stage times its work, and the engine writes a report every second (`gipsySpeed`).

**`LyrionDSPSettings`**: the options above. **`foxLyrionDSP.go`** (main): `--bench`, `--tail`, unused code removed.

**`foxAudioLib`**
- **`foxWavReader`**: a file is read to its end (up to 3 s were dropped); a header of unknown length reads to the
  input's end, and its note goes to stderr (it went into the audio).
- **`foxAudioDecoder`**: `--skip` applied (it was parsed, never used); DSD files decoded through `gipsyDSDReader`.
- **`foxAudioEncoder`**: DSF out through `gipsyDSDEncoder`; meters for the speed; `debug` takes its string directly
  (`go vet`).
- **`foxAdapterEncoder`**: a missing `}` (the one compile error in the committed source).
- **`foxConvolverPartition`**: the gain over the audio band; the headroom from the whole filter's peak, not one
  partition's (it moved with the partition size); larger partitions for long filters at high rates; an exact gapless
  join; AVX2 loops on x86; bounds checks out of the hot loop (the same bits).
- **`foxFFT`**: plans, twiddles and buffers above 8192 points (the convolver needs them at 176.4k and up).
- **`foxFilters`**: Balance only with two or more channels (a mono track with Balance left of centre crashed).
- **`foxPEQ`**: filters designed at a DSD rate (native DSD dropped them).
- **`foxResampler`**: reads an impulse file's own rate.
- **`foxUtils`**: a buffer size for DSD rates.
- **Tests**: `foxAudioEncoder_test.go` encodes in order (it raced); `foxWavEncoder_test.go` expects the right bytes.
  Tests of removed code went with it.

**Removed** (nothing in the engine's build reached them): `Arc3Converter`, `foxAdapterDecoder`, `foxConvolver`,
`foxConvolverAdapt`, `foxDSP`, `foxFFTHeartofRust`, `foxNormalizer`, `foxSignalGen`, `wavTest`, `foxAudioLib.go`,
`LyrionDSPFilters`, `LyrionTools`, `dsp_tester.go`, and since 0.1.72.82 `LyrionClient`; unreachable functions in the packages kept. `go mod tidy` then
dropped the modules only they used.

**New, ours**: `gipsyUpsampler` (PCM resampling: two stages, the filter at the lower Nyquist), `gipsyDSDReader` (DSD
decode), `gipsyDSDEncoder` (sigma-delta modulator, written from the published papers), `gipsySpeed` (the speed).

[`engine/README.md`](engine/README.md) gives each engine change in full, with its tests.
