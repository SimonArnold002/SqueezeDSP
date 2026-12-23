package LyrionDSPSettings

import (
	"fmt"
	"math"
	"strconv"
	"strings"
)

// GipsyGains is a track's ReplayGain as LMS has it. The plugin puts it on the engine's command line (--replaygain) as
// the stream starts, so the engine never asks LMS: on Windows LMS can be waiting for the engine's first output, and
// neither would go on.
type GipsyGains struct {
	TrackGain  *float64 // dB; nil: none
	TrackPeak  *float64 // a fraction of full scale; nil: none
	AlbumGain  *float64
	AlbumPeak  *float64
	AlbumMatch bool // the track plays in album order, beside a neighbour in the queue
	Spotify    bool // a Spotify track, already levelled: the player's Spotify gain applies
}

// parseGipsyGains reads --replaygain's value: "spotify", or track gain, track peak, album gain, album peak and album
// match with colons between, an empty gain or peak for none.
func parseGipsyGains(value string) (*GipsyGains, error) {
	if value == "spotify" {
		return &GipsyGains{Spotify: true}, nil
	}
	f := strings.Split(value, ":")
	if len(f) != 5 {
		return nil, fmt.Errorf("%q: want track:trackpeak:album:albumpeak:match", value)
	}
	if f[4] != "0" && f[4] != "1" {
		return nil, fmt.Errorf("%q: match must be 0 or 1", value)
	}
	g := &GipsyGains{AlbumMatch: f[4] == "1"}
	for i, to := range []**float64{&g.TrackGain, &g.TrackPeak, &g.AlbumGain, &g.AlbumPeak} {
		if f[i] == "" {
			continue
		}
		v, err := strconv.ParseFloat(f[i], 64)
		if err != nil || math.IsNaN(v) || math.IsInf(v, 0) {
			return nil, fmt.Errorf("%q: not a number: %q", value, f[i])
		}
		*to = &v
	}
	return g, nil
}
