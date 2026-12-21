// Package: github.com/Foxenfurter/foxAudioLib/gipsySpeed
// filename lead.go
//
// SqueezeDSP fork (0.1.72.46; its marks fixed 2026-12-17): Lead keeps the engine's output ahead of its reader (LMS, and
// so the player). Once it holds its high mark a write waits until the reader has taken it down to the low one, and the
// engine then refills it flat out: it works in refills and rests between them. Without a lead the reader draws the
// engine's work a block at a time, which runs slower (likely the cores' clocks; not measured), so it takes more CPU
// while playing and its speed reads low (ledger THE LEAD ONLY SERVED THE RUNS). Its high mark once grew with what the
// pipeline held, for the runs it was timed by (0.1.72.46 to 0.1.72.78), which went with the fill (ledger THE SPEED
// COUNTS THE WAIT FOR THE STREAM).
package gipsySpeed

import (
	"io"
	"sync"
)

const (
	LeadLow    = 1.0 // seconds of output a refill starts from
	LeadRefill = 2.0 // seconds of output a refill adds
)

// Lead: output to w, up to its high mark held ahead of w's reader. A write waits only once the mark is reached, until
// the reader has taken the output down to the low one. w's first error ends it: every write after returns it. For one
// writer.
type Lead struct {
	w         io.Writer
	low, high int // bytes

	mu     sync.Mutex
	cond   *sync.Cond
	queue  [][]byte
	held   int  // bytes queued
	full   bool // the high mark reached: writes wait until the low one
	closed bool
	err    error
	done   chan struct{}
}

// NewLead: a lead of output at bytesPerSecond, refilled from low seconds to low + refill.
func NewLead(w io.Writer, bytesPerSecond, low, refill float64) *Lead {
	l := &Lead{w: w, low: int(low * bytesPerSecond), high: int((low + refill) * bytesPerSecond), done: make(chan struct{})}
	l.cond = sync.NewCond(&l.mu)
	go l.drain()
	return l
}

// Write queues a copy of p, waiting first while the lead is full.
func (l *Lead) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	for l.full && l.err == nil {
		l.cond.Wait()
	}
	if l.err != nil {
		return 0, l.err
	}
	l.queue = append(l.queue, append([]byte(nil), p...))
	l.held += len(p)
	if l.held >= l.high {
		l.full = true
	}
	l.cond.Broadcast()
	return len(p), nil
}

// drain writes the queue to w as its reader takes it.
func (l *Lead) drain() {
	defer close(l.done)
	l.mu.Lock()
	defer l.mu.Unlock()
	for {
		for len(l.queue) == 0 && !l.closed {
			l.cond.Wait()
		}
		if len(l.queue) == 0 {
			return
		}
		b := l.queue[0]
		l.queue[0] = nil
		l.queue = l.queue[1:]
		l.mu.Unlock()
		_, err := l.w.Write(b)
		l.mu.Lock()
		l.held -= len(b)
		if err != nil {
			l.err = err
		}
		if l.full && (l.held <= l.low || l.err != nil) {
			l.full = false
		}
		l.cond.Broadcast()
		if l.err != nil {
			return
		}
	}
}

// Close: the output is over; waits until the reader has taken it all. w's error, if it had one.
func (l *Lead) Close() error {
	l.mu.Lock()
	l.closed = true
	l.cond.Broadcast()
	l.mu.Unlock()
	<-l.done
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.err
}
