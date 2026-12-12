# Squeeze DSP (Gipsy SRC Version)

Room correction, equalisation and sample-rate conversion for Lyrion Music Server, set up per player. A fork of Jonathan Fox's [SqueezeDSP](https://github.com/Foxenfurter/SqueezeDSP).

## Features

| Feature | What it does |
|---|---|
| DSP per player | On or off for each player |
| Parametric EQ | Peak, shelf and pass filters with a live graph; imports REW filter files |
| Headphone EQ | Imports your headphones' correction from the AutoEQ database |
| Room correction | Convolution with your own FIR (impulse) WAV files |
| Preamp, balance, width, delay | Level, left/right balance, stereo width and per-channel delay |
| Loudness | Bass and treble lift for listening at lower volume |
| ReplayGain | Applied in the engine at 64-bit precision |
| Crossfeed | Four strengths for headphone listening |
| Sample Rate Converter | Upsamples every track to your DAC's best rate, as PCM or as DSD |
| Upsampling filters | 41 filters, separate for CD-rate and hi-res sources |
| DSD | Its own DSD decoder and modulator; native DSD out |
| Output | 24-bit FLAC, 24-bit WAV, or DSD64 to DSD512 |
| Presets | Save, load and delete named settings |
| Signal path | What is playing, every stage, the processing speed and clipping |
| One web page | Inside Material or on its own: one layout for desktops and landscape screens, another for portrait |

## Requirements

- Lyrion Music Server 8.1 or later
- A server on Linux x86-64, macOS, Windows x64, or Linux ARM / ARM64 (Raspberry Pi)
- A player that takes 24-bit FLAC

## Installation

In LMS, **Settings → Manage Plugins**, add this repository under **Additional repositories**, then tick **Squeeze DSP (Gipsy SRC Version)**:

`https://raw.githubusercontent.com/SimonArnold002/SqueezeDSP/main/repo.xml`

Step by step, and how to use each part: the [wiki](https://github.com/SimonArnold002/SqueezeDSP/wiki).

## Contributors

- **Jonathan Fox** ([Foxenfurter](https://github.com/Foxenfurter)): SqueezeDSP's author: the plugin, its DSP engine and the classic interface, descended from Hugh Pyle's InguzEQ
- **Simon Arnold** ([SimonArnold002](https://github.com/SimonArnold002)): this fork

## License

MIT, as Jonathan Fox's original ([LICENSE](LICENSE)).
