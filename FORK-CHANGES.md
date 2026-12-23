# What this fork changes in SqueezeDSP

A guide for Jonathan Fox to the changes this fork makes to his code: the plugin, forked at v0.1.72, and the engine,
taken from his `foxLyrionDSP` and `foxAudioLib` at the commits in [`engine/UPSTREAM`](engine/UPSTREAM). Each entry says
what changed and why. The code itself:

    git diff 1487b51 -- SqueezeDSP           # the plugin, against v0.1.72
    sh engine/merge-upstream.sh diff         # the engine, against your commits; in your repo: git apply -p2

Parts that are wholly ours are named `gipsy…` (engine packages) or sit in files of their own (plugin modules), so
anything named `fox…` is yours, changed where listed below.

## Why the fork

- The plugin wrote its transcoding rules for every player and removed LMS's own native rules server-wide, so every
  player went through them, DSP on or off, and anything that needs LMS's pass-through rule (the HQPlayer Bridge, for
  example) stopped working. Rules are now written per player, only for players with the DSP on; LMS's rules are never
  touched.
- Qobuz streams had static once 0.1.71 moved FLAC encoding into the engine (the suspected cause, never proven). The
  rules go back to the engine writing WAV and LMS's own `flac` encoding it, the route that ran without static.

## The plugin (Perl)

**`Plugin.pm`**
- Rules per player (`Configuration.pm`); LMS's native rules are left alone.
- New commands: `squeezedsp.status` (the page's live signal path), `squeezedsp.debuglog`, `squeezedsp.trackgain`
  (the engine asks it for ReplayGain).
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
  shown instead. The `squeezedsp.trackgain` answer always sends gains as numbers.
- A repeating failure (a missing settings file) is logged once.
- Unused helpers removed.

**`Binary.pm`**
- The engine's path is kept for the page's bench.
- The debug log switch writes the engine's config.

**`strings.txt`, `install.xml`**: the new page's strings; LMS 8.1 or later.

**Removed**: the classic page (`index.html`, `css/sqdsp_all.css`, `js/sqdsp_core/data/file/init/peq_ctl/utils.js`,
`restart.html`), `Settings.pm` (a player settings page pointing at a template, `settings/basic.html`, that the plugin
doesn't ship) and unused images. The page that replaces it is ours (`Page.pm`, `live/`).

**New, ours**: `Status.pm` (the live signal path), `Gapless.pm` (tells the engine when a track continues the last),
`Upsample.pm` (picks each track's target rate at stream start), `WavLength.pm` (the WAV header's length),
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
`--insamples`, `--flacseek`, `--tail` (a stream's true length); `--until` (where a decode ends); `--bench` (loop
timings). Values: `--formatin=DSD`, `--formatout=DSF`.

**`LyrionDSPProcessAudio`**
- Gapless: each stage carries its state into the next track (`gapless.go`). A rate change at a join plays the last
  track's end out first; a gain change scales what's carried across (`joingain.go`).
- A stream's true length in its header (`length.go`, `flacseek.go`, `tail.go`).
- The upsampler stage, DSD decode and encode, and native DSD.
- ReplayGain capped by its peak, as LMS does.
- LMS asked for ReplayGain at `127.0.0.1`, not `localhost`: Windows tries `localhost` as IPv6 first and took about 2 s,
  past the 1 s wait, so every track there took the fixed gain.
- A FIR impulse scaled by its own rate over the stream's.
- The engine's own speed: every stage times its work, and the engine writes a report every second (`gipsySpeed`).

**`LyrionDSPSettings`**: the options above. **`LyrionClient`**: the trackgain request with a deadline; unused fields
removed. **`foxLyrionDSP.go`** (main): `--bench`, `--tail`, unused code removed.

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
`LyrionDSPFilters`, `LyrionTools`, `dsp_tester.go`; unreachable functions in the packages kept. `go mod tidy` then
dropped the modules only they used.

**New, ours**: `gipsyUpsampler` (PCM resampling: two stages, the filter at the lower Nyquist), `gipsyDSDReader` (DSD
decode), `gipsyDSDEncoder` (sigma-delta modulator, written from the published papers), `gipsySpeed` (the speed).

[`engine/README.md`](engine/README.md) gives each engine change in full, with its tests.
