package Plugins::SqueezeDSP::Utils;
use strict;
use File::Spec::Functions qw(:ALL);
use File::Copy;
use JSON::XS;

use Slim::Player::Source;
use Slim::Player::Playlist;
use Slim::Player::ProtocolHandlers;
use Slim::Schema;
use Slim::Player::ReplayGain;
use Slim::Utils::Timers;
use Time::HiRes ();
use B ();
# Access Plugin's variables


my $thisapp = $Plugins::SqueezeDSP::Plugin::thisapp;

sub debug {
    my $txt = shift;
    $Plugins::SqueezeDSP::Plugin::log->info($thisapp . ": " . $txt . "\n");
}

# A failure a repeated request meets again (a player's settings file or the engine's log not there yet, at each of the
# page's re-reads) logged once while it lasts, and again only once it has cleared (Simon 2026-12-18: "we should not be
# logging consistently the same error"): debugOnce( key, text ) logs the text when it differs from the last for that key;
# debugOnce( key ) marks it cleared
my %ONCE;
sub debugOnce {
    my ( $key, $txt ) = @_;
    if ( !defined $txt ) { delete $ONCE{$key}; return }
    return if defined $ONCE{$key} && $ONCE{$key} eq $txt;
    $ONCE{$key} = $txt;
    debug($txt);
}

sub oops {
    my ($client, $desc, $message) = @_;
    $Plugins::SqueezeDSP::Plugin::log->warn("oops: " . $desc . ' - ' . $message);
}

sub fatal {
    my ($client, $desc, $message) = @_;
    $Plugins::SqueezeDSP::Plugin::log->error("fatal: " . $desc . ' - ' . $message);
}

sub newConfigPath {
    my @rootdirs = Slim::Utils::PluginManager->dirsFor($Plugins::SqueezeDSP::Plugin::thisapp, 'enabled');
    for my $d (@rootdirs) {
        if($d =~ m/$Plugins::SqueezeDSP::Plugin::thisapp/i) {
            my $cp = catdir($d, 'custom-convert.conf');
            debug("New CP:" . $cp);
            return $cp;
        }
    }
    fatal("can't find directory with custom-convert.conf");
    return;
}

sub getPrefFile {
    my $client = shift;
    my $settingsDir = $Plugins::SqueezeDSP::Plugin::pluginSettingsDataDir;
    my $file = catdir( $settingsDir, join('_', split(/:/, $client->id())) . ".settings.json");
    return $file;
}

sub setPref {
    my ($client, $prefName, $prefValue) = @_;
    my $file = getPrefFile($client);
    my $myConfig = LoadJSONFile($file);
    debug("setPref " . $prefName . "=" . $prefValue);
    $myConfig->{Client}->{$prefName} = $prefValue;
    SaveJSONFile($myConfig, $file);
}

sub getPref {
    my ($client, $prefName) = @_;
    my $file = getPrefFile($client);
    my $config = LoadJSONFile($file) // {};
    return $config->{Client}->{$prefName} // '';
}

#much easier to simply copy the existing config to the preset location.
sub savePreset {
    my ($client, $myPresetFile) = @_;
    my $SourceFile = getPrefFile($client);
    copy($SourceFile, $myPresetFile) or do { 
        oops($client, undef, "Preferences could not be saved to $myPresetFile.");
        return 0;
    };
}

sub LoadJSONFile {
    my $myinputJSONfile = shift;
    debug("SqueezeDSP Loading JSON File : " . $myinputJSONfile);
    my $txt;
    my $myoutputData;
    eval {
        local $/;
        open my $fh, "<", $myinputJSONfile or die $!;
        $txt = <$fh>;
    };
    if ($@) {
        debug("Error reading JSON file: $myinputJSONfile. $@");
        return undef;
    }
    eval {
        $myoutputData = decode_json($txt);
    };
    if ($@) {
        debug("Error decoding JSON: $myinputJSONfile. $@");
        return undef;
    }
    return ($myoutputData);
}

sub SaveJSONFile {
    my ($myinputData, $myoutputJSONfile) = @_;
    open my $fh, ">", $myoutputJSONfile;
    print $fh JSON::XS->new->utf8->pretty->encode($myinputData);
    close $fh;
    return;
}

# ReplayGain in now playing (0.1.72.72, 0.1.72.73; Simon 2026-12-04: "the engine gets the replay gain from LMS use the same
# method it does and run off that"). LMS shows a song's replayGain (the status query's replay_gain) and leaves it empty when
# the player's own ReplayGain is off, as it is when SqueezeDSP applies it. The engine asks this query for the gains of each
# track it starts (squeezedsp.trackgain, LyrionClient GetCurrentTrackGain; only with its ReplayGain on) and picks the one it
# applies (ResolveReplayGain, LyrionDSPProcessAudio.go). _showGain makes the same pick from the same answer, read from the
# request once it has gone (each value as the engine got it: a number, or a string), and puts it on the song. Since
# 0.1.72.73 that pick is LMS's own (album_match); since 0.1.72.74 nothing is remembered between streams, as in LMS (the
# engine's "same track again" file is gone). Only an answer the engine took is shown: the engine sends the time it stops
# waiting (deadline:<Unix ms>), and an answer sent later than _GAIN_MARGIN_MS before it is never shown.
# Display only: LMS sets the field and sends it to the player in one step (StreamingController.pm:1282-1320, _Stream), the
# step that starts the engine, so this query always comes after it, and every new stream sets the field again. Run on a
# timer due at once, so the engine's answer goes out first and waits for none of it. Written only when LMS's own is empty,
# and not in Bypass (ByPassProcess applies no gain).
use constant _GAIN_MARGIN_MS => 150;    # the answer's way back to the engine (localhost) is well under 1 ms

# a gain or peak as the engine reads one (LyrionClient parseOptionalFloatInterface): a JSON number is a number whatever
# it is, 0 included; a JSON string is none when '', 'null' or '0', else its number. LMS's JSON::XS sends a scalar as a
# string when it holds a string (SvPOKp), else as a number.
sub _gainVal {
    my $v = shift;
    return undef if !defined $v || ref $v;
    my $string = ( B::svref_2object( \$v )->FLAGS & B::SVp_POK() ) ? 1 : 0;
    return $v + 0 unless $string;
    return undef if $v eq '' || $v eq 'null' || $v eq '0';
    return $v =~ /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/ ? $v + 0 : undef;
}

# (0.1.72.74, Simon 2026-12-05: "yes to 7") a gain or peak as the answer sends it: always a JSON number, as LMS reads one (a
# '0' is a gain of 0 there, `//` in fetchGainMode); anything not a finite number left out, so the engine takes it as none.
# The engine's parse reads a STRING '0' as none (Fox's parseOptionalFloatInterface): sent as a number it never meets one.
sub _answerNum {
    my $v = shift;
    return undef if !defined $v || ref $v;
    return undef unless $v =~ /^\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?\s*$/;
    my $n = 0 + $v;
    return undef if $n != $n || $n == 9**9**9 || $n == -9**9**9;
    return $n;
}

# a setting as the engine reads it (LyrionDSPSettings): a number, else the default
sub _settingNum {
    my ( $v, $default ) = @_;
    return ( defined $v && !ref $v && $v =~ /^\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?\s*$/ ) ? $v + 0 : $default;
}

# parseBool: "1" or "true"
sub _settingOn {
    my $v = shift;
    return 0 unless defined $v;
    my $s = "$v";
    return ( $s eq '1' || lc $s eq 'true' ) ? 1 : 0;
}

# The gain the engine applies: ResolveReplayGain's pick from the answer it got ($a, the request's results), then capByPeak.
# Track only: the track's gain. Album only, LMS's Album mode: the album's gain whatever the neighbours, else the track's.
# Smart, LMS's Smart: the album's gain in album order (album_match), else the track's. The fixed gain only where there is none.
sub _pickGain {
    my ( $rg, $a ) = @_;
    my $default = _settingNum( $rg->{fixed_gain}, -6 );

    my $gain;
    my $peak;
    if ( ( $a->{url} // '' ) =~ m{^spotify://} ) {    # Spotify: the fixed Spotify gain, no cap
        return _settingNum( $rg->{spotify_gain}, -4 );
    }

    my $mode = ( defined $rg->{mode} && !ref $rg->{mode} && $rg->{mode} =~ /^\s*-?\d+\s*$/ ) ? int $rg->{mode} : 3;
    my $tg = _gainVal( $a->{track_gain} );
    my $tp = _gainVal( $a->{track_peak} );
    my $ag = _gainVal( $a->{album_gain} );
    my $ap = _gainVal( $a->{album_peak} ) // $tp;    # albumPeak: the album's, or with none the track's

    if    ( $mode != 1 && defined $ag && ( $mode == 2 || ( $a->{album_match} // 0 ) == 1 ) ) { ( $gain, $peak ) = ( $ag, $ap ) }
    elsif ( defined $tg )                                                                     { ( $gain, $peak ) = ( $tg, $tp ) }
    else                                                                                      { $gain = $default }

    # capByPeak (LMS's preventClipping): no gain takes its peak past full scale
    if ( defined $peak && $peak > 0 ) {
        my $noclip = -20 * log($peak) / log(10);
        $gain = $noclip if $noclip < $gain;
    }
    return $gain;
}

# After the answer has gone: the pick for the song the engine started, onto that song when LMS's own field is empty
sub _showGain {
    my ( $client, $song, $request ) = @_;
    my $p  = Plugins::SqueezeDSP::Configuration::clientPrefs($client);
    my $rg = ref $p->{ReplayGain} eq 'HASH' ? $p->{ReplayGain} : {};
    return unless _settingOn( $rg->{enabled} );
    # (0.1.72.75, Simon 2026-12-05: "fix it so its the same it should never have deviated") the gains and peaks read back
    # as the numbers this plugin answered (_answerNum), never as text: anything that prints the answer after it has gone
    # (LMS's network.jsonrpc debug log) marks each number as a string, and a 0 then read as the engine reads a STRING '0'
    # (none: the fixed gain) though the engine got the number 0 and applied 0 dB
    my %a = map { $_ => scalar $request->getResult($_) } qw(url album_match);
    $a{$_} = _answerNum( scalar $request->getResult($_) ) for qw(track_gain track_peak album_gain album_peak);
    return if defined $request->getResult('error');
    my $gain = _pickGain( $rg, \%a );
    return if _settingOn( $p->{Bypass} );
    $song->replayGain( sprintf( '%.2f', $gain ) + 0 ) unless defined $song->replayGain;
}

sub _trackGainQuery {
    my $request = shift;
    my $client  = $request->client();
	
    debug("_trackGainQuery called for player: " . ($client ? $client->id() : 'unknown'));
    unless ($client) {
        $request->setStatusBadParams();
        return;
    }

    my $song = $client->streamingSong();
    unless ($song) {
        $request->addResult('error', 'no_song');
        $request->setStatusDone();
        return;
    }

    # current track
    my $currentGain = _getTrackGainData($client, $song);
    $request->addResult('url',             $currentGain->{url})        if defined $currentGain->{url};
    for my $k (qw(track_gain track_peak album_gain album_peak)) {
        my $v = _answerNum( $currentGain->{$k} );
        $request->addResult( $k, $v ) if defined $v;
    }

    # Determine whether the current track is in album sequence with either its
    # neighbour in the playlist. trackAlbumMatch() checks whether the track at
    # the given offset (+1 next, -1 previous) is adjacent on the same album.
    # The || means: if either comparison returns true, album_match is true.
    # trackAlbumMatch() handles edge cases internally (first/last track,
    # playlist wrap-around, repeat mode) so no extra logic is needed here.
	my $albumMatch = 0;
    if (defined _answerNum( $currentGain->{album_gain} )) {   # only with an album gain the answer sends
        # Check whether the current track is in album sequence with either neighbour.
        # || means: true if either the previous (-1) or next (+1) track matches.
        # trackAlbumMatch() handles edge cases (first/last track, repeat mode) internally.
        $albumMatch = Slim::Player::ReplayGain->trackAlbumMatch($client, -1)
                   || Slim::Player::ReplayGain->trackAlbumMatch($client,  1);
    }

    $request->addResult('album_match', $albumMatch ? 1 : 0);

    $request->setStatusDone();

    # (0.1.72.74, Simon 2026-12-05: "The metadata should not be passed if its not gone to the engine. It needs a guard"):
    # an answer going out after the engine stopped waiting (it then applies the fixed gain) is never shown. An engine
    # sending no deadline (before 0.1.72.74) is shown as before.
    my $deadline = $request->getParam('deadline');
    if ( defined $deadline && $deadline =~ /^\d+$/ && Time::HiRes::time() * 1000 > $deadline - _GAIN_MARGIN_MS ) {
        debug( sprintf( '_trackGainQuery: answered %d ms past the engine\'s wait (margin %d ms): not shown',
            Time::HiRes::time() * 1000 - $deadline + _GAIN_MARGIN_MS, _GAIN_MARGIN_MS ) );
        return;
    }

    # now playing's ReplayGain (_showGain), once the answer has gone: a timer due at once
    Slim::Utils::Timers::setTimer( undef, Time::HiRes::time(), sub {
        eval { _showGain( $client, $song, $request ) };
        debug("_showGain: $@") if $@;
    } );
}

sub _getTrackGainData {
    my ($client, $song) = @_;
    my $track = $song->currentTrack();
    return {} unless $track;
    return _getTrackGainDataFromTrack($client, $track, $track->url);
}

sub _getTrackGainDataFromTrack {
    my ($client, $track, $url) = @_;

    $url = $url->url() if ref $url;

    my %data = (url => $url);

	if ($track->remote) {
		my $handler = Slim::Player::ProtocolHandlers->handlerForURL($url);
		my $meta;

		# Always fetch metadata - needed for the album's id (its album gain) regardless of whether
		# trackGain() succeeds
		if ($handler && $handler->can('getMetadataFor')) {
			$meta = $handler->getMetadataFor($client, $url);
		}

		if ($handler && $handler->can('trackGain')) {
			$data{track_gain} = $handler->trackGain($client, $url);
		}

		# Fall back to metadata for track gain/peak if not provided directly. TIDAL's metadata names the peak 'peak'
		# (LMS-TIDAL API.pm, as its own trackGain reads it), Qobuz's 'replay_peak' (0.1.72.73: TIDAL was never capped)
		unless (defined $data{track_gain}) {
			$data{track_gain} = $meta->{replay_gain} if $meta;
			$data{track_peak} = $meta->{replay_peak} // $meta->{peak} if $meta;
		}

		my $albumId = $meta ? $meta->{albumId} : undef;
		debug("_getTrackGainDataFromTrack: albumId=" . ($albumId // 'undef') . " meta keys=" . ($meta ? join(',', keys %$meta) : 'no meta'));
		if ($albumId) {
			my $album = Slim::Schema->single('Album', { extid => "qobuz:album:$albumId" });
			debug("schema lookup: " . ($album ? "found, gain=" . ($album->replay_gain() // 'undef') : "not found"));

			if ($album && defined $album->replay_gain()) {
				$data{album_gain} = $album->replay_gain();
				$data{album_peak} = $album->replay_peak();
			}
			# cache fallback - gain is min(track_gains), not a true album tag
			unless (defined $data{album_gain}) {
				eval {
					require Plugins::Qobuz::API::Common;
					my $qobuzCache = Plugins::Qobuz::API::Common->getCache();
					my $cached = $qobuzCache->get('album_with_tracks_' . $albumId)
							|| $qobuzCache->get('albumInfo_' . $albumId);
					if ($cached && ref $cached && defined $cached->{replay_gain}) {
						$data{album_gain} = $cached->{replay_gain};
						$data{album_peak} = $cached->{replay_peak};
					}
				};
				debug("Qobuz cache eval error: $@") if $@;
			}
		}

    } else {
        $data{track_gain} = $track->replay_gain();
        $data{track_peak} = $track->replay_peak();

        my $album = $track->album();
        if ($album && $album->can('replay_gain')) {
            $data{album_gain} = $album->replay_gain();
            $data{album_peak} = $album->replay_peak();
        }
    }

    return \%data;
}



1;