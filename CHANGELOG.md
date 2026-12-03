# Changelog

## 0.1.72.70 — 2026-12-03

The first release of the fork: everything below is new since Jonathan Fox's SqueezeDSP 0.1.72.

### Improvements

- **DSP per player, defeatable:** a player with DSP off plays exactly as if the plugin were not installed; LMS's own transcoding rules are never deleted, so other plugins that need them keep working. Every input type goes through the DSP.
- **Our own engine on all six platforms** (Linux x86-64, ARM, ARM64, macOS Apple Silicon and Intel, Windows x64), with AVX2 loops on x86-64.
- **Sample Rate Converter:** every track to the player's best rate, as PCM (per family or the player's maximum, with a max-rate cap) or as DSD (DSD64 to DSD512), by SqueezeDSP's own 64-bit upsampler. 41 filters by shape, length and phase (Kaiser, Gaussian, Half-band, Slow roll-off, Non-ringing; linear, intermediate 80% and 70%, intermediate, minimum), one for CD-rate and one for hi-res sources. Default: Kaiser short intermediate 80% for CD rates, Kaiser short linear for hi-res.
- **DSD:** our own DSD decoder (low-pass 24/30/50 kHz or none, +6 dB gain) and modulator (Standard, CLANS, Adaptive). DSD to DSD for players that play DSD natively; DSD sources per player (Upsample, Source rate or Untouched); the DSP at DXD, 176.4 kHz, or Native at the file's own DSD rate.
- **Output:** 24-bit FLAC, 24-bit WAV for players that read a WAV header (up to 768 kHz), or DSD.
- **Gapless:** joins are one continuous stream through every stage, each track keeping its own ReplayGain; at a change of source rate the last track plays out in full, then the next starts.
- **ReplayGain** in the engine at 64-bit precision, capped by the track's or album's peak.
- **Exact track length**, per player, for UPnP or bridged players that stick at a track's end.
- **A new SqueezeDSP page**, in Material's look: the signal path as it plays (source, every stage, processing speed, clipping), all settings in tabs, a red Save beside what it saves; the classic interface is a standard Material version. One switch picks either.
- **The Filter guide:** each SRC filter, DSD filter and modulator with its tested figures.
- **Now playing on LMS 9.2** shows the rate SqueezeDSP sends the player.
- **REW and AutoEQ imports** keep each shelf's Q; AutoEQ's FIR is saved and selected.
- A red bar while LMS's "Prefer native format" is on, with a button that turns it off.
- The engine's log over HTTP (`/squeezedsp/log`) and a Debug log switch per player.

### Fixes

- A FIR filter keeps its level at every rate (played at another rate it was up to 12 dB too loud).
- Local tracks and streams start at once; pause and seek work on FLAC streams; seeking keeps the DSP on MP3, AAC, Ogg, Opus, WAV and AIFF files.
- DSD, BBC Sounds, internet radio, Ogg, Opus, WMA and HLS play through the DSP.
- A streamed FLAC whose rate LMS does not know yet plays instead of the engine stopping.
- The FIR's headroom is the whole filter's peak gain, not one partition's.

### Requirements

- Lyrion Music Server 8.1 or later (was 7.8): the rules need the track details LMS fills in from 8.1.
