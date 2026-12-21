package gipsySpeed

import (
	"bytes"
	"errors"
	"sync"
	"testing"
	"time"
)

// pipeReader: a reader that takes what it is let take (allow), at most per bytes a write, recording what it took.
type pipeReader struct {
	mu      sync.Mutex
	cond    *sync.Cond
	allowed int
	got     bytes.Buffer
	err     error
}

func newPipeReader() *pipeReader {
	p := &pipeReader{}
	p.cond = sync.NewCond(&p.mu)
	return p
}

func (p *pipeReader) allow(n int) {
	p.mu.Lock()
	p.allowed += n
	p.cond.Broadcast()
	p.mu.Unlock()
}

func (p *pipeReader) Write(b []byte) (int, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.err != nil {
		return 0, p.err
	}
	for p.allowed < len(b) {
		p.cond.Wait()
	}
	p.allowed -= len(b)
	p.got.Write(b)
	return len(b), nil
}

func (p *pipeReader) taken() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.got.Len()
}

// returned: whether done closes within d. The lead's tests time every write that must not wait, so a lead that waits
// where it must not fails them, never hangs them.
func returned(done chan struct{}, within time.Duration) bool {
	select {
	case <-done:
		return true
	case <-time.After(within):
		return false
	}
}

// The lead: every byte reaches the reader, in order, the writer's own buffer reused; a write never waits until the high
// mark (the low one and a refill) is held, then waits until the reader has taken it down to the low mark; Close waits
// until the reader has taken it all.
func TestLead(t *testing.T) {
	rd := newPipeReader()
	l := NewLead(rd, 100, 1, 2) // 100 bytes a second: refills from 100 to 300 bytes
	var want bytes.Buffer
	buf := make([]byte, 50)
	write := func(i int) chan struct{} { // the i'th write, in its own goroutine: closed once it has returned
		for k := range buf {
			buf[k] = byte(i*50 + k)
		}
		want.Write(buf)
		done := make(chan struct{})
		go func() {
			if n, err := l.Write(buf); n != 50 || err != nil {
				t.Errorf("write %d: %d, %v", i, n, err)
			}
			close(done)
		}()
		return done
	}
	for i := range 6 { // 300 bytes: the high mark, and nothing taken yet
		if !returned(write(i), 2*time.Second) {
			t.Fatalf("write %d waited before the high mark, %d bytes held", i, 50*i)
		}
	}
	if rd.taken() != 0 {
		t.Fatalf("the reader took %d bytes, let take none", rd.taken())
	}
	done := write(6) // waits until the reader has taken it down to 100 bytes
	if returned(done, 20*time.Millisecond) {
		t.Fatal("a write past the high mark did not wait")
	}
	rd.allow(150) // down to 150: still waiting
	if returned(done, 20*time.Millisecond) {
		t.Fatal("the write went on above the low mark")
	}
	rd.allow(50) // down to 100: it goes on
	if !returned(done, 2*time.Second) {
		t.Fatal("the write still waits at the low mark")
	}
	for i := 7; i < 10; i++ { // 150 to 300 bytes: the refill
		if !returned(write(i), 2*time.Second) {
			t.Fatalf("write %d waited within the refill", i)
		}
	}
	rd.allow(1 << 20)
	if err := l.Close(); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(rd.got.Bytes(), want.Bytes()) {
		t.Fatalf("the reader took %d bytes, not the %d written, in order", rd.got.Len(), want.Len())
	}
}

// A write error on the output ends the lead: a waiting write returns it, as does every write after and Close.
func TestLeadWriteError(t *testing.T) {
	rd := newPipeReader()
	l := NewLead(rd, 100, 1, 1)
	for i := range 4 { // 200 bytes: full
		done := make(chan struct{})
		go func() { l.Write(make([]byte, 50)); close(done) }()
		if !returned(done, 2*time.Second) {
			t.Fatalf("write %d waited before the high mark", i)
		}
	}
	errc := make(chan error, 1)
	go func() {
		_, err := l.Write(make([]byte, 50))
		errc <- err
	}()
	time.Sleep(20 * time.Millisecond)
	broken := errors.New("broken pipe")
	rd.mu.Lock()
	rd.err = broken
	rd.mu.Unlock()
	rd.allow(1 << 20)
	if err := <-errc; !errors.Is(err, broken) {
		t.Fatalf("the waiting write returned %v, want the output's error", err)
	}
	if _, err := l.Write(make([]byte, 1)); !errors.Is(err, broken) {
		t.Fatalf("a later write returned %v", err)
	}
	if err := l.Close(); !errors.Is(err, broken) {
		t.Fatalf("Close returned %v", err)
	}
}
