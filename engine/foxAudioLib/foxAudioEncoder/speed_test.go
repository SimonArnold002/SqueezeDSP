package foxAudioEncoder

import (
	"io"
	"os"
	"testing"
	"time"

	"github.com/Foxenfurter/foxAudioLib/gipsySpeed"
)

// encodeToPipe encodes frames of silence (PCM, 24-bit stereo at 1 kHz) in the blocks given, stdout a pipe whose reader
// starts after delay; the meter's figures and the wall time taken.
func encodeToPipe(t *testing.T, delay time.Duration, blocks ...int) (audio, busy, wall float64) {
	t.Helper()
	r, w, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	old := os.Stdout
	os.Stdout = w
	defer func() { os.Stdout = old }()
	drained := make(chan struct{})
	go func() {
		time.Sleep(delay)
		io.Copy(io.Discard, r)
		close(drained)
	}()
	e := &AudioEncoder{Type: "PCM", SampleRate: 1000, BitDepth: 24, NumChannels: 2, Meter: &gipsySpeed.Meter{Name: "encoder", Rate: 1000}}
	if err := e.Initialise(); err != nil {
		t.Fatal(err)
	}
	in := make(chan [][]float64, len(blocks))
	for _, n := range blocks {
		in <- [][]float64{make([]float64, n), make([]float64, n)}
	}
	close(in)
	t0 := time.Now()
	if err := e.EncodeSamplesChannel(in); err != nil {
		t.Fatal(err)
	}
	wall = time.Since(t0).Seconds()
	w.Close()
	<-drained
	audio, busy = e.Meter.Figures()
	return audio, busy, wall
}

// The meter counts the encoding, not the writes the reader holds back: 1.2 MB of PCM, more than a pipe holds, its
// reader asleep for 300 ms, takes that long while the encoding itself takes a few ms.
func TestMeterLeavesOutWrites(t *testing.T) {
	audio, busy, wall := encodeToPipe(t, 300*time.Millisecond, 100000, 100000)
	if audio != 200 || wall < 0.29 || busy <= 0 || busy > 0.1 {
		t.Fatalf("audio %.3f s, busy %.3f s over %.3f s: the wait for the reader should not count", audio, busy, wall)
	}
}

// The meter's audio is every frame the encoder was handed, the batches and the last part flushed at the end: 2500
// frames (one 1365-frame batch, then the rest) at 1 kHz read back as 2.5 s.
func TestMeterCountsEveryFrame(t *testing.T) {
	if audio, busy, _ := encodeToPipe(t, 0, 700, 900, 900); audio != 2.5 || busy <= 0 {
		t.Fatalf("audio %.3f s, busy %.6f s: want every frame handed over, 2.5 s, and some work", audio, busy)
	}
}
