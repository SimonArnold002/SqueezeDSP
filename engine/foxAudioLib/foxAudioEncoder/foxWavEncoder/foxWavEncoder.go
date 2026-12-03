// Package: github.com/Foxenfurter/foxAudioLib/foxAudioEncoder/foxwavEncoder/foxwavEncoder.go
// pkg for encoding a stream into wav format. The package has been specified to allow a header to be written in the initial phase
// the body to be following this. The package is expected to be called as part of an encoder function. which will run asynchronously

package foxWavEncoder

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"math"
	"math/rand"
)

// Structure holds basic information about the Samples to be encoded
type FoxEncoder struct {
	SampleRate  int
	BitDepth    int
	NumChannels int
	Size        int64
	prng        *rand.Rand
	ditherready bool
	ditherState []float64 // Per-channel error feedback (for noise shaping)
	ditherScale float64   // Precomputed dither amplitude
	noiseCoeff  float64   // Noise shaping feedback coefficient
	Peak        float64   // Peak value of the signal
	FormatType  FormatType
}

type FormatType int

const (
	FormatNone  FormatType = 0 // Represents an uninitialized state
	FormatPCM   FormatType = 1
	FormatFloat FormatType = 2
)

const maxValue32Bit = 2147483647.0
const maxValue24Bit = 8388607.0
const maxValue16Bit = 32767.0
const minValue16Bit = -32768.0

// Initialize in Dither for Wav encoder setup
func (we *FoxEncoder) InitDither() {
	we.ditherState = make([]float64, we.NumChannels)
	we.ditherScale = 1.0 / math.Pow(2, float64(we.BitDepth-1))
	we.noiseCoeff = 0.5 // Adjust between 0.25-0.7 for different curves
	we.ditherready = true
	we.prng = rand.New(rand.NewSource(12))
	we.Peak = 0.0
}

func (we *FoxEncoder) SetFormatType(formatType FormatType) {
	we.FormatType = formatType
}

func (we *FoxEncoder) GetPeak() float64 {
	return we.Peak
}

/*
EncodeHeader generates the WAV file header (RIFF format) as a byte slice
using information from ther FoxEncoder Struct
*/
func (we *FoxEncoder) EncodeHeader() ([]byte, error) {
	// Calculate header sizes
	var chunkSize, headerSize uint32
	baseHeaderSize := uint32(44) // Correct standard header size for non-24-bit PCM

	// Auto-detect format type if not set
	if we.FormatType == FormatType(0) {
		if we.BitDepth == 16 || we.BitDepth == 24 {
			we.FormatType = FormatPCM
		} else {
			we.FormatType = FormatFloat
		}
	}
	if we.BitDepth == 24 && we.FormatType == FormatPCM {
		chunkSize = 18  // Special chunk size for 24-bit PCM
		headerSize = 46 // Total header size for 24-bit PCM
	} else {
		chunkSize = 16
		headerSize = baseHeaderSize
	}
	// Determine format tag based on detected type
	formatTag := uint16(1) // PCM
	if we.FormatType == FormatFloat {
		formatTag = 3 // IEEE Float
	}

	// Calculate data size limits
	maxValidSize := uint64(math.MaxUint32) - uint64(headerSize)
	var dataSize, fileSize uint32

	switch {
	case we.Size == 0: // Unknown size
		dataSize = math.MaxUint32
		fileSize = math.MaxUint32
	case we.Size > 0 && uint64(we.Size) <= maxValidSize: // Valid size
		dataSize = uint32(we.Size)
		fileSize = uint32(we.Size) + headerSize
	default: // Size too large
		dataSize = math.MaxUint32
		fileSize = math.MaxUint32
	}

	// Create header buffer
	headerBuffer := new(bytes.Buffer)

	// Write RIFF header
	headerBuffer.WriteString("RIFF")
	binary.Write(headerBuffer, binary.LittleEndian, int32(fileSize-8)) // RIFF chunk size
	headerBuffer.WriteString("WAVE")

	// Write format chunk
	headerBuffer.WriteString("fmt ")
	binary.Write(headerBuffer, binary.LittleEndian, int32(chunkSize)) // Format chunk size
	binary.Write(headerBuffer, binary.LittleEndian, formatTag)        // Audio format
	binary.Write(headerBuffer, binary.LittleEndian, int16(we.NumChannels))
	binary.Write(headerBuffer, binary.LittleEndian, int32(we.SampleRate))

	// Calculate and write byte rate
	byteRate := uint32(we.SampleRate) * uint32(we.NumChannels) * uint32(we.BitDepth/8)
	binary.Write(headerBuffer, binary.LittleEndian, int32(byteRate))

	// Calculate and write block align
	blockAlign := uint16(we.NumChannels) * uint16(we.BitDepth/8)
	binary.Write(headerBuffer, binary.LittleEndian, int16(blockAlign))

	binary.Write(headerBuffer, binary.LittleEndian, int16(we.BitDepth))

	// Add extension for 24-bit PCM
	if we.BitDepth == 24 && we.FormatType == FormatPCM {
		headerBuffer.Write([]byte{0x00, 0x00}) // Extension size (0)
	}

	// Write data chunk header
	headerBuffer.WriteString("data")
	binary.Write(headerBuffer, binary.LittleEndian, int32(dataSize))

	// Initialize dither for PCM formats
	if we.FormatType == FormatPCM {
		we.InitDither()
	}

	return headerBuffer.Bytes(), nil
}

// Encodes WAV and PCM data to 16, 24, or 32 bit with dithering
func (we *FoxEncoder) EncodeData(buffer [][]float64) ([]byte, error) {
	totalSamples := len(buffer[0])
	numChannels := we.NumChannels
	if !we.ditherready {
		we.InitDither()
	}
	// Validate input
	if len(buffer) != numChannels {
		return nil, fmt.Errorf("channel count mismatch")
	}
	if we.FormatType == 0 {
		if we.BitDepth == 16 || we.BitDepth == 24 {
			we.FormatType = FormatPCM // Use constant (1)
		} else {
			we.FormatType = FormatFloat // Use constant (3)
		}
	}

	bytesPerSample := we.BitDepth / 8
	totalBytes := totalSamples * numChannels * bytesPerSample
	encoded := make([]byte, totalBytes)
	localpeak := we.Peak
	var absval float64

	switch {
	case we.FormatType == FormatFloat && we.BitDepth == 32:
		// 32-bit float encoding
		for i := 0; i < totalSamples; i++ {
			basePos := i * numChannels * bytesPerSample
			for ch := 0; ch < numChannels; ch++ {
				pos := basePos + ch*bytesPerSample
				sample := buffer[ch][i]
				// Track peak without clipping
				if abs := math.Abs(sample); abs > localpeak {
					localpeak = abs
				}
				// Convert to float32 and write
				val := float32(sample)
				bits := math.Float32bits(val)
				binary.LittleEndian.PutUint32(encoded[pos:], bits)
			}
		}

	case we.FormatType == FormatFloat && we.BitDepth == 64:
		// 64-bit float encoding
		for i := 0; i < totalSamples; i++ {
			basePos := i * numChannels * bytesPerSample
			for ch := 0; ch < numChannels; ch++ {
				pos := basePos + ch*bytesPerSample
				sample := buffer[ch][i]
				// Track peak without clipping
				if abs := math.Abs(sample); abs > localpeak {
					localpeak = abs
				}
				// Directly write float64
				bits := math.Float64bits(sample)
				binary.LittleEndian.PutUint64(encoded[pos:], bits)
			}
		}

	// only generate dither for 16 bit
	case we.FormatType == FormatPCM && we.BitDepth == 16:
		max := maxValue16Bit // 2^15 (not 32767!)
		min := minValue16Bit
		invMax := 1.0 / max

		for i := 0; i < totalSamples; i++ {
			basePos := i * numChannels * bytesPerSample
			for ch := 0; ch < numChannels; ch++ {
				pos := basePos + ch*bytesPerSample
				sample := buffer[ch][i]
				// get max level for reporting
				absval = math.Abs(sample)
				if absval > localpeak {
					localpeak = absval
				}
				// Generate noise-shaped dither
				prevError := we.ditherState[ch]

				ditherNoise := (we.prng.Float64() + we.prng.Float64() - 1.0) * we.ditherScale
				dithered := sample + ditherNoise - prevError

				// Scale and clamp to 16-bit range
				scaled := math.Round(dithered * max)
				if scaled < min {
					scaled = min
				} else if scaled > max-1 {
					scaled = max - 1
				}

				quantized := scaled * invMax

				// Update error state
				error := dithered - quantized
				we.ditherState[ch] = error * we.noiseCoeff

				binary.LittleEndian.PutUint16(encoded[pos:], uint16(int16(scaled)))
			}
		}

	case we.FormatType == FormatPCM && we.BitDepth == 24:
		// 24 bit
		for i := 0; i < totalSamples; i++ {
			basePos := i * numChannels * bytesPerSample
			for ch := 0; ch < numChannels; ch++ {
				pos := basePos + ch*bytesPerSample
				sample := buffer[ch][i]
				// get max level for reporting
				absval = math.Abs(sample)
				if absval > localpeak {
					localpeak = absval
				}

				sample = math.Max(-1.0, math.Min(1.0, sample))
				//faster than rounding
				scaled := int32(sample*maxValue24Bit + 0.5)
				// Write 24-bit with proper masking
				scaledInt := int32(scaled)
				encoded[pos] = byte(scaledInt)
				encoded[pos+1] = byte(scaledInt >> 8)
				encoded[pos+2] = byte((scaledInt >> 16) & 0xFF) // Mask upper bits
			}
		}
	case we.FormatType == FormatPCM && we.BitDepth == 32:
		max := maxValue32Bit // 2^31 (not 2147483647!)
		for i := 0; i < totalSamples; i++ {
			basePos := i * numChannels * bytesPerSample
			for ch := 0; ch < numChannels; ch++ {
				pos := basePos + ch*bytesPerSample
				sample := buffer[ch][i]
				// get max level for reporting
				absval = math.Abs(sample)
				if absval > localpeak {
					localpeak = absval
				}

				sample = math.Max(-1.0, math.Min(1.0, sample))
				//faster than rounding
				scaled := int32(sample*max + 0.5)
				binary.LittleEndian.PutUint32(encoded[pos:], uint32(scaled))

			}
		}

	default:
		return nil, errors.New(fmt.Sprintf("unsupported format type %v and bit depth  %v", we.FormatType, we.BitDepth))
	}
	we.Peak = localpeak
	return encoded, nil
}
