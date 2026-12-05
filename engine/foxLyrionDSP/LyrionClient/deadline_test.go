package LyrionClient

// Our tests (0.1.72.74, Simon 2026-12-05: "The metadata should not be passed if its not gone to the engine. It needs a
// guard for that surely"): GetCurrentTrackGain sends the time the engine stops waiting (deadline:<Unix ms>), so the plugin
// shows now playing's gain only for an answer the engine took; none without a deadline. An answer from an older plugin
// (album_id, next_* keys) still reads.
//   cd engine/foxLyrionDSP && go test -run 'Deadline|OlderAnswer' ./LyrionClient/

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"strconv"
	"testing"
	"time"
)

// one LMS answer per connection: the command the engine sent, then body
func mockLMS(t *testing.T, body string) (port int, got chan []interface{}) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ln.Close() })
	got = make(chan []interface{}, 4)
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			req, err := http.ReadRequest(bufio.NewReader(conn))
			if err == nil {
				b, _ := io.ReadAll(req.Body)
				var r struct {
					Params []json.RawMessage `json:"params"`
				}
				var cmd []interface{}
				if json.Unmarshal(b, &r) == nil && len(r.Params) == 2 {
					json.Unmarshal(r.Params[1], &cmd)
				}
				got <- cmd
				fmt.Fprintf(conn, "HTTP/1.0 200 OK\r\nContent-Type: application/json\r\nContent-Length: %d\r\n\r\n%s", len(body), body)
			}
			conn.Close()
		}
	}()
	return ln.Addr().(*net.TCPAddr).Port, got
}

func TestTrackGainDeadline(t *testing.T) {
	port, got := mockLMS(t, `{"id":1,"result":{"url":"file:///a/1.flac","track_gain":-5,"album_match":1}}`)
	c := New("127.0.0.1", port)

	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	dl, _ := ctx.Deadline()
	r, err := c.GetCurrentTrackGain(ctx, "aa:bb:cc:dd:ee:ff")
	if err != nil || r == nil || r.TrackGain == nil || *r.TrackGain != -5 || !r.AlbumMatch {
		t.Fatalf("the answer: %+v, %v", r, err)
	}
	cmd := <-got
	if len(cmd) != 2 || cmd[0] != "squeezedsp.trackgain" {
		t.Fatalf("the command: %v, want squeezedsp.trackgain deadline:<ms>", cmd)
	}
	s, _ := cmd[1].(string)
	if s != "deadline:"+strconv.FormatInt(dl.UnixMilli(), 10) {
		t.Errorf("the deadline sent: %q, want deadline:%d (the context's, in Unix ms)", s, dl.UnixMilli())
	}

	// control: no deadline on the context, none sent
	if _, err := c.GetCurrentTrackGain(context.Background(), "aa:bb:cc:dd:ee:ff"); err != nil {
		t.Fatal(err)
	}
	if cmd := <-got; len(cmd) != 1 || cmd[0] != "squeezedsp.trackgain" {
		t.Errorf("without a deadline: %v, want the bare command", cmd)
	}
}

func TestTrackGainOlderAnswer(t *testing.T) {
	port, _ := mockLMS(t, `{"id":1,"result":{"url":"file:///a/1.flac","track_gain":"-5.5","album_gain":-7,"album_id":"local:album:1",`+
		`"next_url":"file:///a/2.flac","next_album_gain":-7,"next_album_id":"local:album:1","album_match":1}}`)
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	r, err := New("127.0.0.1", port).GetCurrentTrackGain(ctx, "aa:bb:cc:dd:ee:ff")
	if err != nil || r.TrackGain == nil || *r.TrackGain != -5.5 || r.AlbumGain == nil || *r.AlbumGain != -7 || !r.AlbumMatch {
		t.Errorf("an older plugin's answer: %+v, %v", r, err)
	}
}
