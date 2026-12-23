package Plugins::SqueezeDSP::Upsample;
# Upsampling, per player, off by default.
#
# With Upsample on (the Sample Rate Converter's PCM), a track reaches our engine at its own rate and the engine
# resamples it before the DSP (--upsample, --upfilter): to the highest rate of its own family the player takes, with
# the player's filter for CD rates or for hi-res. It works in 64-bit float, so an inter-sample peak reaches the DSP as a
# real sample, the meters see it, and the Preamp gives the headroom. A track above the target goes down the same way.
#
# The rules carry the target as SQDSPUP_<44.1k family>_<48k family>. A conf rule can't pick the family per track, so
# tokenizeConvertCommand2 is wrapped to fill it in at stream start: the plugin's only wrap of LMS core. The same wrap
# also states PCM mode's WAV length (WavLength.pm), gives the engine the track's ReplayGain (Utils.pm withGain), writes
# the gapless note (Gapless.pm) and keeps the command for now playing (NowPlaying.pm).
#
# The target (@TARGETS): 'family', each track to the top rate of its own family (the default), or 'fixed', every track
# to the player's top rate, so the player never changes rate. A fixed target is written as both families'
# (SQDSPUP_384000_384000); DSD follows it too (Configuration.pm dxdTarget).
use strict;
use Slim::Utils::Misc;
use Slim::Player::TranscodingHelper;

# Rates above 384k are not offered with FLAC out until FLAC encoders are measured above 655,350 Hz.
use constant CAP => 384000;
# WAV out (PCM mode) has no encoder in the way, and the player reads the rate from the header, past LMS's own rate
# table (which stops at 384k). 768k is the highest rate any player here takes; nothing above it has been tried.
use constant CAP_WAV => 768000;
use constant PLACEHOLDER => 'SQDSPUP_';
# the D rule's filters, filled in at stream start with the player's PCM ones
use constant DFILTER => 'SQDSPDF';

# The max rates the page offers below the player's own top rate (0: the player's own), to work round slow machines.
# A max caps both families: 384k gives 352.8k / 384k, or 384k fixed.
my @MAXRATES = ( 768000, 384000, 192000, 96000 );

my @TARGETS = qw(family fixed);

# The converter to DSD's rates (the player's UpsampleDSDRate); DSD64 by default, which every DSD DAC takes. No player
# reports the DSD rates it takes, so it's the user's choice.
my @DSDRATES = ( 2822400, 5644800, 11289600, 22579200 );
use constant DEFAULT_DSDRATE => 2822400;

# What the converter to DSD does with a DSD source (the player's UpsampleDSDSource): 'upsample' to the converter's DSD
# rate (the default), 'source' at its own DSD rate with the DSP, 'untouched' LMS's own route, as if the DSP were off.
# PCM goes to the converter's rate either way.
my @DSDSOURCES = qw(upsample source untouched);
# A DSD source's own rate where the engine reads PCM and can't see it (a DFF, WavPack DSD): SQDSPDSD_<the converter's
# rate> in the rule, filled in at stream start (fillDsd).
use constant DSDPLACEHOLDER => 'SQDSPDSD_';

# The engine's resampling filters, for the converter to DSD (to 705.6k) and for Upsample (to the PCM target). Each
# player picks one for CD rates and one for hi-res, separately for DSD (UpsampleFilterCD, UpsampleFilterHiRes) and PCM
# (UpsamplePCMFilterCD, UpsamplePCMFilterHiRes), with the same defaults. The filter sits at the lower rate's Nyquist,
# going up or down.
# Names: Kaiser (short, long, xlong), Gaussian (gauss-short, -medium, -long), Half-band and Slow roll-off (leaky), each
# in a phase from linear to minimum (lin, int80, int70, int, min; int80 and int70 lean towards linear), and Non-ringing
# (nonring) alone. In the engine's Choices() order; Status and TemplateConfig check the same names.
my @PHASES = qw(lin int80 int70 int min);
my @FILTERS = (
    ( map { my $l = $_; map { "$l-$_" } @PHASES } qw(short long xlong) ),
    ( map { my $l = $_; map { "gauss-$l-$_" } @PHASES } qw(short medium long) ),
    ( map { my $f = $_; map { "$f-$_" } @PHASES } qw(halfband slow) ),
    'nonring',
);
sub filterNames { return @FILTERS }
# A pair as --upfilter takes it, "<CD>,<hi-res>", each one of @FILTERS. Built from the list itself, so a new name (one
# with digits, like int80) is never refused.
my $PAIR = do { my $n = join '|', map { quotemeta } @FILTERS; qr/^(?:$n),(?:$n)$/ };
use constant DEFAULT_FILTER_CD    => 'short-int80';
use constant DEFAULT_FILTER_HIRES => 'short-lin';

# The player's two filters as --upfilter takes them, "<CD>,<hi-res>": a name the page offers, else the default.
# filters: the converter to DSD's; pcmFilters: Upsample's (PCM).
sub filters    { return _filters( shift, 'UpsampleFilterCD', 'UpsampleFilterHiRes' ) }
sub pcmFilters { return _filters( shift, 'UpsamplePCMFilterCD', 'UpsamplePCMFilterHiRes' ) }

sub _filters {
    my ( $prefs, $cd, $hi ) = @_;
    $prefs ||= {};
    my @f = map {
        my $v = lc( $prefs->{ $_->[0] } // '' );
        ( grep { $_ eq $v } @FILTERS ) ? $v : $_->[1]
    } ( [ $cd, DEFAULT_FILTER_CD ], [ $hi, DEFAULT_FILTER_HIRES ] );
    return join( ',', @f );
}

our $INSTALLED = 0;
my $orig;

# ffmpeg as LMS's [ffmpeg] finds it, and whether it has soxr: the DSD decoder where our engine's isn't used (a DFF),
# and its resampler (dsdFilter). Checked once, then kept for the server's life: a newly installed ffmpeg needs a
# restart, as LMS's own binary cache does.
our $FFMPEG;
our $SOXR;

# The highest 44.1k-family and 48k-family rates at or below the player's max and $cap (default cap()); () if the max is
# unknown, so no upsample rule is written. A player whose max is under 48k gets its top 44.1k-family rate for both.
sub targets {
    my ( $max, $cap ) = @_;
    return () unless defined $max && $max =~ /^\d+$/ && $max >= 44100;
    $cap = CAP unless defined $cap && $cap =~ /^\d+$/ && $cap >= 44100;
    $cap = $max if $max < $cap;
    my $f44 = 44100;
    $f44 *= 2 while $f44 * 2 <= $cap;
    my $f48 = 48000;
    $f48 *= 2 while $f48 * 2 <= $cap;
    $f48 = $f44 if $f48 > $cap;
    return ( $f44, $f48 );
}

# The rate cap for a player: the lower of its output format's (WAV or FLAC) and the max chosen on the page.
sub cap {
    my ( $out, $max ) = @_;
    my $cap = ( $out // '' ) eq 'WAV' ? CAP_WAV : CAP;
    return ( $max && $max < $cap ) ? $max : $cap;
}

# The fixed target: the player's top rate, the higher of its two targets. A max between standard rates gets the
# highest standard rate below it.
sub top {
    my ( $f44, $f48 ) = @_;
    return ( $f44 // 0 ) > ( $f48 // 0 ) ? $f44 : $f48;
}

# The target for one track, from LMS's view of its rate: the 44.1k family when it divides by 11,025, else the 48k
# family (32k and 64k included). An unknown rate takes the 44.1k family, which still plays right.
sub pick {
    my ( $src, $f44, $f48 ) = @_;
    return ( defined $src && $src =~ /^\d+$/ && $src && $src % 11025 ) ? $f48 : $f44;
}

sub fill {
    my ( $command, $src ) = @_;
    $command =~ s/SQDSPUP_(\d+)_(\d+)/pick( $src, $1, $2 )/ge;
    return $command;
}

# The player's rate options, checked, since they end up in a shell command: target (@TARGETS, else family), max
# (@MAXRATES, else 0), DSD rate (@DSDRATES, else DSD64), and the filters.
sub options {
    my $prefs = shift || {};
    my $t = defined $prefs->{UpsampleTarget} ? lc "$prefs->{UpsampleTarget}" : '';
    $t = 'family' unless grep { $_ eq $t } @TARGETS;
    my $m = $prefs->{UpsampleMax};
    $m = ( defined $m && "$m" =~ /^\d+$/ && grep { $_ == $m } @MAXRATES ) ? 0 + $m : 0;
    my $d = $prefs->{UpsampleDSDRate};
    $d = ( defined $d && "$d" =~ /^\d+$/ && grep { $_ == $d } @DSDRATES ) ? 0 + $d : DEFAULT_DSDRATE;
    return ( target => $t, max => $m, dsdrate => $d );
}

# What the converter to DSD does with a DSD source: one of @DSDSOURCES, else upsample.
sub dsdSource {
    my $v = lc( ( shift || {} )->{UpsampleDSDSource} // '' );
    $v =~ s/^[ "]+|[ "]+$//g;
    return ( grep { $_ eq $v } @DSDSOURCES ) ? $v : 'upsample';
}

# Fills a rule's DSDPLACEHOLDER with the track's own DSD rate, or with the converter's if LMS's rate isn't a DSD rate.
sub fillDsd {
    my ( $command, $src ) = @_;
    my $own = ( defined $src && "$src" =~ /^\d+$/ && grep { $_ == $src } @DSDRATES ) ? 0 + $src : 0;
    $command =~ s/SQDSPDSD_(\d+)/$own || $1/ge;
    return $command;
}

# The Sample Rate Converter's mode, from the player's Upsample: 'on' is PCM (every track to its PCM target), 'dsd' is
# every PCM track to DSD (a DSD one as dsdSource says), anything else off (each track goes out as it is).
sub mode {
    my $v = lc( ( shift || {} )->{Upsample} // '' );
    return $v eq 'on' ? 'pcm' : $v eq 'dsd' ? 'dsd' : 'off';
}

# The resampler options for ffmpeg decoding DSD (a DFF): soxr where this ffmpeg has it, at precision 28, its own
# passband, linear phase, in 64-bit float throughout. Without soxr, '': ffmpeg's own resampler. The trailing space is
# the template's, so the rule without soxr reads as before.
sub dsdFilter {
    my $rate = shift;
    return '' unless soxr();
    return "-af aresample=$rate:resampler=soxr:precision=28:cheby=0:internal_sample_fmt=dblp ";
}

sub ffmpegPath { soxr(); return $FFMPEG }

sub soxr {
    return $SOXR if defined $SOXR;
    $FFMPEG = eval { Slim::Utils::Misc::findbin('ffmpeg') } || '';
    my $conf = $FFMPEG ? ( eval { _buildconf($FFMPEG) } // '' ) : '';
    $SOXR = ( $conf =~ /--enable-libsoxr\b/ ) ? $FFMPEG : '';
    return $SOXR;
}

sub _buildconf {
    my $bin = shift;
    return scalar `"$bin" -hide_banner -buildconf 2>&1`;
}

# Whether this player can upsample, and if not why ('', 'hook', 'nomax'), then its targets under $cap (default cap()).
sub available {
    my ( $client, $cap ) = @_;
    return ( 0, 'hook' ) unless $INSTALLED;
    my $max = ( defined $client && $client->can('maxSupportedSamplerate') ) ? $client->maxSupportedSamplerate() : 0;
    my @t = targets( $max, $cap );
    return ( 0, 'nomax' ) unless @t;
    return ( 1, '', @t );
}

# Wraps LMS's tokenizeConvertCommand2, which both its callers call fully qualified, so the wrap reaches them. It only
# touches a command carrying a placeholder, runs inside eval, and never hands the engine a placeholder: on any error
# the 44.1k-family target goes in, which still plays correctly.
#
# A track already at its target skips the resampler: LMS tokenizes the rule the player would have with Upsample off
# (Configuration::plainRule) instead, with that rule's own capabilities (LMS takes START and END from them). Both are
# swapped only for the call, so a seek or a resume comes through here again and is judged the same way.
sub install {
    return 1 if $INSTALLED;
    my $code = Slim::Player::TranscodingHelper->can('tokenizeConvertCommand2') or return 0;
    $orig = $code;
    no strict 'refs';
    no warnings 'redefine';
    *{'Slim::Player::TranscodingHelper::tokenizeConvertCommand2'} = \&_tokenize;
    $INSTALLED = 1;
    return 1;
}

sub _tokenize {
    my $t = $_[0];
    my $command;
    my $plain = eval { _plain($t) };
    if ($plain) {
        no warnings 'once';
        local $Slim::Player::TranscodingHelper::capabilities{ $t->{profile} } = $plain->[0];
        local $t->{command} = $plain->[1];
        $command = $orig->(@_);
    }
    else {
        $command = $orig->(@_);
    }

    if ( defined $command && index( $command, PLACEHOLDER ) >= 0 ) {
        my $src = eval { $_[0]->{sampleRate} };
        my $out = eval { fill( $command, $src ) };
        if ( defined $out && index( $out, PLACEHOLDER ) < 0 ) {
            $command = $out;
        }
        else {
            $command =~ s/SQDSPUP_(\d+)_\d+/$1/g;
        }
    }

    # the converter to DSD's source rate, for a DSD source the engine reads as PCM: the track's own DSD rate; on any
    # error the converter's, so the engine never gets the placeholder
    if ( defined $command && index( $command, DSDPLACEHOLDER ) >= 0 ) {
        my $src = eval { $_[0]->{sampleRate} };
        my $out = eval { fillDsd( $command, $src ) };
        if ( defined $out && index( $out, DSDPLACEHOLDER ) < 0 ) {
            $command = $out;
        }
        else {
            $command =~ s/SQDSPDSD_(\d+)/$1/g;
        }
    }

    # the D rule's filters: the player's PCM ones; on any error the defaults, so the engine never gets the placeholder
    if ( defined $command && index( $command, DFILTER ) >= 0 ) {
        my $f = eval { pcmFilters( Plugins::SqueezeDSP::Configuration::clientPrefs( Slim::Player::Client::getClient( $_[0]->{clientid} ) ) ) };
        $f = DEFAULT_FILTER_CD . ',' . DEFAULT_FILTER_HIRES unless defined $f && $f =~ $PAIR;
        my $d = DFILTER;
        $command =~ s/\Q$d\E/$f/g;
    }

    # PCM mode's WAV header states the length still to play, and the engine is told its input's frames where known
    # (WavLength.pm); our WAV rules only, and on any error the command stays as it was
    my $wav = eval { Plugins::SqueezeDSP::WavLength::apply( $command, $_[0], $_[1], $_[2] ) };
    $command = $wav if defined $wav;
    # the track's ReplayGain for the engine (Utils.pm withGain): our rules only, with the player's ReplayGain on. After
    # any error the engine has none and applies the fixed gain
    my $gain = eval { Plugins::SqueezeDSP::Utils::withGain( $_[0], $command ) };
    Plugins::SqueezeDSP::Utils::debug("withGain: $@") if $@;
    $command = $gain if defined $gain;
    # the engine's gapless note for this player (Gapless.pm): our rules only; the command isn't changed
    eval { Plugins::SqueezeDSP::Gapless::streamStart( $_[0], $command ) };
    # what the stream sends the player, for LMS 9.2's now playing (NowPlaying.pm); the command isn't changed
    eval { Plugins::SqueezeDSP::NowPlaying::streamStart( $_[0], $command ) };
    return $command;
}

# The track's own rate if it's already at its target (from the targets in the rule), else 0.
sub atTarget {
    my $t = shift;
    return 0 unless ref $t eq 'HASH';
    my ( $f44, $f48 ) = ( $t->{command} // '' ) =~ /SQDSPUP_(\d+)_(\d+)/ or return 0;
    my $src = $t->{sampleRate};
    return 0 unless defined $src && $src =~ /^\d+$/ && $src > 0;
    return pick( $src, $f44, $f48 ) == $src ? 0 + $src : 0;
}

# [ capabilities, command ] of the rule that stands in for this Upsample rule when the track is already at its target;
# undef if not ours, not at its target, or no plain rule found.
sub _plain {
    my $t = shift;
    atTarget($t) or return undef;
    my $client = Slim::Player::Client::getClient( $t->{clientid} ) or return undef;
    my $rule = Plugins::SqueezeDSP::Configuration::plainRule( $client, $t->{profile}, $t->{streamMode} ) or return undef;
    return index( $rule->[1], PLACEHOLDER ) < 0 ? $rule : undef;
}

1;
