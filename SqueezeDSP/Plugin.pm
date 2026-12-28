package Plugins::SqueezeDSP::Plugin;
=pod version history
	# ----------------------------------------------------------------------------
	# SqueezeDSP\Plugin.pm - a SlimServer plugin.
	# Makes a remote-control user interface, and writes settings files, which
	# provide parameters for operation of a convolution and filter engine.
	
	# ----------------------------------------------------------------------------
	#
	#
	#
	# Revision history:
	#
	#
	#
	0.1.72.83	Fork: a preset picked from the list in Firefox stays picked, so Load loads it.
	0.1.72.82	Fork: the release of 0.1.72.81; only the version changes.
	0.1.72.81	Fork: the plugin gives the engine each track's ReplayGain on its command line, and the engine no longer
			asks LMS for it. On Windows LMS waited for the engine while the engine waited for LMS, so a FLAC took the
			fixed gain and LMS stood still for a second at each start. ReplayGain now also works with LMS's password
			protection on.
	0.1.72.80	Fork: ReplayGain on Windows: the engine asks LMS at 127.0.0.1, not localhost (Windows tried IPv6 first
			and took about 2 s, so every track fell back to the fixed gain).
	0.1.72.79	Fork: the Signal tab shows the path as the player's stream runs it (Source, SRC, DSP, Output, from the
			stream's command on every OS, the source as SqueezeDSP takes it in), the playing track's until LMS moves to
			the next; a saved change re-opens every source at once (a track that cannot seek restarts from 0:00); an
			imported filter file leaves the Preamp at 0; a mono track lists no Balance, Width or Crossfeed, and Balance on
			a mono track no longer stops the engine; a missing settings or log file is logged once. The processing
			speed is the engine's own time worked (a stream's waits no longer count), shown only while playing, with
			Buffering, Paused and Not playing; AAC stored at 24 kHz or under (TIDAL) no longer plays at half speed.
	0.1.72.78	Fork: UI refresh for desktop and landscape (the sections down the left, the chosen one beside them, grey
			cards), portrait views laid out on their own (Clipping first, DSP Engine in its own card), a Debug tab;
			the classic interface removed: the SqueezeDSP page is the only one.
	0.1.72.77	Fork: both pages laid out alike (one width, two button sizes, one dropdown size), a Signal tab first, one
			preset row (Load, Delete, Save), help in plain words in one box, Material's own questions and player
			switch, no white flash; fixes: the classic page's phone dropdowns, a player change saving the last
			player's settings to it, an upright tablet's layout, Enter in the preset box saving unasked.
	0.1.72.76	Fork: all six engines rebuilt from this source (macOS, Windows and ARM had 0.1.72.70's): the same ReplayGain on
			every platform.
	0.1.72.75	Fork: now playing reads the engine's answer back as the numbers it sent, so it always shows the gain the
			engine applies.
	0.1.72.74	Fork: ReplayGain keeps nothing between streams (the engine's "same track again" file gone, old ones removed at
			start-up); gains sent to the engine as numbers; now playing shows only a gain the engine took; every number box
			on the classic page held to its range and step.
	0.1.72.73	Fork: ReplayGain picks as LMS's: Smart the album gain in album order, else the track gain; Album only the
			album gain whatever the neighbours; the fixed gain only with no gain; no next-track lookup.
	0.1.72.72	Fork: now playing shows the ReplayGain SqueezeDSP applies when LMS's own is off (Utils::_showGain).
	0.1.72.70	Fork: first release. The TIDAL DASH route removed (TIDAL 1.11.0 uses LMS's own DASH); dead code removed,
			Fox's included; default CD-rate filter Kaiser short intermediate 80%; LMS 8.1 or later.
	0.1.72.69	Fork: route TIDAL Hi-Res DASH through the DSP when the TIDAL plugin is enabled.
	0.1.72.68	Fork: as 0.1.72.67, only a comment corrected (0.1.72.67 was built, never installed).
	0.1.72.67	Fork: a track above the player's max rate with the Sample Rate Converter off keeps the player's PCM
				filters when one is an Intermediate 80% or 70% (both had gone back to the defaults).
	0.1.72.66	Fork: the Material entry is in the player menus only (locked): no longer in the menu of every
				streaming or app album, artist and track.
	0.1.72.65	Fork: the classic page fits a phone (it slid sideways): a clipping lamp's details open under the
				Clipping row, across it; on a wider window under the lamp (above it, their top line was cut off).
	0.1.72.64	Fork: the classic page's Ko-fi and Buy Me a Coffee links sit under everything, as on the SqueezeDSP
				page (they floated over the controls, on a phone over Save).
	0.1.72.63	Fork: Save beside what it saves, both pages: a red Save, with "Not saved", at the foot of the DSP tab,
				under the PEQ bands and at the foot of Convolution; every other change saved at once (the classic
				page's Apply is gone); Reset saves at once. The Filter guide opens in Material's frame; leaving the
				SqueezeDSP page with settings not saved asks first; each DSD sources choice has its own help; the
				players by name.
	0.1.72.62	Fork: with the Sample Rate Converter on DSD, DSD sources per player: Upsample (to the DSD rate, as before),
				Source rate (its own DSD rate, through the DSP) or Untouched (played as it is, no DSP). DSF files
				supported; DFF and WavPack DSD files untested.
	0.1.72.61	Fork: the Filter guide opens (on 0.1.72.60 LMS answered its links with 404 Not Found).
	0.1.72.60	Fork: the Filter guide: what each SRC filter, DSD filter and modulator does, with its tested
				figures, linked beside the filters and the modulator on both pages; the DSD routes (Native stays
				at the DSD rate), and Native's need for a fast computer. 0.1.72.59 was built, never installed.
	0.1.72.58	Fork: SqueezeDSP is in each player's menu in Material again with the classic interface chosen; it
				opens whichever interface is chosen.
	0.1.72.57	Fork: the new page has every control the classic page has, with its help; one interface at a
				time (classic by default; a button on each page switches). The classic page shows the processing
				speed. REW and AutoEQ imports keep each shelf's Q and replace only the bands and the preamp;
				AutoEQ saves its FIR in the FIR folder and selects it. A Debug log switch on both pages. Exact
				track length is on unless a player switched it off. Buy Me a Coffee beside Fox's Ko-fi.
	0.1.72.56	Fork: gapless tracks at different source rates play right: the last track plays out in full, then
				the next starts (a rate change stuck the queue). At a gapless join each track keeps its own ReplayGain
				(the last one's filter decay played at the next one's gain).
	0.1.72.55	Fork: the new page's help shows when the pointer rests on a label or button (the page draws it, as
				the classic page does; the browser's own tooltip did not show inside Material). The engine's own
				parts are named gipsy..., not fox... (nothing it does changes).
	0.1.72.54	Fork: WAV's 4 GB limit is on the PCM (WAV 24-bit) button's hover, no longer in the Output help.
	0.1.72.53	Fork: a streamed FLAC whose rate LMS does not know yet (a next track queued in the first seconds of
				a Qobuz album) is read for its own rate, channels and bits instead of the engine stopping. The
				Output help gives WAV's longest track at each rate (the format's 4 GB limit).
	0.1.72.52	Fork: two more phases for each upsampling filter, Intermediate 80% and 70% (nearer linear: the top of
				the band less delayed, less ringing before a transient than linear); Kaiser's Intermediate keeps its
				Linear's level above 20 kHz. "Exact track length", a per-player option, off by default, for a UPnP
				or bridged player that gets stuck at the end of a track.
	0.1.72.51	Fork: a change saved on a player whose DSP is off no longer restarts its track. A red bar on both
				pages while LMS's "Prefer native format" is on, with a button that turns it off.
	0.1.72.50	Fork: now playing on LMS 9.2 shows SqueezeDSP's rate with DSDPlayer installed too (its own hook had
				replaced ours); DSDPlayer's streams keep its answer.
	0.1.72.49	Fork: on LMS 9.2, now playing shows what SqueezeDSP sends the player (its rate and bit depth: the
				upsampled rate, DXD, the DSD rate out) in place of LMS's guess. Earlier LMS is unchanged.
	0.1.72.48	Fork: native DSD carries the PEQ: at a DSD rate the engine had dropped every PEQ filter (and with
				loudness on it stopped); the PEQ and loudness are now designed at the DSD rate, as the DXD route
				does at its own. Nothing else changes.
	0.1.72.47	Fork: native DSD processing, an opt-in: with the DSD out DSP rate Native, a DSF's DSP runs at
				its own DSD rate through the integrator picked on the DSD tab (Linear, Intermediate, Minimum or
				Non-ringing), at the DSD low-pass's band, and goes out at that rate or up to the converter's; a
				DSD rate out under the file's plays that track at DXD. DXD stays the default, unchanged.
	0.1.72.46	Fork: the processing speed is measured while a track plays, not only at its start, so a heavier
				track or a busier server shows within seconds: the engine's own figure, on every platform (its
				engine ours on all six now, not only Linux x64; on Windows still taken at a track's start). The
				signal meter reads DSD out against DSD's 0 dB, red only where the engine held samples back;
				/squeezedsp/bench times the engine's loops on the server; the AVX2 loops leaner.
	0.1.72.45	Fork: the engine's upsampling filter and FIR loops run in AVX2 on an x86-64 CPU that has it
				(the Linux engine), four outputs or two bins at a time, with the same output to the bit; the
				engine's log names which loops ran.
	0.1.72.44	Fork: the filter family: the upsampling filters are picked from one dropdown each, by name,
				length and phase: Kaiser (short, long, extra-long; as before), Gaussian (short, medium, long),
				Half-band, Slow roll-off and Non-ringing (these three leaky by design, for listening).
	0.1.72.43	Fork: the pages say less: the speed shows its figure alone; nothing about a track loading or
				fully sent; no notes explaining the converter, its filters or the outputs, or restating a
				choice. The engine's log names why a DSD decode starts afresh after a seek.
	0.1.72.42	Fork: a DSD track begun at a seek (or a cue sheet's track) no longer hands its decode on: the
				next file went on from it with its frames out by the seek's length and stopped that much
				short (a track cut, the player moving on). Only a whole file both ends carries its decode.
	0.1.72.41	Fork: gapless joins carry on real tracks: the engine lowercased its whole --trackURL=
				argument, so no URL with a capital (a folder name, a Qobuz stream's signature, a non-ASCII
				escape) matched the plugin's note, and each join lost the last track's tails. The URL is
				kept as LMS gives it.
	0.1.72.40	Fork: the engine's log over HTTP, read-only, at /squeezedsp/log (a player's lines, the last few,
				those holding a text; the player's gapless note first); the engine logs each gapless decision
				at Info, so the log shows them without debug.
	0.1.72.39	Fork: gapless joins are one continuous stream through every stage: the upsampler, the DSD
				decoder, the FIR, the DSD encoder and its modulator carry their state into the next track,
				and the last track before the queue's end plays every filter's tail out. The plugin tells
				the engine, per player, when a stream continues the last and whether a track follows
				(Gapless.pm); a seek, skip or restart never takes the last track's state.
	0.1.72.38	Fork: the live page gives each stage's CPU as a share of the whole CPU, every core, at real
				time (Stages), in place of one core's share; the speed line no longer repeats the CPU total.
				The DSP switch heads the live page, on every tab; PCM's filters move to the Sample Rate
				Converter, shown with its PCM options as DSD's are with its DSD ones (both pages).
	0.1.72.37	Fork: PCM upsampling in our engine: with the Sample Rate Converter on PCM the engine takes every
				track to its target itself, before the DSP, up or down, by PCM's own filters (one for 44.1/48 kHz
				sources, one for hi-res; short or long; linear, intermediate or minimum phase), in place of
				ffmpeg's soxr and SoX's rate; the PCM tab offers them in place of soxr's precision, passband
				and steep. Every rate change puts the filter at the lower of the two Nyquists (going down, or up
				by less than 2x, the engine left images or aliases at -7 to -15 dB at the top of the band). The
				level's headroom is the whole filter's peak gain, not one partition's (up to 0.76 dB low, and
				with FIR Strength under 100 at 176.4k and up about 5 dB high); the filter cache is built once
				again (config 0.3.20).
	0.1.72.36	Fork: the FIR stage: the FFT's tables reach the sizes the convolver uses at 176.4k and up (the
				same bits, no allocation per block); a long FIR at 176.4k and up runs in larger partitions,
				the level kept (up to 2x less CPU for the FIR at 705.6k); a gapless track goes on from the last
				one's filter state exactly (the first second after the join was wrong with a FIR).
	0.1.72.35	Fork: the DSD encoder runs each channel's interpolation ahead of the paired loop (the same bits,
				1.4-1.6x faster at DSD512), hold scans only what can pass the limit, bits pack a byte at a time;
				bounds checks out of the FIR's, the upsampler's and the DSD decoder's loops (the same bits); the
				SqueezeDSP page's speed is the engine's own, how fast it ran flat out while the player's buffer
				filled (a gapless track shows the last fill, named), with its busiest stage; the stages each
				process's share of a core.
	0.1.72.34	Fork: the SqueezeDSP page's signal path gives the DSP's own precision, 64-bit float, on every
				route (it named the bits the engine reads: "705.6 kHz, 16-bit" for a 16-bit FLAC).
	0.1.72.33	Fork: our own upsampler for the Sample Rate Converter to DSD: the engine takes a PCM track to 705.6k
				itself, in two stages (a steep x2 filter, the player's choice of linear, intermediate or minimum
				phase, short or long, one for 44.1/48 kHz sources and one for hi-res; then a gentle rational stage),
				runs the DSP there and modulates; no ffmpeg or soxr before it. The modulator is order 7 at every DSD
				rate, standard or CLANS, its design by the source: a PCM source's (held at 0.63), a DSD source's (at
				0.72). The pages offer the two filters; the SqueezeDSP page's signal path names the one that ran
				(config 0.3.19).
	0.1.72.32	Fork: the Sample Rate Converter to DSD plays a PCM source at its PCM level: its full scale goes to
				SACD's 0 dB (50% modulation), not full swing; a DSD source keeps its own modulation (config 0.3.18).
	0.1.72.31	Fork: the SqueezeDSP page's CPU figure is the cost at real time (all stages' CPU per second of
				audio), not CPU over wall time, which counted the buffer filling at a track's start.
	0.1.72.30	Fork: the settings in tabs on both pages (Presets, DSP, SRC, PCM, DSD, PEQ, Convolution, Crossfeed). The
				Sample Rate Converter: off, to PCM (Upsample, as before) or to DSD, every track at the DSD rate chosen
				(DSD64-512) for a player that lists dsf; PCM's and DSD's output each on its own tab (DSD to PCM, or DSD
				to DSD at the source's rate); the Clipping row in the SqueezeDSP page's signal path.
	0.1.72.29	Fork: DSD out on both pages, for a player that lists dsf: on or off, its rate (the source's or a fixed
				one), max rate, modulator and DSP rate; Reset keeps them. The SqueezeDSP page's signal path names DSF out,
				its DSD rate and modulator, with the engine's speed.
	0.1.72.28	Fork: DSD out's DSP rate is a per-player choice: DXD (352.8k, the default) or 176.4k for a server short
				of CPU (DSDOutDSP 176400).
	0.1.72.27	Fork: DSD out runs the DSP at DXD (352.8k) at every DSD rate, as the plan says (was 176.4k). Config 0.3.16.
	0.1.72.26	Fork: native DSD out, a test build with no page controls yet. A player that lists dsf, with DSDOut on in
				its settings, plays a DSF through the DSP and back to DSD as a DSF stream, by our own modulator
				(standard, CLANS or adaptive: DSDOutMod) at the source's rate or a fixed one (DSDOutRate), up to
				DSDOutMax. Config 0.3.15.
	0.1.72.25	Fork: Upsample's passband defaults to 99% per family, and to 95% with Player max, which takes no
				higher (a higher choice plays at 95%); Auto stays a choice. The classic page shows a stored Auto and a
				DSD low-pass of None as they are.
	0.1.72.24	Fork: our DSD decoder takes a DSF to every target, the 48 kHz family (Upsample's fixed 96k, 384k, 768k)
				and 705.6k from DSD64 included, in place of ffmpeg's soxr.
	0.1.72.23	Fork: the engine decodes DSF itself (our own decoder, in place of ffmpeg) for a DSD target up to
				352.8 kHz, with a DSD low-pass (24/30/50 kHz or none) and gain (0/+6 dB) set per player; DFF keeps its route.
	0.1.72.22	Fork: the transcode conf is written whole to a file of its own and renamed into place; a player listed
				twice in it is written once, with a warning naming it (its rules were held twice).
	0.1.72.21	Fork: DSD plays through the DSP on a server with no ffmpeg (DSDPlayer's dsdplay decodes it where that
				plugin is enabled, seeking at once; LMS's own sox otherwise); a reduced stream
				keeps the DSP at the track's own rate, never upsampled: MP3 at a player's Bitrate Limiting, and an
				app's Opus, Ogg or MP3 (LyrPlay's lossy modes); the page no longer says "not in this player's signal
				path" for the last seconds of a queue.
	0.1.72.20	Fork, review fixes: an album gain with no album peak is capped by the track's own peak; a PCM-mode
				player's FLAC rules (taken under Bitrate Limiting) stop at FLAC's 384k, so MP3 and DSD play there again;
				a WAV or AIFF stream with Upsample reads its pipe as pipe:0; the SqueezeDSP page keeps a change made
				while a save was out when another player is picked, and no longer searches every process while a
				player is idle (Linux x64 engine).
	0.1.72.19	Fork: a FIR filter keeps its level at every rate. Played at a rate other than its own (with Upsample,
				a 96 kHz filter at 384 kHz) it was up to 12 dB too loud, so ReplayGain levels changed with the rate, FIR
				Strength mixed the wrong amounts, and the log's internal gain read far too low. ReplayGain is now capped by
				the track's or album's peak, as LMS caps it, so a positive gain no longer clips (Linux x64 engine).
	0.1.72.18	Fork: with PCM (WAV) out Upsample goes up to 768k (FLAC out stays at 384k), and a Max rate caps it on
				both pages (No limit, 768, 384, 192 or 96 kHz), for every track and DSD.
	0.1.72.17	Fork: DSD reaches its rate through ffmpeg's soxr when that ffmpeg has it (the player's Upsample options,
				precision 28 with Upsample off), not ffmpeg's own resampler; the SqueezeDSP page shows it. A DSD track is
				no longer called bypassed.
	0.1.72.16	Fork: a track already at its target rate skips Upsample's resampler and plays as with Upsample off; the
				SqueezeDSP page says it was bypassed.
	0.1.72.15	Fork: Upsample's target rate: every track, DSD included, to the highest rate the player reports, so it never
				changes rate, or each track to the top rate of its own family as before. The SqueezeDSP page finds a local
				file's pipeline.
	0.1.72.14	Fork: the classic settings page: Upsample on and off with the same switch as DSP and Replay Gain.
	0.1.72.13	Fork: the classic settings page: Signal under Output, the upsample rates beside its buttons, Precision and
				Passband as buttons.
	0.1.72.12	Fork: the classic settings page on a phone in Material: no white blocks round the section headers; the Output
				buttons line up with the other controls.
	0.1.72.11	Fork: the classic settings page re-laid out: Output and Upsample each in their own section, one option per line,
				the Steep filter explained, and the page fits a phone or a tablet.
	0.1.72.10	Fork: our own build of the engine on Linux x64: a WAV or AIFF file plays to its end, and PCM mode's WAV
				length is written by the engine. Seeking a local MP3, AAC, Ogg, Opus, Ogg FLAC, WAV or AIFF file keeps the DSP.
				A DSP change while paused keeps the position, and the SqueezeDSP page shows no figures for a stream
				the DSP was switched off for.
	0.1.72.9	Fork: PCM mode's WAV header states the track's length (the length still to play plus a second) instead of "unknown",
				so a renderer that reads its length from the header (the Platin Hub) shows it.
	0.1.72.8	Fork: the SqueezeDSP page no longer says SqueezeDSP is out of the signal path near the end of each track.
				Once the whole track has been sent to the player it keeps that track's final figures and says so, and
				when the next track's processing starts early it names that track and shows its source.
	0.1.72.7	Fork: a new SqueezeDSP page (/squeezedsp), opened from Material's Home screen or any player's menu: the
				player's signal path as it runs, with its processing speed (how many times faster than realtime the
				slowest stage works, from the processes LMS runs; Linux servers), and the main controls: DSP, output,
				Upsample with its phase and filter options, preamp, balance, width and presets. The equaliser, filters and
				the rest stay on the full settings page, linked from the new one.
	0.1.72.6	Fork: Upsample phase on the settings page: linear (as before, ffmpeg's soxr), intermediate or minimum (SoX's
				resampler, with 6 dB taken off before it and put back after, so every phase plays at the same level). The
				page shows the precision and passband the player really has after a refresh (it showed the first option).
	0.1.72.5	Fork: with Upsample on, streamed tracks (Qobuz and the like) and resumes start at once again. ffmpeg held back its
				output until it had read about 5 s of the track, and LMS feeds a stream only as output comes back.
	0.1.72.4	Fork: Upsample (per player, default off): every track but DSD goes to the player's top rate in its own family
				(44.1 or 48 kHz) before the DSP, by ffmpeg's SoX resampler (soxr) in floating point, so inter-sample peaks reach
				the DSP as real samples that its peaks report and Preamp can give headroom. Precision, passband and a steep
				(Chebyshev) filter on the settings page. Needs the ffmpeg LMS uses to have soxr; without it the page says why.
	0.1.72.3	Fork: local tracks start at once again (gapless): every type that can read a file has its own file rule, so the
				decoder reads the file instead of LMS feeding it slowly on stdin. DSD, BBC Sounds, internet radio, Ogg, Opus, WMA
				and HLS play again: their decoders hand the engine raw PCM, because a WAV header of unknown length on a pipe made
				the engine print a warning into its audio output.
	0.1.72.2	Fork: pause and seek on a FLAC stream work again. FLAC and Ogg FLAC are back on one raw rule for files and streams,
				as upstream: a resumed stream reaches the rule with no STREAMINFO, so a WAV header could not describe it.
	0.1.72.1	Fork (SimonArnold002): DSP defeatable per player (a DSP-off player plays as if the plugin were absent, LMS's own rules are never
				deleted), every input type through the DSP, 24-bit FLAC out or PCM as 24-bit WAV for players that read a WAV header,
				decoders hand the engine a WAV header, DSD at the player's DXD target, no DSP below FLAC, toggles apply without a restart.
	0.1.72	Fox: Added support for SpotOn plugin, removing conversion leaves non-competing fmt -> fmt conversion alone.
	0.1.71	Fox: Updates to core binary outputs mp3 and flac and also transcoding now simpler but requires different cleanup
	0.1.61	Fox: Force fixing custom-conf.conf re-write and amending headphone dropdown to scale better
	0.1.60  Fox: Added replay gain, fir filter strength, toggles for panels
	0.1.51	Fox: Proper empty structure created and returned for new player, error was causing issues on UI
	0.1.50  Fox: Added a clear log function and added HLS to the fully supported list of formats for transcoding, this should allow support for streaming services that use HLS such as Apple Music and Amazon Music.
    0.1.41  Fox: css changes to fix minor issues with the UI
    0.1.40	Fox: Adding a visualiser for PEQ and Loudness Settings
    0.1.34	Fox: Fix to loading presets, should apply them. Styling change to tooltips.
    0.1.33	Fox: Revised Binary, new residual cache with expiry time for delay, and convolver leftovers -   
              Fixed issues with saving and loading presets not retaining preset names
    0.1.32	Fox: Revised Binary, fixed gapless playback by caching latest player filter & fft, 
                Fixed gain drop fixed moved tail saver to eradicate race condition. 
                Tweaked preset load logic so that clientname, ID and Last-Preset are corrected.
                Amended dynamic application of amended settings so that it will only work if a track is playing.
    0.1.31	Fox: Revised Binary, fixed gapless playback by caching latest player filter and fixed issue with 24 bit aiff file not being read correctly
	0.1.30	Fox: Revised behaviour so that player settings are created on the UI and saved here rather than managed here. This simlifies design and communication between the UI and the binary.

	0.1.28	Fox: Found issue where there is only a PEQ filter, then the checks for FIR filter cause early termination.
	0.1.27	Fox: Found issue where there is no filter of any kind, end of processing tail handler fails and closes prematurely.
	0.1.26	Fox: Found issue where there is no filter of any kind. Output runs but with zero gain.
	0.1.25	Fox: Binary using sox for resampling, now that I have figured out the highest quality settings. Normaliser is based off FFT peak, as more accurate - code cleaned
				Transcoder, fixing issue with alc where the parameter order affects whether transcoding works. 
	0.1.24	Fox: Fixed issue with cleanup vs REW filters being wrong, now detects where impulse peak is at start of the file and trims accordingly
				Extended length of PEQ filter, likely inaudible but should be more effective
				Amended mp3 transcoder so that it works with talkSport. (lame now outputs wav rather than raw)
	0.1.23	Fox: Changes to binary, Bug fixes - Disable Low/High Pass amd :ow/High Shelf filters no longer build filters
				Loudness filter working
				width filter gain neutral, before gain was super-boosted
				FIR Filters are now trimmed to the point where level is -70 dBFS with a margin and windowing.
				Fixed Minor issue with convolver when merging fir and PEQ filters
				This seems to fix the Housecurve filter issue and results in smaller filters that are just as effective

	0.1.22	Fox: Major bug fixes to binary, including:
				Wav Reader now handles PCM and AIF correctly as well as detecting end of data section for WAV files, this stope early termination
				Fixed issue with Wav Reader, reading only frame samples rather than the intended block loading of 1/5 second this fixed issue with stuttering
				Fixed issue with Convolver setting signal length = impulse length. This could cause choking on large impulses as buffers were emptied
				Reduced buffer sizes for GO Channel processing as no longer needed, reduces memory footprint
				
	0.1.21	Fox: Performance improvements to binary following profile runs test in 60% of time
	0.1.20	Fox: New Binary - using golang
	0.1.11	Fox: New Binary experimental sopport for MacOS arm 64 native
	0.1.10	Fox: Initialises log file, added better error handling where it is not created as this was causing failures, added better error handling for JSON reads that were failing
	0.1.09	Fox: Cleaned up code for updating the preset for a player, so that it won't keep updating for Smart TVs that run polling processes. Added cleanup for preset files deleted bands.
	0.1.08	Fox: Amended templates for Spotty and prettified the JSON settings at last
	0.1.07	Fox: Amended mechanism for deriving the settings folder by passing it from the plugin script to the binary via the config file. This should enable MacOs install to work
	0.1.06	Fox: Revised Binary, impulse loaded and resampled via SoX with no temp file used, SoX resampler was more accurate than new internal one.
				Convolver code for Impulses revised to use Externl FFT.Calculation as this seems more accurate
				A number of code tweaks, suggested for improving speed. Mainly optimising loops.
				Corrected an issue with Low Pass filter, which generated rubbish when approaching Nyquist frequency.
				Added Loudness fine-tuning and Width processing, and this needed amendments to UI and Perl Script	
	0.1.05	Fox: New Binary no longer using SoX wrapped but internal library instead. Amending this code to automatically update binaries
	0.1.04	Fox: Code added in to remove native conversion and competing flac conversions so that SqueezeDSP is the default
				 this code was reworked from C3P0 plugin.
	0.1.01	Fox: Added in logging interface, new call will read SqueezeDSP log file.
	0.1.00	Fox: Binary update PLugin update to version number
	0.0.98	Fox: New EQ Bands now appearing in correct place, wth no weird defaults
			New players now have default JSON files created properly
	0.0.97	Fox: Adding and deleting a frequency band working predictably off a simple default
	0.0.95	Fox: Commented out references to CamillaDSP, using sox instead. Added fallback default for EQ frequency
	0.0.92	Fox: Fixed Case sensitive filenames on Linux
	0.0.91	Fox: Cleaning up for installation
	0.0.11	Fox: removing Debug settings - ready for release
	0.0.7 - Fox:
			Using JSON files for config - that is app config and for the DSP/EQ settings.
			fixed housekeeping issue
	0.0.5 - Fox:
			This is a fully working initial version
			All code has been migrated to refer to SqueezeDSP
			code relating to the signal generator has been removed.
			code relating to the jive menu has been removed and moved into a separate pm file, which is not referenced or used.
			At this point, I think it is unlikely that the Jive menus will be re-instated
=cut
use strict;
use base qw(Slim::Plugin::Base);
use Slim::Utils::OSDetect;
use File::Spec::Functions qw(:ALL);
use Slim::Utils::Log;
use Slim::Utils::Prefs;
use Time::HiRes qw(time);

# ======== START: VARIABLE DECLARATIONS ========
# Package-level declarations (at the top, before any subs)
our (
    $log,                # Log object
    $prefs,              # Preferences object
    $thisapp,            # Application name
    $pluginDataDir,      # Main plugin directory
    $pluginSettingsDataDir, # Settings directory
    $pluginImpulsesDataDir, # Impulses directory
    $pluginMatrixDataDir,   # Matrix directory
    $pluginTempDataDir,     # Temp directory
    $convolver,          # Convolver name
    $logfile,            # Log file path
    $needUpgrade,        # Upgrade flag
    $configPath,         # Config path
    $thistag,            # Plugin tag
    $myconfigrevision,   # Config revision
    $binversion           # Binary version
);


# Revision number
my $revision = "0.1.72.83";
$binversion = "0_2_40";
use vars qw($VERSION);
$VERSION = $revision;

# Names and name-related constants...
$thistag = "squeezedsp";
$thisapp = "SqueezeDSP";
# package variables: Configuration.pm writes and parses the conf markers with these
our $confBegin = "SqueezeDSP#begin";
our $confEnd = "SqueezeDSP#end";

our %noFunctions = ();
# ======== END: VARIABLE DECLARATIONS ========

# Load submodules
use Plugins::SqueezeDSP::TemplateConfig;
use Plugins::SqueezeDSP::Configuration;
use Plugins::SqueezeDSP::UI_Functions;
use Plugins::SqueezeDSP::Utils;
use Plugins::SqueezeDSP::Binary;
use Plugins::SqueezeDSP::Upsample;
use Plugins::SqueezeDSP::WavLength;
use Plugins::SqueezeDSP::Gapless;
use Plugins::SqueezeDSP::NowPlaying;
use Plugins::SqueezeDSP::Status;
use Plugins::SqueezeDSP::Page;

sub initPlugin {
    my $class = shift;
    $class->SUPER::initPlugin( @_ );

    # ======== START: VARIABLE INITIALIZATION ========
    # Initialize log and preferences
    $log = Slim::Utils::Log->addLogCategory({ 
        'category' => 'plugin.' . $thistag, 
        'defaultLevel' => 'WARN', 
        'description'  => $thisapp 
    });
    $prefs = preferences('plugin.' . $thistag);

    # Initialize directories
    my $appdata = Slim::Utils::Prefs::dir();
    $pluginDataDir = catdir($appdata, $thisapp);
    mkdir($pluginDataDir);
    $pluginSettingsDataDir = catdir($pluginDataDir, 'Settings');
    mkdir($pluginSettingsDataDir);
    $pluginImpulsesDataDir = catdir($pluginDataDir, 'Impulses');
    mkdir($pluginImpulsesDataDir);
    $pluginMatrixDataDir = catdir($pluginDataDir, 'MatrixImpulses');
    mkdir($pluginMatrixDataDir);
    $pluginTempDataDir = catdir($pluginDataDir, 'Temp');
    mkdir($pluginTempDataDir);
    
    # Other initializations
    $convolver = "SqueezeDSP";
    $logfile = catdir(Slim::Utils::OSDetect::dirsFor('log'), "squeezedsp.log");

	
    # a template revision bump forces a conf rewrite only when this is set
    $myconfigrevision = Plugins::SqueezeDSP::TemplateConfig::get_config_revision();
    # ======== END: VARIABLE INITIALIZATION ========

    Plugins::SqueezeDSP::Utils::debug("plugin " . $revision . " enabled");

    # Upsample picks each track's target at stream start through a wrap of LMS's command builder (Upsample.pm), so it
    # goes in before any player's rules are written. Without it, no player gets upsample rules.
    if ( Plugins::SqueezeDSP::Upsample::install() ) {
        my $ff = Plugins::SqueezeDSP::Upsample::ffmpegPath();
        my $msg = $ff ? ( Plugins::SqueezeDSP::Upsample::soxr() ? "ffmpeg $ff has soxr: a DFF reaches its rate through it"
                                                               : "ffmpeg $ff has no soxr: a DFF reaches its rate through ffmpeg's own resampler" )
                      : "no ffmpeg found: a DFF is decoded by DSDPlayer's dsdplay or LMS's sox";
        Plugins::SqueezeDSP::Utils::debug("upsampling available (the engine resamples); $msg");
        Plugins::SqueezeDSP::Utils::debug("each stream's header states its length (the engine's --insamples where the count is known, else --wavlength)");
        # the engine's gapless note per player, written at each of our streams' start and kept up with the playlist
        Plugins::SqueezeDSP::Gapless::install();
        # LMS 9.2's now playing: what each of our streams really sends the player, in place of LMS's guess
        # (NowPlaying.pm; earlier LMS never asks)
        Plugins::SqueezeDSP::NowPlaying::install();
    } else {
        $log->warn("LMS has no tokenizeConvertCommand2 to wrap: upsampling unavailable");
    }

    # Register json/CLI functions
    Slim::Control::Request::addDispatch([$thistag . '.filters'], [1, 1, 0, \&Plugins::SqueezeDSP::UI_Functions::filtersQuery]);
    Slim::Control::Request::addDispatch([$thistag . '.saveas'], [1, 1, 1, \&Plugins::SqueezeDSP::UI_Functions::saveasCommand]);
    Slim::Control::Request::addDispatch([$thistag . '.logsummary'], [1, 1, 0, \&Plugins::SqueezeDSP::UI_Functions::logsummaryQuery]);
    Slim::Control::Request::addDispatch([$thistag . '.saveall'], [1, 1, 1, \&Plugins::SqueezeDSP::UI_Functions::saveallCommand]);
    Slim::Control::Request::addDispatch([$thistag . '.readclientSettings'], [1, 1, 1, \&Plugins::SqueezeDSP::UI_Functions::readClientSettings]);
    Slim::Control::Request::addDispatch([$thistag . '.readpresetSettings'], [1, 1, 1, \&Plugins::SqueezeDSP::UI_Functions::readPresetSettings]);
    Slim::Control::Request::addDispatch([$thistag . '.importwav'], [1, 1, 1, \&Plugins::SqueezeDSP::UI_Functions::importwavCommand]);
	Slim::Control::Request::addDispatch([ $thistag . '.deletepreset' ], [ 1, 1, 1, \&Plugins::SqueezeDSP::UI_Functions::deletepresetCommand ]);
    Slim::Control::Request::addDispatch([$thistag . '.clearlog'], [1, 1, 0, \&Plugins::SqueezeDSP::UI_Functions::clearlogCommand]);

    # the SqueezeDSP page's signal path and processing speed (Status.pm), polled while it's open
    Slim::Control::Request::addDispatch([$thistag . '.status'], [1, 1, 0, \&Plugins::SqueezeDSP::Status::statusQuery]);
    # the engine's debug log, for every player: read it, or set it with set:1 / set:0
    Slim::Control::Request::addDispatch([$thistag . '.debuglog'], [0, 1, 1, \&debuglogCommand]);



    # Binary setup and housekeeping
    Plugins::SqueezeDSP::Binary::setup_binary($class);
    Plugins::SqueezeDSP::Binary::housekeeping();

    # LMS's native rules are left alone: a player with DSP off must play exactly as if this plugin weren't installed.
    # Our rules win per player through the model slot and the player's format list instead
    # (Configuration::applyFormatOrder), which also leaves the server's prioritizeNative nothing to move ahead of them.

    # Event subscription
	Slim::Control::Request::subscribe(\&clientEventNew, [['client'],['new']]);
	Slim::Control::Request::subscribe(\&clientEventReconnect, [['client'],['reconnect']]);
	Slim::Control::Request::subscribe(\&syncEvent, [['sync']]);
	# a player's Bitrate Limiting decides whether its stream is MP3 at that limit: its rules and format list follow a
	# change at once. A client pref's change handler gets the client third.
	preferences('server')->setChange( \&bitrateChange, 'maxBitrate' );

}

# The SqueezeDSP page in Material: one entry in the 'allplayers' section, opening the page inside Material for the
# player it was picked from. Material shows an 'allplayers' action in each player's menu, the main menu's player list
# and as a Home tile, with $ID replaced by that player's id.
# - Registered once per server run (registerCustomAction never de-dupes), through ->can, so a server without Material
#   simply has no entry; not 'pinned' too, which would be a second Home tile.
# - LOCKED, so it shows in the player menus only: an unlocked entry also showed in the menu of every streaming album,
#   artist and track. Home asks for no locked entries, so a new browser gets no tile.
# - On the Extras address ('plugins/...?player='), so Material treats the page as Extras: its own player switch in the
#   title reloads the page for the chosen player, and the frame stays hidden until loaded (no white flash). The page
#   then draws no player chooser of its own. handleWebIndex serves the page here.
my $materialDone;
sub postinitPlugin {
    return if $materialDone;
    my $register = eval { Plugins::MaterialSkin::Plugin->can('registerCustomAction') };
    return unless $register;
    $materialDone = 1;
    my $ok = eval {
        # the short name, so the players don't go off a phone's screen; LMS's plugin list keeps the display name
        my $name = Slim::Utils::Strings::string('PLUGIN_SQUEEZEDSP_SHORTNAME');
        $register->( 'allplayers', {
            title   => $name,
            toolbar => { title => $name . " \x{2022} \$NAME" },
            iframe  => 'plugins/SqueezeDSP/index.html?player=$ID',
            icon    => 'equalizer',
            locked  => 1,
        } );
        1;
    };
    $log->warn("could not register the SqueezeDSP page with Material: $@") unless $ok;
}

# LMS calls a plugin's shutdownPlugin; Fox's `shutdown` was never called
sub shutdownPlugin {
    Plugins::SqueezeDSP::Gapless::uninstall();
}



sub clientEventNew {
    my $request = shift;
    my $client  = $request->client();
    return unless defined $client;
	Plugins::SqueezeDSP::Utils::debug( "New Client detected" );
    Plugins::SqueezeDSP::Configuration::applyClientState($client);
}

sub clientEventReconnect {
    my $request = shift;
    my $client  = $request->client();
    return unless defined $client;
	Plugins::SqueezeDSP::Utils::debug( "Existing Client reconnected" );
    # a HELO resets the player's format list, so the order is applied again
    Plugins::SqueezeDSP::Configuration::applyClientState($client);
}

# LMS's maxBitrate pref changed for a player: ( pref, new value, client, old value )
sub bitrateChange {
    my ( undef, undef, $client ) = @_;
    return unless ref $client && eval { $client->can('id') };
    Plugins::SqueezeDSP::Utils::debug( "Bitrate Limiting changed for " . $client->name );
    Plugins::SqueezeDSP::Configuration::applyClientState($client);
}

sub syncEvent {
    my $request = shift;
    my $client  = $request->client();
    return unless defined $client;
    Plugins::SqueezeDSP::Configuration::warnMixedSync($client);
}

sub webPages {
    my $class = shift;
    if (Slim::Utils::PluginManager->isEnabled("Plugins::SqueezeDSP::Plugin")) {
        Slim::Web::Pages->addPageFunction("plugins/SqueezeDSP/index.html", \&handleWebIndex);
        # the filter guide: LMS serves a plugin's .css and .js as files, but an .html page only through a page function,
        # so without this the guide's links 404
        Slim::Web::Pages->addPageFunction("plugins/SqueezeDSP/filters.html", \&handleFilterGuide);
        # Extras' list names it from this key: the short name, as the player menu's entry (LMS's plugin list keeps the
        # display name)
        Slim::Web::Pages->addPageLinks("plugins", { 'PLUGIN_SQUEEZEDSP_SHORTNAME' => 'plugins/SqueezeDSP/index.html' });
        # the SqueezeDSP page, a raw handler at /squeezedsp (Page.pm): the version, the engine's log path (read by
        # /squeezedsp/log at each request) and the temp folder (where /squeezedsp/bench writes)
        Plugins::SqueezeDSP::Page->init( $revision, \$logfile, \$pluginTempDataDir );
    } else {
        Slim::Web::Pages->addPageLinks("plugins", { 'PLUGIN_SQUEEZEDSP_SHORTNAME' => undef, $class->getDisplayName => undef });
        Slim::Web::Pages->addPageLinks("icons", { $class->getDisplayName => undef });
    }
}


# squeezedsp.debuglog: the engine's debug log, for every player; set:1 / set:0 changes it. The engine reads it at each
# stream's start.
sub debuglogCommand {
    my $request = shift;
    if ( $request->isNotQuery( [ [ $thistag . '.debuglog' ] ] ) ) {
        $request->setStatusBadDispatch();
        return;
    }
    my $set = $request->getParam('set');
    if ( defined $set ) {
        unless ( $set eq '0' || $set eq '1' ) {
            $request->setStatusBadParams();
            return;
        }
        Plugins::SqueezeDSP::Binary::setDebug($set);
    }
    $request->addResult( 'debug', Plugins::SqueezeDSP::Binary::debugOn() );
    $request->setStatusDone();
}

# The SqueezeDSP page at this address: Material's player menu and its Extras open here, as do the plugin manager's
# Settings link and LMS's own skins' Plugins link.
sub handleWebIndex {
    my ( $client, $params, undef, undef, $response ) = @_;
    my $body = Plugins::SqueezeDSP::Page::body();
    if ($response) {
        $response->header( 'Cache-Control' => 'no-cache, no-store, must-revalidate' );
        $response->header( Pragma          => 'no-cache' );
    }
    return \$body;
}

# The filter guide: its file's bytes as they are on disk (no template pass, nothing re-encoded); needs no player.
# Unreadable or empty: LMS's own 404 page.
sub handleFilterGuide {
    my ( $client, $params, undef, undef, $response ) = @_;
    my $path = catfile( Slim::Utils::PluginManager->allPlugins->{$thisapp}->{'basedir'},
        'HTML', 'EN', 'plugins', 'SqueezeDSP', 'filters.html' );
    if ( open my $fh, '<:raw', $path ) {
        local $/;
        my $body = <$fh>;
        close $fh;
        return \$body if defined $body && length $body;
    }
    $log->warn("the filter guide could not be read: $path") if $log;
    $response->code(404) if $response;
    return Slim::Web::HTTP::filltemplatefile( 'html/errors/404.html', $params );
}


sub getFunctions { return \%noFunctions; }
sub getDisplayName { return 'PLUGIN_SQUEEZEDSP_DISPLAYNAME'; }
sub enabled { return 1; }
sub getpluginVersion { return $revision; }



1;