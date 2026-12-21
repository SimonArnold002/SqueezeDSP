package Plugins::SqueezeDSP::Gapless;
# Gapless across our engine. LMS runs one engine per track, and an engine can't see what follows it, so filters with a
# memory would restart at every join and a last track would cut its filters off. This module writes each player a note
# (gapless_<id> in the engine's temp folder) that tells the engine:
#   continues=1   this track follows the last one gaplessly (both in LMS's queue, and this isn't a seek)
#   prev=<url>    the last track's stream URL: the engine takes the carried-over audio only from that track
#   this=, next=  this track's and the next one's rate, kind (pcm or dsd) and channels
#   follows=1     a track follows this one (repeat and shuffle included)
#   exact=1       the player needs the stream's true length up front (exactLength), so the engine settles its end at
#                 the start
# The whole note is written at each of our streams' start, and its follows/next again at every playlist change. The
# engine reads it again a few seconds before its input ends, so a queue change inside those seconds can still cost one
# join. Under exact=1 a tail held for a next track that is then removed is not played: nothing is ever added to a play
# queue. tail() builds the command that would play it on its own.
use strict;
use File::Spec;
use Scalar::Util qw(weaken refaddr);

my @FIELDS = qw(continues prev this follows next exact);

# player id -> its last stream of ours, as LMS will run it (for tail)
my %LAST;

# player id -> our streams for the songs in LMS's queue (the playing one and at most one after it):
# { song's refaddr => { command, source, song (weak) } }. Set at each stream's start, the only time the command is seen;
# a song LMS has let go of is dropped then. The Signal tab reads the playing song's, also while the next one streams.
my %SONGS;

# This song's stream of ours on player $id, or undef (not ours, or LMS no longer holds the song).
sub streamOf {
    my ( $id, $song ) = @_;
    return undef unless defined $id && ref $song;
    my $e = ( $SONGS{$id} || {} )->{ refaddr($song) };
    return ( $e && ref $e->{song} && refaddr( $e->{song} ) == refaddr($song) ) ? $e : undef;
}

# The source as LMS hands it to our rule: { rate, channels, bits }. Rate and channels as LMS fills them into the
# command (44100 and 2 where the track has none); bits only where the track states them. Not now playing, which for our
# stream shows what we send the player.
sub _source {
    my ( $t, $song ) = @_;
    my $bits = eval { $song->currentTrack->samplesize };
    return { rate => $t->{sampleRate}, channels => $t->{channels},
             bits => ( defined $bits && $bits =~ /^\d+$/ && $bits > 0 ) ? 0 + $bits : undef };
}

# At a stream's start: drops songs LMS no longer holds, and records this command and source for the song it streams
# (undef: the stream isn't ours, so drop it). The same song opened again (a seek, a restart, a resume) keeps whether
# it had played.
sub _keep {
    my ( $id, $queue, $command, $source ) = @_;
    return unless defined $id && ref $queue eq 'ARRAY';
    my %held = map { ( refaddr($_) => 1 ) } grep { ref } @$queue;
    my $s = $SONGS{$id} ||= {};
    delete $s->{$_} for grep { !$held{$_} || !ref $s->{$_}{song} } keys %$s;
    if ( my $song = $queue->[0] ) {
        if ( defined $command ) {
            my $old = $s->{ refaddr($song) };
            my $e = { command => $command, source => $source, ( $old && $old->{played} ? ( played => 1 ) : () ) };
            weaken( $e->{song} = $song );
            $s->{ refaddr($song) } = $e;
        }
        else {
            delete $s->{ refaddr($song) };
        }
    }
    delete $SONGS{$id} unless %$s;
}

# Whether this player needs a stream's true length before its first byte (a UPnP or bridged player that sticks at a
# track's end): our "Exact track length" option. On by default: settings without ExactLength count as on; 0 or anything
# but 1 is off; unreadable settings, off.
sub exactLength {
    my $client = shift;
    return 0 unless ref $client;
    my $ok = eval { my $p = Plugins::SqueezeDSP::Configuration::clientPrefs($client); [ ref $p eq 'HASH' ? $p->{ExactLength} : undef ] };
    return 0 unless $ok;
    my $v = $ok->[0];
    return 1 unless defined $v;
    return "$v" eq '1' ? 1 : 0;
}

# The note's path for a player id; undef without the temp folder or an id.
sub path {
    my $id  = shift;
    my $dir = $Plugins::SqueezeDSP::Plugin::pluginTempDataDir;
    return undef unless defined $dir && length $dir && defined $id && length $id;
    ( my $clean = $id ) =~ tr/:-/__/;
    return File::Spec->catfile( $dir, "gapless_$clean" );
}

# Whether a rule is ours: it runs our engine (its [SqueezeDSP] tag), in any format.
sub ours {
    my $t = shift;
    return 0 unless ref $t eq 'HASH';
    my $tag = '[' . ( $Plugins::SqueezeDSP::Plugin::convolver || 'SqueezeDSP' ) . ']';
    return index( $t->{command} // '', $tag ) >= 0 ? 1 : 0;
}

# A track's rate, kind and channels for the note, as "44100:pcm:2"; what LMS doesn't know is 0 or empty.
sub kind {
    my $track = shift;
    return '' unless ref $track;
    my $ct   = eval { $track->content_type } // '';
    my $rate = eval { $track->samplerate } // 0;
    my $ch   = eval { $track->channels } // 0;
    $rate = 0 unless $rate =~ /^\d+$/;
    $ch   = 0 unless $ch   =~ /^\d+$/;
    my $k = !length $ct ? '' : $ct =~ /^(?:dsf|dff)$/i ? 'dsd' : 'pcm';
    return "$rate:$k:$ch";
}

# Whether a song follows the streaming one, and its kind: the song LMS will pick next (repeat one, repeat all, the
# playlist's order, shuffled or not). Worked out here because asking LMS would reshuffle the playlist at the end with
# shuffle and repeat all; there the next song isn't known until LMS picks it, so one follows, kind unknown.
sub following {
    my ( $client, $c ) = @_;
    my $count = eval { Slim::Player::Playlist::count($client) } || 0;
    my $song  = eval { $c->streamingSong };
    my $cur   = $song ? eval { $song->index } : undef;
    return ( 0, '' ) unless $count && defined $cur;
    my $repeat = eval { Slim::Player::Playlist::repeat($client) } || 0;
    my $next = $repeat == 1 ? $cur : $cur + 1;
    if ( $next >= $count ) {
        return ( 0, '' ) unless $repeat;
        return ( 1, '' ) if eval { Slim::Player::Playlist::shuffle($client) };
        $next = 0;
    }
    my $track = eval { Slim::Player::Playlist::song( $client, $next ) };
    # a DSD track left untouched plays through LMS's own rule, not our engine: nothing of ours follows, so this one
    # plays its filters out (unreadable settings: counts as ours)
    return ( 0, '' ) if ref $track && eval { Plugins::SqueezeDSP::Configuration::dsdUntouched( $client, $track->content_type ) };
    return ( 1, kind($track) );
}

# The note as bytes, as LMS gives the engine its command: a URL in characters goes out as UTF-8.
sub _octets {
    my $v = shift // '';
    $v =~ s/[\r\n]//g;
    utf8::encode($v) if utf8::is_utf8($v);
    return $v;
}

sub write_note {
    my ( $id, $n ) = @_;
    my $p = path($id) or return 0;
    my $text = join '', map { "$_=" . _octets( $n->{$_} ) . "\n" } @FIELDS;
    my $tmp = "$p.$$";
    open( my $fh, '>', $tmp ) or return 0;
    binmode $fh;
    my $ok = print {$fh} $text;
    $ok = close($fh) && $ok;
    unless ( $ok && rename( $tmp, $p ) ) {
        unlink $tmp;
        return 0;
    }
    return 1;
}

sub read_note {
    my $id = shift;
    my $p = path($id) or return undef;
    open( my $fh, '<', $p ) or return undef;
    binmode $fh;
    my %n;
    while ( my $line = <$fh> ) {
        chomp $line;
        my ( $k, $v ) = split /=/, $line, 2;
        $n{$k} = $v if defined $v;
    }
    close $fh;
    return \%n;
}

# At the start of one of our streams (Upsample.pm's wrap): writes the player's whole note.
sub streamStart {
    my ( $t, $command ) = @_;
    unless ( ours($t) ) {
        if ( ref $t eq 'HASH' && defined $t->{clientid} ) {
            delete $LAST{ $t->{clientid} };
            # the song streamed again not through us (DSP off, DSD left untouched): drop it here too
            my $c = eval { Slim::Player::Client::getClient( $t->{clientid} )->controller };
            _keep( $t->{clientid}, ( $c && eval { $c->songqueue } ), undef );
        }
        return 0;
    }
    $LAST{ $t->{clientid} } = $command if defined $command && defined $t->{clientid};
    my $client = Slim::Player::Client::getClient( $t->{clientid} ) or return 0;
    my $c = $client->controller or return 0;
    my $q = eval { $c->songqueue } || [];
    my $song = $q->[0] or return 0;
    _keep( $t->{clientid}, $q, $command, _source( $t, $song ) );
    my ( $continues, $prev ) = ( 0, '' );
    if ( @$q == 2 && !$song->seekdata && !$t->{start} ) {
        my $st = eval { $q->[1]->status } // -1;
        if ( $st == Slim::Player::Song::STATUS_STREAMING() || $st == Slim::Player::Song::STATUS_PLAYING() ) {
            ( $continues, $prev ) = ( 1, eval { $q->[1]->streamUrl } // '' );
        }
    }
    my ( $follows, $next ) = following( $client, $c );
    return write_note( $t->{clientid},
        { continues => $continues, prev => $prev, this => kind( eval { $song->currentTrack } ), follows => $follows, next => $next,
          exact => exactLength($client) } );
}

# The engine's report on a player's last stream (length_<id>): what it stated and sent, and the frames of any tail it
# kept for a next track; undef if none.
sub lengthReport {
    my $id  = shift;
    my $dir = $Plugins::SqueezeDSP::Plugin::pluginTempDataDir;
    return undef unless defined $dir && length $dir && defined $id && length $id;
    ( my $clean = $id ) =~ tr/:-/__/;
    open( my $fh, '<', File::Spec->catfile( $dir, "length_$clean" ) ) or return undef;
    local $/;
    my $raw = <$fh>;
    close $fh;
    my $j = eval { JSON::XS::decode_json($raw) };
    return ref $j eq 'HASH' ? $j : undef;
}

# The tail held for a next track that then went, as a stream of its own: { stages (argv each), command (for /bin/sh),
# frames, rate }. undef if the last stream wasn't ours, still runs, or held nothing. Nothing queues it: under exact
# length the player was told the stream's length at its start, so the tail can't join it.
sub tail {
    my $client = shift;
    my $id = ref $client ? eval { $client->id } : $client;
    return undef unless defined $id && defined $LAST{$id};
    my $rep = lengthReport($id) or return undef;
    return undef unless $rep->{ended} && $rep->{held} && ( $rep->{tailFrames} // 0 ) > 0;
    require Plugins::SqueezeDSP::Status;
    my @stages = Plugins::SqueezeDSP::Status::stagesOf( $LAST{$id} );
    my $want = '--clientid=' . lc $id;
    my ($at) = grep { my $argv = $stages[$_]; grep { lc($_) eq $want } @$argv } 0 .. $#stages;
    return undef unless defined $at;
    my @out = map { [@$_] } @stages[ $at .. $#stages ];
    push @{ $out[0] }, '--tail';
    return { stages => \@out, command => join( ' | ', map { join ' ', map { _sh($_) } @$_ } @out ),
             frames => $rep->{tailFrames}, rate => $rep->{rate} };
}

# Quotes a word for /bin/sh.
sub _sh {
    ( my $w = shift ) =~ s/'/'\\''/g;
    return "'$w'";
}

# On a playlist change: rewrites what follows the streaming song in the player's note, if we wrote one.
sub playlistChanged {
    my $request = shift;
    my $client  = eval { $request->client } or return;
    my $c       = $client->controller or return;
    my @players = eval { $c->allPlayers };
    @players = ($client) unless @players;
    for my $p (@players) {
        my $n = read_note( $p->id ) or next;
        my ( $follows, $next ) = following( $p, $c );
        next if ( $n->{follows} // '' ) eq $follows && ( $n->{next} // '' ) eq $next;
        @$n{qw(follows next)} = ( $follows, $next );
        write_note( $p->id, $n );
    }
}

sub install {
    Slim::Control::Request::subscribe( \&playlistChanged, [ ['playlist'] ] );
}

sub uninstall {
    Slim::Control::Request::unsubscribe( \&playlistChanged );
}

1;
