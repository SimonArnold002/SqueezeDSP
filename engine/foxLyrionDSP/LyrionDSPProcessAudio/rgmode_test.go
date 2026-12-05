package LyrionDSPProcessAudio

// Our tests (0.1.72.73, Simon 2026-12-04: "the engine gets the replay gain from LMS use the same method it does and run
// off that"; "only use fixed gain where no replaygain data is available"): each mode as LMS's (Slim::Player::ReplayGain::
// fetchGainMode). Smart: the album's gain when the album has one and the track is in album order beside a neighbour in the
// queue (album_match), else the track's gain, else the fixed gain. Album only: the album's gain whatever the neighbours,
// else the track's, else the fixed gain. Track only: the track's, else the fixed gain. Nothing remembered from the last
// stream changes the pick, the same track again included (0.1.72.74, Simon 2026-12-05: "I was under the impression we had
// ditched menory as using LMS model"; the previous_track file is gone).
//   cd engine/foxLyrionDSP && go test -run 'RGMode' ./LyrionDSPProcessAudio/

import (
	"math"
	"testing"

	"github.com/Foxenfurter/foxLyrionDSP/LyrionClient"
)

func TestRGModeLMSRule(t *testing.T) {
	type rg = LyrionClient.TrackGainResult
	url := "file:///a/9.flac"
	cases := []struct {
		name  string
		modes []int
		d     rg
		want  float64
	}{
		// LMS's Smart, both ways
		{"album gain, in album order: the album's", []int{2, 3, 0},
			rg{URL: url, TrackGain: f(-5), TrackPeak: f(0.5), AlbumGain: f(-6.76), AlbumPeak: f(0.5), AlbumMatch: true}, -6.76},
		{"Smart, album gain, not in album order (shuffle, a playlist): the track's", []int{3, 0},
			rg{URL: url, TrackGain: f(-5), TrackPeak: f(0.5), AlbumGain: f(-6.76), AlbumPeak: f(0.5)}, -5},
		{"Smart, album gain, not in order, no track gain: the fixed gain", []int{3, 0},
			rg{URL: url, AlbumGain: f(-6.76), AlbumPeak: f(0.5)}, -6},
		// LMS's Album mode
		{"Album only, album gain, not in album order: the album's", []int{2},
			rg{URL: url, TrackGain: f(-5), TrackPeak: f(0.5), AlbumGain: f(-6.76), AlbumPeak: f(0.5)}, -6.76},
		{"Album only, album gain, no track gain: the album's", []int{2},
			rg{URL: url, AlbumGain: f(-6.76), AlbumPeak: f(0.5)}, -6.76},
		{"album gain, in order, no track gain: the album's", []int{2, 3, 0},
			rg{URL: url, AlbumGain: f(-6.76), AlbumPeak: f(0.5), AlbumMatch: true}, -6.76},
		// the fixed gain only where there is no gain to use
		{"no album gain: the track's", []int{2, 3, 0},
			rg{URL: url, TrackGain: f(-5), TrackPeak: f(0.5)}, -5},
		{"no album gain but album_match said: the track's", []int{2, 3, 0},
			rg{URL: url, TrackGain: f(-5), TrackPeak: f(0.5), AlbumMatch: true}, -5},
		{"no gain at all: the fixed gain", []int{1, 2, 3, 0}, rg{URL: url}, -6},
		{"a track gain of 0 is a gain, not none", []int{1, 2, 3, 0}, rg{URL: url, TrackGain: f(0), TrackPeak: f(0.5)}, 0},
		{"an album gain of 0 in album order is a gain", []int{2, 3},
			rg{URL: url, TrackGain: f(-5), AlbumGain: f(0), AlbumMatch: true}, 0},
		// Track only: unchanged
		{"track only: the track's whatever the album", []int{1},
			rg{URL: url, TrackGain: f(-5), AlbumGain: f(-6.76), AlbumMatch: true}, -5},
		{"track only, no track gain: the fixed gain", []int{1}, rg{URL: url, AlbumGain: f(-6.76), AlbumMatch: true}, -6},
		// the peak cap still follows the gain picked
		{"album +4.79 in order: capped by the album peak", []int{2, 3},
			rg{URL: url, TrackGain: f(0.4), TrackPeak: f(0.5), AlbumGain: f(4.79), AlbumPeak: f(0.851105), AlbumMatch: true},
			-20 * math.Log10(0.851105)},
		{"Smart, track +9 not in order: capped by the track peak", []int{3},
			rg{URL: url, TrackGain: f(9), TrackPeak: f(0.5), AlbumGain: f(4.79), AlbumPeak: f(0.851105)},
			-20 * math.Log10(0.5)},
		{"Album only, album +4.79 not in order: capped by the album peak", []int{2},
			rg{URL: url, TrackGain: f(9), TrackPeak: f(0.5), AlbumGain: f(4.79), AlbumPeak: f(0.851105)},
			-20 * math.Log10(0.851105)},
	}
	for _, c := range cases {
		for _, m := range c.modes {
			d := c.d
			ap := processor(t, m, &d, url)
			ap.ResolveReplayGain()
			if math.Abs(ap.ReplayGain-c.want) > 1e-9 {
				t.Errorf("mode %d, %s: %.4f, want %.4f", m, c.name, ap.ReplayGain, c.want)
			}
		}
	}
}

// Finding 3 (2026-12-04): the album's last track after a skip took its track gain, the old Smart having lost the
// previous track's album gain with the residual. LMS's test sees the queue's previous track, so album_match holds.
func TestRGModeNoMemory(t *testing.T) {
	last := LyrionClient.TrackGainResult{URL: "file:///a/9.flac", TrackGain: f(-3), TrackPeak: f(0.5),
		AlbumGain: f(-6.76), AlbumPeak: f(0.5), AlbumMatch: true} // the last track: no next on the album
	for _, m := range []int{2, 3} {
		d := last
		ap := processor(t, m, &d, d.URL) // a fresh engine: nothing loaded from a residual
		ap.ResolveReplayGain()
		if ap.ReplayGain != -6.76 {
			t.Errorf("mode %d, the album's last track after a skip: %.4f, want the album's -6.76", m, ap.ReplayGain)
		}
	}
	// the same track again (a seek restarts the stream) picks from LMS's answer, as any track: the answer changed, the
	// gain follows it (the old engine kept its last gain)
	d := last
	ap := processor(t, 3, &d, d.URL)
	ap.ResolveReplayGain()
	d = last
	d.AlbumMatch = false
	ap.gainCh = make(chan *LyrionClient.TrackGainResult, 1)
	ap.gainCh <- &d
	ap.ResolveReplayGain()
	if ap.ReplayGain != -3 {
		t.Errorf("the same track again, now out of album order: %.4f, want its track gain -3", ap.ReplayGain)
	}
	// controls: no answer, and Spotify, as before
	ap = processor(t, 3, nil, "file:///a/9.flac")
	ap.ResolveReplayGain()
	if ap.ReplayGain != -6 {
		t.Errorf("control, no answer from LMS: %.4f, want the fixed -6", ap.ReplayGain)
	}
	ap = processor(t, 3, &LyrionClient.TrackGainResult{URL: "spotify://track:1", TrackGain: f(-9), AlbumGain: f(-8),
		AlbumMatch: true}, "spotify://track:1")
	ap.ResolveReplayGain()
	if ap.ReplayGain != -4 {
		t.Errorf("control, Spotify: %.4f, want its fixed -4", ap.ReplayGain)
	}
}
