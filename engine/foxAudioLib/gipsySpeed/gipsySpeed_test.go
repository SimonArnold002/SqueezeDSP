package gipsySpeed

import (
	"sync"
	"testing"
	"time"
)

func TestMeterFigures(t *testing.T) {
	m := &Meter{Name: "x", Rate: 1000}
	m.Add(1500, 300*time.Millisecond)
	m.Add(500, 200*time.Millisecond)
	if a, b := m.Figures(); a != 2 || b != 0.5 {
		t.Fatalf("2000 frames at 1000 a second in 0.5 s: audio %v busy %v", a, b)
	}
	var nilM *Meter
	nilM.Add(10, time.Second) // counts nothing, no panic
	if a, b := nilM.Figures(); a != 0 || b != 0 {
		t.Fatalf("a nil meter: %v %v", a, b)
	}
	if a, b := (&Meter{}).Figures(); a != 0 || b != 0 {
		t.Fatalf("no rate: %v %v", a, b)
	}
}

// Work (2026-12-16): the stages' stretches joined. One inside another, or over several told before it, counts once; a wait
// between two not at all; a stage that only passes its input along nothing. The latest alone are kept, however long the stream.
func TestWork(t *testing.T) {
	w := &Work{}
	m := &Meter{Rate: 1000, Work: w}
	for _, s := range []struct {
		wait, work time.Duration
		want       float64
		what       string
	}{
		{0, 5 * time.Second, 5, "one stretch"},
		{0, 2 * time.Second, 5, "one inside it"},
		{0, 8 * time.Second, 8, "one over both"},
		{400 * time.Millisecond, 50 * time.Millisecond, 8.05, "one after a wait"},
		{0, 200 * time.Millisecond, 8.2, "one over that and part of the wait"},
		{0, 0, 8.2, "no work"},
	} {
		time.Sleep(s.wait)
		m.Add(1, s.work)
		if got := w.Seconds(); got < s.want-0.001 || got > s.want+0.1 {
			t.Fatalf("%s: %.3f s worked, want %v", s.what, got, s.want)
		}
	}
	for range 1000 {
		time.Sleep(time.Microsecond)
		m.Add(1, time.Nanosecond)
	}
	if n := len(w.spans); n < 200 || n > 257 {
		t.Fatalf("%d stretches kept after a thousand more, want the last 257 at most", n)
	}
	// one stretch over more than the kept ones (review 2026-12-20): the time let go of counts once, never twice, so the
	// time worked is never more than the time that has passed
	w2 := &Work{}
	t0 := time.Now()
	for range 300 {
		time.Sleep(2 * time.Millisecond)
		w2.did(time.Millisecond)
	}
	w2.did(time.Since(t0))
	if got, passed := w2.Seconds(), time.Since(t0).Seconds(); got > passed+0.001 || got < passed*0.8 {
		t.Fatalf("a stretch over 300 shorter ones: %.3f s worked in %.3f s", got, passed)
	}
	var none *Work
	none.did(time.Second)
	if none.Seconds() != 0 {
		t.Fatal("a nil Work counted")
	}
}

func TestMeterConcurrent(t *testing.T) {
	m := &Meter{Rate: 100}
	var wg sync.WaitGroup
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for range 1000 {
				m.Add(1, time.Millisecond)
				m.Figures()
			}
		}()
	}
	wg.Wait()
	if a, b := m.Figures(); a != 80 || b != 8 {
		t.Fatalf("8000 adds: audio %v busy %v", a, b)
	}
}

func TestSlowest(t *testing.T) {
	dec := &Meter{Name: "decoder", Rate: 1000}
	conv := &Meter{Name: "convolver 1", Rate: 1000}
	enc := &Meter{Name: "encoder", Rate: 1000}
	dec.Add(10000, 100*time.Millisecond) // 100x
	conv.Add(8000, 2*time.Second)        // 4x: the slowest
	if _, _, _, ok := Slowest(dec, conv, enc); ok {
		t.Fatal("a stage that has counted nothing yet could be the slow one: no figure")
	}
	enc.Add(6000, time.Second) // 6x
	name, a, b, ok := Slowest(dec, conv, enc)
	if !ok || name != "convolver 1" || a != 8 || b != 2 {
		t.Fatalf("the slowest is the convolver, 8 s of audio in 2 s: %q %v %v %v", name, a, b, ok)
	}
	// a stage that only passes its input along (no work) is never the slowest
	pass := &Meter{Name: "pass", Rate: 1000}
	pass.Add(9000, 0)
	if name, _, _, _ := Slowest(pass, dec, conv, enc); name != "convolver 1" {
		t.Fatalf("a stage with no work taken as the slowest: %q", name)
	}
	if _, _, _, ok := Slowest(pass); ok {
		t.Fatal("no work counted anywhere: no figure")
	}
	// a nil meter (a stage the route does not have) is left out
	if name, _, _, ok := Slowest(nil, enc, nil); !ok || name != "encoder" {
		t.Fatalf("nil meters: %q %v", name, ok)
	}
	if _, _, _, ok := Slowest(); ok {
		t.Fatal("no meters: no figure")
	}
}
