# Changelog

## 0.1.72.83 — 2026-12-28

Loading a preset in Firefox.

### Fixes

- In Firefox a preset picked from the list went back to the old name, so Load did nothing or loaded the preset already in use. The picked preset now stays, and Load loads it.

## 0.1.72.82 — 2026-12-24

ReplayGain on Windows servers, fixed at its cause.

### Improvements

- SqueezeDSP no longer asks the server for a track's ReplayGain: the plugin gives it to the engine as the track starts, on every platform. Password protection on the server, or a busy server, can no longer cost a track its gain.

### Fixes

- On Windows, FLAC and other files SqueezeDSP reads directly still played at the fixed ReplayGain, and the server stood still for about a second at each start: the server was waiting for SqueezeDSP while SqueezeDSP waited for the server's answer. Each track now takes its own gain and starts at once.

## 0.1.72.80 — 2026-12-23

ReplayGain on Windows servers.

### Fixes

- On Windows every track played at the fixed ReplayGain instead of its own: SqueezeDSP asked the server for the gain through `localhost`, which Windows took about two seconds to answer, longer than SqueezeDSP waits. It now asks `127.0.0.1`, which answers at once.

## 0.1.72.79 — 2026-12-21

The real processing speed on streams, a Signal tab that follows the playing track, and AAC at its true rate.

### Improvements

- **Processing speed** counts only SqueezeDSP's own work, so a stream that arrives slowly no longer pulls it down: Qobuz reads hundreds of times real time where it read 2-4x. It shows while playing; otherwise the track line says *Buffering*, *Paused* or *Not playing*.
- **Signal tab:** Source, SRC, DSP and Output are read from each stream on every server (macOS and Windows too), the source as SqueezeDSP takes it in. The rows stay on the playing track until it changes; DSP lists the parts that are on, with their gains; Replay Gain shows as LMS shows it; Stages moved to the Debug tab.
- **Saving a change** re-opens every source at once through the new settings. A track that cannot seek starts again from the beginning.
- **Clipping:** hovering a track's dot shows its gains and levels: preamp, internal gain, input peak and output peak.
- **Filter files:** an imported REW or AutoEQ file leaves the Preamp at 0; SqueezeDSP already lowers the level by the largest boost.
- **For developers:** `FORK-CHANGES.md` lists what this fork changes in Jonathan Fox's plugin and engine.

### Fixes

- AAC stored at 24 kHz or under (some TIDAL and radio streams) played at half speed, an octave low.
- Balance on a mono track stopped the engine; a mono track now lists no Balance, Width or Crossfeed.
- The Signal tab kept SqueezeDSP's rows for a DSD track switched to Untouched while it played.
- A missing settings or log file was logged on every poll; it is now logged once.
- SqueezeDSP's cleanup now runs when LMS shuts down.

## 0.1.72.78 — 2026-12-12

A refreshed page for desktops and landscape screens, its own layout for portrait views, and one interface: the classic one is removed.

### Improvements

- **Desktop and landscape:** the sections down the left in a grey card with the DSP Engine switch at its top, the chosen section beside it in a grey card of the same length; along the top the info icon, Clipping with its lamps (now on tablets too) and Clear at the end of its card, and Reset at the right.
- **Portrait (phones and upright tablets):** Clipping first, the DSP Engine switch in its own grey card under it, the info icon at the left and Reset at the right; on a phone Clear sits on Clipping's line.
- **One interface:** the classic page is removed; every way in opens the SqueezeDSP page, inside Material or on its own.
- **A Debug tab** for the debug log and Exact length.
- **Clipping** reads "None: peak -4.0 dBFS" or "Clipped: peak …".
- **Crossfeed:** "Crossfeed Levels" laid out as every other row, its five buttons in line with the other tabs'.
- Every card has rounded corners and a gap under it; two-choice buttons keep their full size on small phones.
- The page loads faster: its first requests go out together.

### Fixes

- Rows of buttons (DAC max rate, Crossfeed, a PEQ band's type) could run past their card at in-between widths, such as inside LMS's Default skin: each now shows its dropdown where its buttons do not fit.
- The status dot disappeared when the server failed to answer, instead of turning red.

## 0.1.72.77 — 2026-12-11

The two interfaces made to look and work the same, with a new Signal tab, one row for presets and plainer help.

### Improvements

- **Both pages alike:** the classic and the new page now share one width, one layout from top to bottom, two button sizes and one dropdown size, on a phone, a tablet and a computer.
- **Signal tab first:** what is playing, the processing speed and the signal path, under a DSP Engine heading; Clipping sits above the tabs with the last track's verdict.
- **One row for presets:** a name box with the presets' list, then Load, Delete and Save. Save asks before writing over a preset that is there.
- **The top bar:** the view switch and the info icon (the wiki) at the left, Reset at the right; DSP, Exact length and Debug on one row on every device.
- **Players:** a Player dropdown that switches in place; inside Material its own player switch is used, and one press of Material's back closes the page.
- **On a phone:** dropdowns in place of long rows of buttons (PEQ band type, Crossfeed, DSD low-pass and integrator, DSD rate, max rate); the tabs in one row with arrows at the ends.
- **Help:** rewritten in plain words, shown in one box on hover (none on touch screens), with help added for the settings that had none.
- **DSP off:** each DSP tab shows only "DSP is off for this player."
- **Questions:** asked in Material's own dialog, never the browser's; closing Material's dialog offers to save changes that are waiting.
- **PEQ:** Add makes a peak and each band picks its own type; the graph and a band fit on a laptop screen.
- No white flash when opening the page from a player's menu in Material; the short name "SqueezeDSP" in Material's menus.
- The support links stay pinned at the foot of the page.

### Fixes

- Classic page: changing player and pressing a control before its settings loaded could save the previous player's settings to it.
- Classic page on a phone: the Crossfeed, low-pass, integrator, DSD rate and max rate dropdowns did nothing.
- Classic page on an upright tablet: the value boxes ran off the screen and the last clipping lamps sat under Clear.
- Pressing Enter in the preset name box wrote over an existing preset without waiting for an answer; a name in other capitals now counts as that preset.
- A deleted preset no longer comes back as the current one; Load on the classic page remembers the preset.
- The view switch no longer stays greyed on an iPhone after the app was in the background.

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
