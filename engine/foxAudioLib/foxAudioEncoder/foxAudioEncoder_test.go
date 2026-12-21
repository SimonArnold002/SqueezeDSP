package foxAudioEncoder_test

import (
	"bytes"
	"fmt"
	"math/rand"
	"os"
	"path/filepath"
	"testing"

	"github.com/Foxenfurter/foxAudioLib/foxAudioEncoder" // Import your package
	"github.com/Foxenfurter/foxAudioLib/foxAudioEncoder/foxWavEncoder"
)

// SqueezeDSP fork, 2026-12-19: Fox's test encoded each block in a goroutine of its own, all at once onto one file
// writer. bufio.Writer is not safe for that: two flushes together ran past its 4096-byte buffer ("slice bounds out of
// range [:8192] with capacity 4096") about one run in three, and the blocks reached the file in any order. It checked
// nothing, and wrote NewFunkyTest.wav into this folder. Now as the engine does it (EncodeSamplesChannel): the samples
// made in a goroutine, encoded in order in one loop, the file in the test's own folder, then read back.
func TestEncoderAsyncBardNew(t *testing.T) {
	// Encoder configuration
	path := filepath.Join(t.TempDir(), "NewFunkyTest.wav")
	myEncoder := foxAudioEncoder.AudioEncoder{
		Type:        "Wav",
		SampleRate:  44100,
		BitDepth:    16, // Adjust as needed
		NumChannels: 2,
		Size:        int64(44100 * 5), // Size for a 5-second file (adjust as needed)
		Filename:    path,
	}
	fmt.Println("Test: Creating new Encoder...")
	// Create encoder
	if err := myEncoder.Initialise(); err != nil {
		t.Fatalf("Initialise: %v", err)
	}
	// Number of samples each buffer should hold will actually be numChannels * BufferSize
	BufferSize := 1024
	// Create a channel for sample communication
	samplesChan := make(chan [][]float64)
	// Start sample generation asynchronously
	fmt.Println("Test: Start sample generation asynchronously...")
	go func() {
		numChannels := myEncoder.NumChannels
		numSamplesPerCall := BufferSize // Adjust as needed
		dataSize := myEncoder.Size

		for dataSize > 0 {
			samples := generateSamples(numSamplesPerCall, numChannels)
			samplesChan <- samples

			dataSize -= int64(numSamplesPerCall * numChannels * 4) // Assuming 4 bytes per sample
		}

		close(samplesChan) // Signal completion
	}()

	// Encode and write samples as they arrive, one block after another
	var blocks [][][]float64
	for samples := range samplesChan {
		blocks = append(blocks, samples)
		if err := myEncoder.EncodeData(samples); err != nil {
			for range samplesChan { // let the generator finish
			}
			t.Fatalf("EncodeData, block %d: %v", len(blocks)-1, err)
		}
	}
	if err := myEncoder.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}

	// the file: the header, then every block whole and in order, as a WAV encoder of its own makes them (its dither's
	// seed fixed, so the same bytes)
	ref := &foxWavEncoder.FoxEncoder{SampleRate: 44100, BitDepth: 16, NumChannels: 2, Size: myEncoder.Size}
	want, err := ref.EncodeHeader()
	if err != nil {
		t.Fatalf("EncodeHeader: %v", err)
	}
	for i, b := range blocks {
		data, err := ref.EncodeData(b)
		if err != nil {
			t.Fatalf("reference EncodeData, block %d: %v", i, err)
		}
		want = append(want, data...)
	}
	got, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read back: %v", err)
	}
	if len(blocks) != 27 {
		t.Errorf("%d blocks, want 27 (5 s at 8192 bytes a block)", len(blocks))
	}
	if len(got) != 44+27*BufferSize*2*2 {
		t.Errorf("file: %d bytes, want %d (the 44-byte header and 27 blocks)", len(got), 44+27*BufferSize*2*2)
	}
	if !bytes.Equal(got, want) {
		at := 0
		for at < len(got) && at < len(want) && got[at] == want[at] {
			at++
		}
		t.Errorf("file differs from the header and blocks in order, first at byte %d", at)
	}
}

func TestMain(m *testing.M) {
	// Run tests
	fmt.Println("Running Encoder  Test:")
	exitCode := m.Run()

	// Exit with the test result code
	os.Exit(exitCode)
}

func generateSamples(numSamples int, numChannels int) [][]float64 {
	samples := make([][]float64, numChannels) // Create numChannels slices for samples
	for i := 0; i < numChannels; i++ {
		samples[i] = make([]float64, numSamples) // Allocate space for numSamples in each channel
	}

	for i := 0; i < numSamples; i++ {
		for j := 0; j < numChannels; j++ {
			samples[j][i] = rand.Float64()*2 - 1 // Generate sample for each channel
		}
	}
	return samples
}
