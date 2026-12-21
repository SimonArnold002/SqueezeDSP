package foxWavEncoder_test

import (
	"fmt"
	"math"
	"reflect"
	"testing"

	foxWavEncoder "github.com/Foxenfurter/foxAudioLib/foxAudioEncoder/foxWavEncoder"
)

func TestFoxWAVEncoder(t *testing.T) {
	// Create a FoxWAVEncoder instance for testing
	encoder := &foxWavEncoder.FoxEncoder{
		SampleRate:  44100,
		BitDepth:    16,
		NumChannels: 2,
		Size:        0,
	}

	// Test EncodeWavHeader
	headerResult, errH := encoder.EncodeHeader()
	if errH != nil {
		t.Fatalf("EncodeWavHeader failed with error: %v", errH)
	}
	fmt.Println("Header Byte array:", headerResult)

	// Create a sample buffer with 2 channels, sampled at 44.1 kHz
	sampleRate := float64(encoder.SampleRate)
	durationSeconds := 3
	numChannels := encoder.NumChannels
	numSamples := int(sampleRate) * durationSeconds
	numSamples = 2
	buffer := make([][]float64, numChannels)
	for i := range buffer {
		buffer[i] = make([]float64, numSamples)
	}

	// Generate a simple sine wave for each channel
	frequency1 := 440.0 // 440 Hz
	frequency2 := 880.0 // 880 Hz

	for t := 0; t < numSamples; t++ {
		buffer[0][t] = 0.5 * math.Sin(2.0*math.Pi*frequency1*float64(t)/sampleRate)
		buffer[1][t] = 0.5 * math.Sin(2.0*math.Pi*frequency2*float64(t)/sampleRate)
	}

	// The expected PCM data for 16-bit, little-endian (SqueezeDSP fork, 2026-12-19: the bytes Fox's test held, 0 12434
	// 0 -15068 one channel after the other, were no sine at these rates, so it failed every run). WAV interleaves the
	// channels, one frame at a time: L0 R0 L1 R1. The true values, 0.5 sin(2 pi f n / 44100) x 32767, are 0 0 1026.2
	// 2049.9; the dither (its seed fixed, 12, so the same bytes every run) moves each by a step or so
	expectedPCMData := []byte{
		0x00, 0x00, // L0: 0
		0xFF, 0xFF, // R0: -1 (0, dithered)
		0x03, 0x04, // L1: 1027 (440 Hz)
		0x01, 0x08, // R1: 2049 (880 Hz)
	}

	// Convert the buffer to 16-bit PCM data
	pcmData, err := encoder.EncodeData(buffer)

	if err != nil {
		t.Fatalf("Error converting to PCM: %v", err)
	}
	// Compare the result with the expected PCM data

	fmt.Println("Expected Byte array: ", expectedPCMData)
	fmt.Println("Actual Byte array: ", pcmData)

	if !reflect.DeepEqual(pcmData, expectedPCMData) {
		t.Errorf("PCM data does not match the expected result.")
	}

	// each sample within 2 steps of its true value, read frame by frame, so a change of layout, scale or dither fails
	// here whatever the pinned bytes above say
	if len(pcmData) != numSamples*numChannels*2 {
		t.Fatalf("PCM data: %d bytes, want %d", len(pcmData), numSamples*numChannels*2)
	}
	for n := 0; n < numSamples; n++ {
		for ch := 0; ch < numChannels; ch++ {
			pos := (n*numChannels + ch) * 2
			got := float64(int16(uint16(pcmData[pos]) | uint16(pcmData[pos+1])<<8))
			want := buffer[ch][n] * 32767
			if math.Abs(got-want) > 2 {
				t.Errorf("frame %d channel %d: %v, want %.1f within 2 steps", n, ch, got, want)
			}
		}
	}

	// Print some information

	// Test EncodeWavData
	// Create a buffer of test samples
}
