package LyrionDSPSettings

import (
	"os"
	"testing"
)

// Our test: --replaygain, the track's gains as the plugin's Utils::_gainArg writes them. An empty field is none, 0 is a
// gain of 0 dB, "spotify" stands alone; without the option there are none; anything else is refused.
//
//	cd engine/foxLyrionDSP && go test -run 'GipsyGains' ./LyrionDSPSettings/
func TestGipsyGainsArg(t *testing.T) {
	saved := os.Args
	defer func() { os.Args = saved }()
	f := func(v float64) *float64 { return &v }
	same := func(a, b *float64) bool { return (a == nil) == (b == nil) && (a == nil || *a == *b) }
	for _, v := range []struct {
		arg  string
		want *GipsyGains // nil: refused
	}{
		{"--replaygain=-5:0.5:-6.76:0.985123456789012:1", &GipsyGains{TrackGain: f(-5), TrackPeak: f(0.5), AlbumGain: f(-6.76), AlbumPeak: f(0.985123456789012), AlbumMatch: true}},
		{"--replaygain=-5:0.5:-6.76:0.5:0", &GipsyGains{TrackGain: f(-5), TrackPeak: f(0.5), AlbumGain: f(-6.76), AlbumPeak: f(0.5)}},
		{"--replaygain=0::::0", &GipsyGains{TrackGain: f(0)}},
		{"--replaygain=::4.79::1", &GipsyGains{AlbumGain: f(4.79), AlbumMatch: true}},
		{"--replaygain=::::0", &GipsyGains{}},
		{"--replaygain=-5:1e-07:::0", &GipsyGains{TrackGain: f(-5), TrackPeak: f(1e-07)}},
		{"--replaygain=spotify", &GipsyGains{Spotify: true}},
		{"--replaygain=", nil},
		{"--replaygain=-5:0.5:-6.76:0.5", nil},
		{"--replaygain=-5:0.5:-6.76:0.5:1:1", nil},
		{"--replaygain=-5:0.5:-6.76:0.5:", nil},
		{"--replaygain=abc::::0", nil},
		{"--replaygain=nan::::0", nil},
		{"--replaygain=inf::::0", nil},
	} {
		os.Args = []string{"SqueezeDSP", "--Clientid=cd-ef-e3-a9-15-31", v.arg, "--formatout=WAV"}
		a, err := ReadArgs()
		if (err != nil) != (v.want == nil) {
			t.Errorf("%s: error %v, want refused %v", v.arg, err, v.want == nil)
			continue
		}
		if v.want == nil {
			continue
		}
		g := a.ReplayGain
		if g == nil || !same(g.TrackGain, v.want.TrackGain) || !same(g.TrackPeak, v.want.TrackPeak) || !same(g.AlbumGain, v.want.AlbumGain) ||
			!same(g.AlbumPeak, v.want.AlbumPeak) || g.AlbumMatch != v.want.AlbumMatch || g.Spotify != v.want.Spotify {
			t.Errorf("%s: read as %+v", v.arg, g)
		}
		if a.OutputFormat != "wav" {
			t.Errorf("%s: the argument after it lost (formatout %q)", v.arg, a.OutputFormat)
		}
	}
	os.Args = []string{"SqueezeDSP", "--Clientid=cd-ef-e3-a9-15-31"}
	if a, err := ReadArgs(); err != nil || a.ReplayGain != nil {
		t.Errorf("no --replaygain: want none, got %+v (%v)", a.ReplayGain, err)
	}
}
