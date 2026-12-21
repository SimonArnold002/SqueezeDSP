// Package: github.com/Foxenfurter/foxAudioLib/gipsySpeed
// filename gipsySpeed.go
//
// SqueezeDSP fork: the engine's own speed for the SqueezeDSP page.
//
// Work: the engine's speed is the audio it made over the time some stage was at work. It waits for its input, which LMS
// hands over only as the player needs it, and for the player to take its output, and neither wait is its own. Timing
// its output, as it did before (the fill at a stream's start, the runs while it played), counted the wait for a stream
// as the engine's (ledger THE SPEED COUNTS THE WAIT FOR THE STREAM).
//
// Meter: each stage (the decoder, the upsampler, each channel's convolver, the merger, the encoder) counts the audio it
// hands on and the time of its own arithmetic, its waits left out, and tells that time to the engine's Work. Their
// slowest names the busiest stage; its own figure is an upper bound on the engine's speed, not the speed, as the stages
// work at once on several cores (ledger THE PAGE'S SPEED WAS PER CPU-SECOND).
package gipsySpeed

import (
	"sync"
	"sync/atomic"
	"time"
)

// Meter is one stage's count: the frames it has handed on, at Rate frames a second, and the time it worked on
// them. Safe to read from another goroutine while the stage runs. A nil *Meter counts nothing, so a stage
// without one runs as before.
type Meter struct {
	Name   string
	Rate   int
	frames atomic.Int64
	busy   atomic.Int64 // ns
	Work   *Work        // the engine's, which its own joins; nil: none
}

// Add counts frames handed on and d of work, which joins Work. A stage that only passes its input along adds its
// frames with no work: it has counted, and it is never the slowest.
func (m *Meter) Add(frames int, d time.Duration) {
	if m == nil {
		return
	}
	m.frames.Add(int64(frames))
	m.busy.Add(int64(d))
	m.Work.did(d)
}

// Work is the time the engine works: its stages' stretches of work (Meter.Add) joined, so two at work at once count once
// and the time none works, the wait for a stream's next bytes or for the player, not at all. A nil *Work counts nothing.
type Work struct {
	mu    sync.Mutex
	spans [][2]time.Time // the latest stretches, apart from each other: one told later can cover them
	busy  time.Duration
	// floor: where the newest stretch let go of ended. Its time, and every older one's, is in busy already, so a stretch
	// told later counts only from here (review 2026-12-20: one reaching back over stretches let go of counted them twice)
	floor time.Time
}

// did: a stretch of work of d, over now.
func (w *Work) did(d time.Duration) {
	if w == nil || d <= 0 {
		return
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	to := time.Now()
	from := to.Add(-d)
	if from.Before(w.floor) {
		from = w.floor
	}
	n := len(w.spans)
	for ; n > 0 && w.spans[n-1][1].After(from); n-- {
		w.busy -= w.spans[n-1][1].Sub(w.spans[n-1][0])
		if w.spans[n-1][0].Before(from) {
			from = w.spans[n-1][0]
		}
	}
	keep := max(0, n-256)
	if keep > 0 {
		w.floor = w.spans[keep-1][1]
	}
	w.spans = append(w.spans[keep:n], [2]time.Time{from, to})
	w.busy += to.Sub(from)
}

// Seconds: the time worked so far.
func (w *Work) Seconds() float64 {
	if w == nil {
		return 0
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.busy.Seconds()
}

// Figures: the audio handed on (seconds) and the time worked (seconds).
func (m *Meter) Figures() (audio, busy float64) {
	if m == nil || m.Rate <= 0 {
		return 0, 0
	}
	return float64(m.frames.Load()) / float64(m.Rate), time.Duration(m.busy.Load()).Seconds()
}

// Slowest: the stage whose own work runs fewest times real time (the busiest), its name and figures. Not ok until
// every meter has counted some audio (a stage not yet started could be the busiest) and one of them some work.
func Slowest(ms ...*Meter) (name string, audio, busy float64, ok bool) {
	best := 0.0
	for _, m := range ms {
		if m == nil {
			continue
		}
		a, b := m.Figures()
		if a <= 0 {
			return "", 0, 0, false
		}
		if b <= 0 {
			continue
		}
		if s := a / b; !ok || s < best {
			name, audio, busy, best, ok = m.Name, a, b, s, true
		}
	}
	return name, audio, busy, ok
}
