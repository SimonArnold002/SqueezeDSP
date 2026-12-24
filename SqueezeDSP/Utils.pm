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
# Access Plugin's variables


my $thisapp = $Plugins::SqueezeDSP::Plugin::thisapp;

sub debug {
    my $txt = shift;
    $Plugins::SqueezeDSP::Plugin::log->info($thisapp . ": " . $txt . "\n");
}

# Logs a repeating failure once while it lasts (a missing settings file or log, met at every re-read of the page):
# debugOnce( key, text ) logs the text when it differs from the last for that key; debugOnce( key ) marks it cleared.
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

# ReplayGain. As one of our streams starts, withGain (Upsample.pm's wrap) puts the track's gains on the engine's command
# line (--replaygain), and the engine picks the one it applies from the player's settings. The engine never asks LMS for
# them: on Windows, for a rule that reads the file itself, LMS waits for the engine's first output, so it can't answer.
# LMS leaves a song's own replay gain empty when the player's ReplayGain is off, as it is when SqueezeDSP applies it:
# _showGain makes the engine's pick from the same gains and puts it on the song, for display only.

# A gain or peak from any source as a number, undef if it isn't a finite one (as none). 0 is a gain of 0 dB.
sub _gainNum {
    my $v = shift;
    return undef if !defined $v || ref $v;
    return undef unless $v =~ /^\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?\s*$/;
    my $n = 0 + $v;
    return undef if $n != $n || $n == 9**9**9 || $n == -9**9**9;
    return $n;
}

# A setting as the engine reads it: a number, else the default.
sub _settingNum {
    my ( $v, $default ) = @_;
    return ( defined $v && !ref $v && $v =~ /^\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?\s*$/ ) ? $v + 0 : $default;
}

# A switch as the engine reads it: "1" or "true".
sub _settingOn {
    my $v = shift;
    return 0 unless defined $v;
    my $s = "$v";
    return ( $s eq '1' || lc $s eq 'true' ) ? 1 : 0;
}

# The gain the engine applies: its pick from the gains it was given ($a, _trackGains), then capped by the peak. Track:
# the track's gain. Album (LMS's Album mode): the album's gain, else the track's. Smart: the album's gain when in album
# order, else the track's. The fixed gain only where there is none.
sub _pickGain {
    my ( $rg, $a ) = @_;
    my $default = _settingNum( $rg->{fixed_gain}, -6 );

    my $gain;
    my $peak;
    if ( $a->{spotify} ) {    # Spotify: the fixed Spotify gain, no cap
        return _settingNum( $rg->{spotify_gain}, -4 );
    }

    my $mode = ( defined $rg->{mode} && !ref $rg->{mode} && $rg->{mode} =~ /^\s*-?\d+\s*$/ ) ? int $rg->{mode} : 3;
    my ( $tg, $tp, $ag ) = @$a{qw(track_gain track_peak album_gain)};
    my $ap = $a->{album_peak} // $tp;    # albumPeak: the album's, or with none the track's

    if    ( $mode != 1 && defined $ag && ( $mode == 2 || ( $a->{album_match} // 0 ) == 1 ) ) { ( $gain, $peak ) = ( $ag, $ap ) }
    elsif ( defined $tg )                                                                     { ( $gain, $peak ) = ( $tg, $tp ) }
    else                                                                                      { $gain = $default }

    # cap by the peak, as LMS's preventClipping: no gain takes the peak past full scale
    if ( defined $peak && $peak > 0 ) {
        my $noclip = -20 * log($peak) / log(10);
        $gain = $noclip if $noclip < $gain;
    }
    return $gain;
}

# The song's gains as the engine is given them: each gain and peak a number, or absent for none; album_match, whether it
# plays in album order; or spotify alone, for a Spotify track (already levelled).
sub _trackGains {
    my ( $client, $song ) = @_;
    my $track = $song->currentTrack() or return {};
    my $url = $track->url;
    return { spotify => 1 } if ( $url // '' ) =~ m{^spotify://};
    my $data = _getTrackGainDataFromTrack( $client, $track, $url );
    my %g;
    for my $k (qw(track_gain track_peak album_gain album_peak)) {
        my $v = _gainNum( $data->{$k} );
        $g{$k} = $v if defined $v;
    }
    # LMS's own Smart test, against the track before and the one after; asked only when there is an album gain to choose
    $g{album_match} = ( defined $g{album_gain}
        && ( Slim::Player::ReplayGain->trackAlbumMatch( $client, -1 ) || Slim::Player::ReplayGain->trackAlbumMatch( $client, 1 ) ) ) ? 1 : 0;
    return \%g;
}

# --replaygain's value: track gain, track peak, album gain, album peak, album match, a missing one empty; or "spotify".
sub _gainArg {
    my $g = shift;
    return 'spotify' if $g->{spotify};
    return join( ':', ( map { $_ // '' } @$g{qw(track_gain track_peak album_gain album_peak)} ), $g->{album_match} ? 1 : 0 );
}

# At the start of one of our streams, with the player's ReplayGain on: the command with the track's gains among the
# engine's own arguments, and the engine's pick put in now playing. Any other command is returned as it came.
sub withGain {
    my ( $t, $command ) = @_;
    return $command unless defined $command && Plugins::SqueezeDSP::Gapless::ours($t);
    my $client = Slim::Player::Client::getClient( $t->{clientid} ) or return $command;
    my $p  = Plugins::SqueezeDSP::Configuration::clientPrefs($client);
    my $rg = ref $p->{ReplayGain} eq 'HASH' ? $p->{ReplayGain} : {};
    return $command unless _settingOn( $rg->{enabled} );
    my $song = $client->streamingSong() or return $command;
    my $gains = _trackGains( $client, $song );
    my $arg   = _gainArg($gains);
    ( my $c = $command ) =~ s/(--bitsout=24)(?= |$)/$1 --replaygain=$arg/ or return $command;

    # on a timer due at once: as the stream opens LMS writes its own (empty) gain on the song, then sends that to the
    # player, which must never get ours as well
    Slim::Utils::Timers::setTimer( undef, Time::HiRes::time(), sub {
        eval { _showGain( $song, $p, $rg, $gains ) };
        debug("_showGain: $@") if $@;
    } );
    return $c;
}

# Puts the engine's pick on the song it was started for, if LMS's own field is empty and not in Bypass (no gain applied).
sub _showGain {
    my ( $song, $p, $rg, $gains ) = @_;
    return if _settingOn( $p->{Bypass} ) || defined $song->replayGain;
    $song->replayGain( sprintf( '%.2f', _pickGain( $rg, $gains ) ) + 0 );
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

		# Fall back to metadata for track gain/peak if not provided directly. TIDAL names the peak 'peak', Qobuz
		# 'replay_peak'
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