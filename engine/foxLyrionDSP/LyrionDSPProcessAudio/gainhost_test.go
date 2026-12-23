package LyrionDSPProcessAudio

// Our tests: the engine asks LMS for ReplayGain at IPv4 loopback. Windows tries `localhost` as IPv6 first and takes
// about 2 s to fall back to IPv4, past the engine's 1 s wait, so every track there took the fixed gain.
//   cd engine/foxLyrionDSP && go test -run 'GainHost' ./LyrionDSPProcessAudio/

import (
	"bufio"
	"fmt"
	"io"
	"net"
	"net/http"
	"strconv"
	"testing"

	"github.com/Foxenfurter/foxLyrionDSP/LyrionDSPSettings"
)

func TestGainHostIsIPv4Loopback(t *testing.T) {
	ip := net.ParseIP(lmsGainHost)
	if ip == nil || ip.To4() == nil || !ip.IsLoopback() {
		t.Fatalf("lmsGainHost %q: want an IPv4 loopback address, not a name to resolve", lmsGainHost)
	}
}

// the whole request, against an LMS that listens on IPv4 loopback only: the track's own gain, not the fixed one
func TestGainHostRequestReachesIPv4LMS(t *testing.T) {
	ln, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ln.Close() })
	body := `{"id":1,"method":"slim.request","result":{"url":"file:///a/1.flac","track_gain":-7.02,"track_peak":0.5,"album_match":0}}`
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			if req, err := http.ReadRequest(bufio.NewReader(conn)); err == nil {
				io.Copy(io.Discard, req.Body)
				fmt.Fprintf(conn, "HTTP/1.0 200 OK\r\nContent-Type: application/json\r\nContent-Length: %d\r\n\r\n%s", len(body), body)
			}
			conn.Close()
		}
	}()

	ap := processor(t, 1, nil, "file:///a/1.flac")
	ap.gainCh = nil // no answer queued: StartGainRetrieval asks the stand-in LMS
	ap.AppSettings = &LyrionDSPSettings.AppSettings{LMSPort: strconv.Itoa(ln.Addr().(*net.TCPAddr).Port)}
	ap.Args.ClientID = "aa:bb:cc:dd:ee:ff"
	ap.StartGainRetrieval()
	ap.ResolveReplayGain()
	if ap.ReplayGain != -7.02 {
		t.Errorf("an LMS on IPv4 loopback: ReplayGain %.2f, want the track's -7.02 (the fixed gain is -6)", ap.ReplayGain)
	}
}
