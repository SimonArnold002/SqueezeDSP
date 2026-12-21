package Plugins::SqueezeDSP::WavLength;
# Makes our stream's header state its length. Every WAV and DSF rule of ours ends with the engine writing the stream,
# and each command is handed here at stream start (Upsample.pm's wrap):
# - where the engine's input frames can be known (inSamples), the engine is told them and its header states the
#   stream's true length;
# - otherwise it is told LMS's length less the seek point, plus a second. Squeezelite stops at the stated size or the
#   stream's end, whichever comes first, so a little long is safe while short would cut the track, and LMS's lengths
#   are rounded;
# - with no length known (radio), a WAV says "unknown" and a DSF says a day (it has no "unknown").
# Not ours, or any error: the command exactly as LMS built it.
use strict;

use constant MARGIN => 1;
# A DSF can't say "unknown", so a stream with no known length (radio) states a day: more than it will ever reach. The
# engine ends the stream with its input.
use constant DSF_UNKNOWN => 86400;

# The seconds to state: the track's length less where this stream starts, plus MARGIN; 0 if LMS doesn't know the
# length. Only a seek through the rule gives a start time. A byte seek (a remote FLAC such as Qobuz, a resume, a DSP
# change's restart) states the whole length: a byte seek doesn't land exactly at its time, and too long is safe where
# too short would cut the track.
sub seconds {
    my $t      = shift || {};
    my $client = Slim::Player::Client::getClient( $t->{clientid} ) or return 0;
    my $c      = $client->controller or return 0;
    my $song   = $c->streamingSong or return 0;
    my $dur    = $song->duration || 0;
    my $from   = $t->{start} || 0;
    return 0 unless $dur > 0 && $dur > $from;
    return $dur - $from + MARGIN;
}

# Whether this is one of our WAV or DSF rules: that stream format, and a rule that runs our engine.
sub ours {
    my $t = shift;
    return 0 unless ref $t eq 'HASH' && ( $t->{streamformat} // '' ) =~ /^(?:wav|dsf)$/;
    my $tag = '[' . ( $Plugins::SqueezeDSP::Plugin::convolver || 'SqueezeDSP' ) . ']';
    return index( $t->{command} // '', $tag ) >= 0 ? 1 : 0;
}

# ---- The frames the engine's input will carry, where they can be known at the stream's start ----------------------
# The engine is told them (--insamples=N), or told to read them from its input's WAV header (--insamples=header), and
# its own header then states the true length. Elsewhere nothing is added.
# - FLAC, local: STREAMINFO's total, less where flac starts and stops for a seek. Kept raw: LMS's flac writes no WAV at
#   all past 4 GB.
# - MP3, local, from its start: the LAME tag's frames, less the decoder's delay and padding, as lame trims them.
# - APE and ALAC: the decoder's own WAV header states it. AAC, or a start or end point, does not.
# - WAV, AIFF, DSF, DFF: the engine reads the file itself and knows.
# - FLAC, remote, from its start (Qobuz): only flac sees STREAMINFO, so flac writes a WAV header and the engine reads
#   the count from it. Only well under 4 GB, and not for a resume or seek, which reach flac without STREAMINFO.
# Every other remote stream, and a byte seek: not known.

# a WAV's largest data size, less room for LMS's length being in whole seconds
use constant WAV_ROOM => 4294967295 - 64 * 1024 * 1024;

# the remote FLAC rule's raw form, as LMS tokenises it: flac's raw flags, and how the engine reads that PCM
my $FLAC_RAW   = ' --force-raw-format --endian=little --sign=signed';
my $ENGINE_RAW = qr/ --formatin=PCM --be=false --bitsin=\d+ --samplerate=\d+ --channels=\d+/;

# A remote FLAC from its start, switched to flac's WAV-header form; or nothing.
sub remoteFlacHeader {
    my ( $command, $t, $fullpath ) = @_;
    return unless _engineRule($t) && ( $t->{profile} // '' ) =~ /^flc-/ && ( $t->{streamMode} // '' ) eq 'I';
    return if !defined $fullpath || $fullpath =~ m{^file://} || $fullpath =~ /#[^-#]+-[^-#]+$/ || $t->{start};
    my $song = _song($t) or return;
    return if eval { $song->seekdata };
    my $dur  = eval { $song->duration } || 0;
    my ( $rate, $bits, $ch ) = ( $t->{sampleRate} || 0, $t->{sampleSize} || 0, $t->{channels} || 0 );
    return unless $dur > 0 && $rate > 0 && $bits > 0 && $ch > 0;
    return unless ( $dur + 1 ) * $rate * $ch * int( ( $bits + 7 ) / 8 ) < WAV_ROOM;
    my $c = $command;
    my $at = index( $c, $FLAC_RAW );
    return unless $at >= 0 && index( $c, $FLAC_RAW, $at + 1 ) < 0;
    substr( $c, $at, length $FLAC_RAW ) = '';
    $c =~ s/$ENGINE_RAW/ --insamples=header/ or return;
    return $c;
}
sub _engineRule {
    my $t = shift;
    my $tag = '[' . ( $Plugins::SqueezeDSP::Plugin::convolver || 'SqueezeDSP' ) . ']';
    return ref $t eq 'HASH' && index( $t->{command} // '', $tag ) >= 0;
}

sub _song {
    my $t      = shift || {};
    my $client = Slim::Player::Client::getClient( $t->{clientid} ) or return;
    my $c      = $client->controller or return;
    return $c->streamingSong;
}

sub _path {
    my ( $filepath, $url ) = @_;
    return $filepath if defined $filepath && $filepath ne '-' && $filepath ne '';
    return unless defined $url && $url =~ m{^file://};
    ( my $u = $url ) =~ s/#[^#]*$//;
    return Slim::Utils::Misc::pathFromFileURL($u);
}

# The bytes of an ID3v2 tag at the file's start (a FLAC can carry one too).
sub _id3 {
    my $fh = shift;
    seek( $fh, 0, 0 ) or return 0;
    read( $fh, my $h, 10 ) == 10 or return 0;
    return 0 unless substr( $h, 0, 3 ) eq 'ID3';
    my @b = unpack( 'C4', substr( $h, 6, 4 ) );
    return 10 + ( ( $b[0] << 21 ) | ( $b[1] << 14 ) | ( $b[2] << 7 ) | $b[3] ) + ( ( ord( substr( $h, 5, 1 ) ) & 0x10 ) ? 10 : 0 );
}

# A FLAC file's STREAMINFO: (rate, total frames), or nothing.
sub flacInfo {
    my $path = shift;
    open( my $fh, '<:raw', $path ) or return;
    my $off = _id3($fh);
    seek( $fh, $off, 0 ) or return;
    read( $fh, my $b, 42 ) == 42 or return;
    return unless substr( $b, 0, 4 ) eq 'fLaC' && ( ord( substr( $b, 4, 1 ) ) & 0x7F ) == 0;
    my ( $hi, $lo ) = unpack( 'NN', substr( $b, 18, 8 ) );
    my $rate = $hi >> 12;
    return unless $rate;
    return ( $rate, ( $hi & 0xF ) * 4294967296 + $lo );
}

# The frame where LMS's flac starts or stops for a %t / %v time.
sub flacAt {
    my ( $secs, $rate ) = @_;
    my ( $m, $s ) = split /:/, Slim::Utils::DateTime::fracSecToMinSec($secs);
    return int( ( $m * 60 + $s ) * $rate );
}

# An MP3 file's frames as lame's decoder sends them, from its LAME tag; or nothing.
sub mp3Frames {
    my $path = shift;
    open( my $fh, '<:raw', $path ) or return;
    my $off = _id3($fh);
    seek( $fh, $off, 0 ) or return;
    read( $fh, my $b, 4096 ) > 200 or return;
    my $p = index( $b, "\xFF" );
    while ( $p >= 0 && $p + 4 <= length $b ) {
        my $h = unpack( 'N', substr( $b, $p, 4 ) );
        last if ( $h >> 21 ) == 0x7FF && ( ( $h >> 17 ) & 3 ) == 1;    # a frame sync, layer III
        $p = index( $b, "\xFF", $p + 1 );
    }
    return if $p < 0 || $p + 4 > length $b;
    my $h    = unpack( 'N', substr( $b, $p, 4 ) );
    my $mpeg1 = ( ( $h >> 19 ) & 3 ) == 3;
    my $mono  = ( ( $h >> 6 ) & 3 ) == 3;
    my $x     = $p + 4 + ( $mpeg1 ? ( $mono ? 17 : 32 ) : ( $mono ? 9 : 17 ) );
    return unless substr( $b, $x, 4 ) =~ /^(?:Xing|Info)$/;
    my $flags = unpack( 'N', substr( $b, $x + 4, 4 ) );
    return unless $flags & 1;
    my $frames = unpack( 'N', substr( $b, $x + 8, 4 ) );
    my $q = $x + 12 + ( ( $flags & 2 ) ? 4 : 0 ) + ( ( $flags & 4 ) ? 100 : 0 ) + ( ( $flags & 8 ) ? 4 : 0 );
    return unless $q + 24 <= length $b && substr( $b, $q, 4 ) eq 'LAME';
    my @d = unpack( 'C3', substr( $b, $q + 21, 3 ) );
    my $delay   = ( $d[0] << 4 ) | ( $d[1] >> 4 );
    my $padding = ( ( $d[1] & 0xF ) << 8 ) | $d[2];
    my $n = $frames * ( $mpeg1 ? 1152 : 576 ) - ( $delay + 529 ) - ( $padding > 529 ? $padding - 529 : 0 );
    return $n > 0 ? $n : undef;
}

# The count for this stream: frames, 'header', or nothing.
sub inSamples {
    my ( $t, $filepath, $fullpath ) = @_;
    return unless _engineRule($t);
    my ($type) = ( $t->{profile} // '' ) =~ /^([^-]+)-/ or return;
    my $url = $fullpath // '';
    return unless $url =~ m{^file://};
    my ( $cueA, $cueB ) = $url =~ /#([^-#]+)-([^-#]+)$/;
    my $song = _song($t);
    my $seek = $song ? eval { $song->seekdata } : undef;
    return if $seek && !$t->{start};                     # a byte seek: where it lands is not known exactly
    my $start = ( $cueA || 0 ) + ( $t->{start} || 0 );
    my $path = _path( $filepath, $url ) or return;
    return unless -f $path;
    if ( $type eq 'flc' ) {
        my ( $rate, $total ) = flacInfo($path) or return;
        return unless $total > 0;
        my $from = $start ? flacAt( $start, $rate ) : 0;
        my $to   = $cueB  ? flacAt( $cueB, $rate )  : $total;
        $to = $total if $to > $total;
        return $to > $from ? $to - $from : undef;
    }
    return if $start || $cueB;                             # every other type: from the file's start to its end only
    return mp3Frames($path) if $type eq 'mp3';
    return 'header' if $type =~ /^(?:ape|alc|alcx)$/;
    return;
}

# ---- Exact length: for a player with our "Exact track length" option on (Gapless::exactLength) --------------------
# - A remote FLAC flac can't count (a resume, a seek, past 4 GB, no known length): the engine reads the count from the
#   stream URL itself (--flacseek). Only for these players, as it adds two reads at the stream's start.
# - FLAC out states the true total: LMS's flac copies the engine's WAV header when --ignore-chunk-sizes is dropped, so
#   it is dropped only where that header is exact (a count from the file, or a DSD file the engine reads), under 4 GB.
#   Elsewhere the flag stays: an "unknown" header would give flac a bogus total.
sub exact {
    my $t = shift;
    return 0 unless ref $t eq 'HASH';
    return Plugins::SqueezeDSP::Gapless::exactLength( Slim::Player::Client::getClient( $t->{clientid} ) );
}

# The remote FLAC rule's raw form with --flacseek, for a player that needs the count; or nothing.
sub flacSeek {
    my ( $command, $t, $fullpath ) = @_;
    return unless _engineRule($t) && ( $t->{profile} // '' ) =~ /^flc-/ && ( $t->{streamMode} // '' ) eq 'I';
    return unless defined $fullpath && $fullpath =~ m{^https?://}i && $fullpath !~ /#[^-#]+-[^-#]+$/;
    return if $command =~ /--insamples=/ || $command !~ $ENGINE_RAW;
    return unless exact($t);
    my $song = _song($t) or return;
    my $sd = eval { $song->seekdata } || {};
    # the byte LMS's own request starts at: a resume's offset, else the seek's
    my $first = $sd->{restartOffset} || int( $sd->{sourceStreamOffset} || 0 );
    ( my $c = $command ) =~ s/(--bitsout=24)(?= |$)/$1 --flacseek=$first/ or return;
    return $c;
}

# FLAC out without --ignore-chunk-sizes where the engine's count is exact, for a player that needs it; or nothing.
my $FLAC_OUT = qr/(--formatout=WAV \|[^|]* -cs -0 --totally-silent) --ignore-chunk-sizes(?= -)/;
sub flacTotal {
    my ( $command, $t, $n ) = @_;
    return unless ( $t->{streamformat} // '' ) eq 'flc' && _engineRule($t);
    return unless ( defined $n && $n =~ /^\d+$/ && $n > 0 ) || $command =~ /--formatin=DSD --input /;
    return unless exact($t);
    my $song = _song($t) or return;
    my $dur  = eval { $song->duration } || 0;
    my ($rate) = $command =~ /--upsample=(\d+)/;
    ($rate) = $command =~ /--samplerate=(\d+)/ unless $rate;
    $rate ||= $t->{sampleRate} || 0;
    my $ch = $t->{channels} || 2;
    return unless $dur >= 1 && $rate > 0 && ( $dur + 1 ) * $rate * $ch * 3 < WAV_ROOM;
    my @at = $command =~ /$FLAC_OUT/g;
    return unless @at == 1;
    ( my $c = $command ) =~ s/$FLAC_OUT/$1/;
    return $c;
}

# Adds --insamples to one of our commands, among the engine's own arguments.
sub withCount {
    my ( $command, $n ) = @_;
    return $command unless defined $n;
    ( my $c = $command ) =~ s/(--bitsout=24)(?= |$)/$1 --insamples=$n/ or return $command;
    return $c;
}

# States the length in one of our WAV or DSF commands; anything else is returned as it came. --wavlength goes before
# LMS's own ' & |' suffix.
sub apply {
    my ( $command, $t, $filepath, $fullpath ) = @_;
    return $command unless defined $command;
    my $n = eval { inSamples( $t, $filepath, $fullpath ) };
    $command = withCount( $command, $n ) if defined $n;
    my $remote = eval { remoteFlacHeader( $command, $t, $fullpath ) };
    $command = $remote if defined $remote;
    # a player that needs the true length first
    my $seek = eval { flacSeek( $command, $t, $fullpath ) };
    $command = $seek if defined $seek;
    my $total = eval { flacTotal( $command, $t, $n ) };
    $command = $total if defined $total;
    return $command unless ours($t);
    my $secs = eval { seconds($t) } || 0;
    my ( $body, $tail ) = $command =~ /^(.*?)(\s*&?\s*\|?\s*)$/s;
    if ( $t->{streamformat} eq 'dsf' ) {
        # the engine writes the DSF: it knows the length itself when it reads a DSF file, and is told it when it reads
        # a pipe (the converter to DSD, a DFF)
        return $command unless $body =~ /--formatout=DSF --dsdrate=\S+ --dsdmax=\d+$/ && $body !~ /--formatin=DSD --input /;
        return sprintf( '%s --wavlength=%.3f%s', $body, $secs > 0 ? $secs : DSF_UNKNOWN, $tail );
    }
    return $command unless $body =~ /--formatout=WAV$/ && $secs > 0;
    return sprintf( '%s --wavlength=%.3f%s', $body, $secs, $tail );
}

1;
