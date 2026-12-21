package Plugins::SqueezeDSP::Status;
# Live figures for one player's SqueezeDSP page: what LMS is playing, what each stage of the pipeline does with it,
# and how fast the engine runs.
#
# - Signal rows (SRC, DSP, Output) are read from the command LMS built for the stream, so they show what actually runs,
#   on every OS. The Source row is the track as LMS handed it to our rule.
# - Speed is the engine's own figure, its working time only, so waiting for a stream doesn't lower it.
# - Stage costs (Debug tab) come from /proc, so Linux only. Elsewhere there is only the engine's own report.
# - A pipeline ends once the player has the whole track, so its last figures are kept with the stream they came from.
use strict;
use warnings;
use File::Spec;
use IO::Select ();
use JSON::XS ();
use List::Util qw(max);
use Scalar::Util qw(refaddr weaken);
use Time::HiRes ();

# tests point these at a fake /proc and LMS pid
our $PROC   = '/proc';
our $LMSPID = $$;
our $TICKS;    # clock ticks per second (usually 100)

# player id -> { engine => pid, pids => [ the pipeline's pids, in order ] }
my %cache;

# player id -> { stream => the stream measured (a weak reference, never kept alive), m => its last figures }
my %last;

# player id -> { speed, track }: the last speed, shown until a new pipeline has its own
my %lastSpeed;

# player id -> [ bytes LMS had taken from the engine, when that last changed ]: for Buffering
my %lastSent;

# Clock ticks per second, for /proc's CPU times.
sub clk_tck {
    return $TICKS //= ( eval { require POSIX; POSIX::sysconf( POSIX::_SC_CLK_TCK() ) } || 100 );
}

# Whether /proc can be read here (Linux).
sub available { return ( -d $PROC && -r "$PROC/uptime" ) ? 1 : 0 }

# Number of CPU cores, from /proc/stat; undef if unreadable.
sub cores {
    my $s = _slurp("$PROC/stat") // return undef;
    my $n = () = $s =~ /^cpu\d+\s/mg;
    return $n || undef;
}

# A whole file's text, or undef.
sub _slurp {
    my $f = shift;
    open( my $fh, '<', $f ) or return undef;
    local $/;
    my $s = <$fh>;
    close $fh;
    return $s;
}

# A process's command line, as a list.
sub _argv {
    my $pid = shift;
    my $s = _slurp("$PROC/$pid/cmdline");
    return () unless defined $s && length $s;
    $s =~ s/\0\z//;
    return split /\0/, $s;
}

# One process's state, parent, session, CPU ticks and start time; undef if it has gone.
sub _stat {
    my $pid = shift;
    my $s = _slurp("$PROC/$pid/stat");
    return undef unless defined $s;
    my $close = rindex( $s, ')' );    # the command name may hold ')' or spaces
    return undef if $close < 0;
    my @f = split ' ', substr( $s, $close + 1 );
    return undef unless @f > 19;
    return { state => $f[0], ppid => $f[1], session => $f[3], cpu => $f[11] + $f[12], start => $f[19] };
}

# A process's read and write byte counts.
sub _io {
    my $pid = shift;
    my $s = _slurp("$PROC/$pid/io");
    return {} unless defined $s;
    my %io = $s =~ /^(\w+):\s*(\d+)/mg;
    return \%io;
}

# Every process id on the machine.
sub _pids {
    opendir( my $dh, $PROC ) or return ();
    my @p = grep { /^\d+$/ } readdir $dh;
    closedir $dh;
    return @p;
}

# Whether this process is player $id's engine (its --clientid).
sub _isEngineOf {
    my ( $pid, $id ) = @_;
    my $want = '--clientid=' . lc $id;
    return scalar grep { lc($_) eq $want } _argv($pid);
}

# A process's children in start order, which for a pipeline is left to right.
# Uses the kernel's own list where it has one, else reads every process. Second value: 1 if the kernel's list was used.
sub _children {
    my $ppid = shift;
    my $s = _slurp("$PROC/$ppid/task/$ppid/children");
    return ( [ split ' ', $s ], 1 ) if defined $s;
    my %st = map { my $x = _stat($_); ( $x && $x->{ppid} == $ppid ) ? ( $_ => $x ) : () } _pids();
    return ( [ sort { $st{$a}{start} <=> $st{$b}{start} || $a <=> $b } keys %st ], 0 );
}

# Processes that could be an engine: LMS's children and theirs (LMS starts every pipeline through /bin/sh).
# Every process if the kernel keeps no child lists.
sub _candidates {
    my $s = _slurp("$PROC/$LMSPID/task/$LMSPID/children");
    return _pids() unless defined $s;
    my @kids = split ' ', $s;
    return ( @kids, map { @{ ( _children($_) )[0] } } @kids );
}

# Every process in LMS's session, pid => _stat. Finds a local file's pipeline, which outlives the shell that
# started it in the background.
sub _session {
    my $lms = _stat($LMSPID) or return {};
    my %s;
    for my $pid ( _pids() ) {
        my $x = _stat($pid);
        $s{$pid} = $x if $x && $x->{session} == $lms->{session};
    }
    return \%s;
}

# The pipe on one of a process's file descriptors, or undef.
sub _pipe {
    my ( $pid, $fd ) = @_;
    my $l = readlink("$PROC/$pid/fd/$fd");
    return ( defined $l && $l =~ /^pipe:\[(\d+)\]$/ ) ? $1 : undef;
}

# Puts a pipeline in order once its shell has gone, by matching each stage's output pipe to the next one's input.
# Returns the pids, first stage first.
sub _chain {
    my ( $engine, @pool ) = @_;
    my ( %writes, %reads );
    for my $p (@pool) {
        my $o = _pipe( $p, 1 );
        my $i = _pipe( $p, 0 );
        $writes{$o} //= $p if defined $o;
        $reads{$i}  //= $p if defined $i;
    }
    my @chain = ($engine);
    my %seen = ( $engine => 1 );
    while ( defined( my $i = _pipe( $chain[0], 0 ) ) ) {
        my $p = $writes{$i};
        last unless defined $p && !$seen{$p}++;
        unshift @chain, $p;
    }
    while ( defined( my $o = _pipe( $chain[-1], 1 ) ) ) {
        my $p = $reads{$o};
        last unless defined $p && !$seen{$p}++;
        push @chain, $p;
    }
    return @chain;
}

# The pids of this player's running pipeline, in order; empty if none runs.
# - If two engines overlap at a track change, the newest wins.
# - The engine is remembered between polls, checked by start time and parent so a reused pid isn't taken for it.
# - Where the kernel lists children, stages are read again each poll, so one still starting isn't missed.
# $streaming 0: LMS holds no stream for the player, so nothing is searched (saves reading every process on each poll
# of an idle player). undef: not known, search anyway.
sub pipelinePids {
    my ( $id, $streaming ) = @_;
    my $c = $cache{$id};
    if ($c) {
        my $st = _isEngineOf( $c->{engine}, $id ) ? _stat( $c->{engine} ) : undef;
        undef $c unless $st && $st->{state} ne 'Z' && $st->{start} == $c->{start} && $st->{ppid} == $c->{ppid};
    }
    unless ($c) {
        delete $cache{$id};
        return () if defined $streaming && !$streaming;
        my %start;
        my @found = grep { _isEngineOf( $_, $id ) } _candidates();
        @found = grep { _isEngineOf( $_, $id ) } keys %{ _session() } unless @found;
        for my $pid (@found) {
            my $st = _stat($pid) or next;
            next if $st->{state} eq 'Z';
            $start{$pid} = $st;
        }
        return () unless %start;
        my ($engine) = sort { $start{$b}{start} <=> $start{$a}{start} || $b <=> $a } keys %start;
        $c = $cache{$id} = { engine => $engine, start => $start{$engine}{start}, ppid => $start{$engine}{ppid} };
    }
    my $ppid = $c->{ppid};
    return ( $c->{engine} ) if !$ppid || $ppid == $LMSPID;
    my $shell = _stat($ppid);
    if ( $shell && $shell->{ppid} == $LMSPID ) {
        if ( !$c->{pids} || $c->{kernel} ) {
            my ( $pids, $kernel ) = _children($ppid);
            @$c{qw(pids kernel)} = ( $pids, $kernel );
        }
        return ( grep { $_ == $c->{engine} } @{ $c->{pids} } ) ? @{ $c->{pids} } : ( $c->{engine} );
    }
    # the shell has gone: its stages are the engine's siblings in LMS's session
    $c->{pids} //= do {
        my $s = _session();
        [ _chain( $c->{engine}, grep { $s->{$_}{ppid} == $ppid } keys %$s ) ];
    };
    return @{ $c->{pids} };
}

# Drops everything remembered for a player (tests start each case clean).
sub forget { delete $cache{ $_[0] }; delete $last{ $_[0] }; delete $lastSent{ $_[0] }; delete $lastSpeed{ $_[0] } }

# A stage's program name, without folder or .exe.
sub _bin {
    my $bin = lc( ( split m{[/\\]}, $_[0][0] // '' )[-1] // '' );
    $bin =~ s/\.exe$//;
    return $bin;
}

# What a stage does (dsp, soxr, flac-enc ...), from its command line.
sub _role {
    my ( $argv, $isEngine ) = @_;
    return 'dsp' if $isEngine;
    my $bin = _bin($argv);
    my $args = join( ' ', @$argv[ 1 .. $#$argv ] );
    if ( $bin eq 'ffmpeg' ) {
        # the DSD rule's ffmpeg decodes a DSF or DFF file, and resamples it with soxr
        return 'dsd'     if grep { $argv->[ $_ - 1 ] eq '-i' && $argv->[$_] =~ /\.(?:dsf|dff)$/i } 2 .. $#$argv;
        return 'soxr'    if $args =~ /aresample=\d+:resampler=soxr/;
        return 'level'   if $args =~ /-af volume=\d/;
        return 'ffmpeg';
    }
    if ( $bin eq 'sox' ) {
        # the DSD rule's sox (no ffmpeg on the server) decodes and resamples
        return 'dsd'     if grep { $argv->[ $_ - 1 ] eq '-t' && $argv->[$_] =~ /^(?:dsf|dff)$/ } 2 .. $#$argv;
        return 'soxrate' if $args =~ / rate (?:-[A-Za-z][^ ]*(?: \d+(?:\.\d+)?)? )*\d+$/ && $args =~ / -d \d+/;
        # a reduced stream's Vorbis encoder
        return 'ogg-enc' if $args =~ / -t ogg -C \S+ -(?: |$)/;
        return 'sox';
    }
    # the DSD rule's dsdplay (no ffmpeg on the server) decodes and resamples
    return 'dsd'      if $bin eq 'dsdplay';
    # a reduced stream's MP3 and Opus encoders; lame with --decode is a decoder
    return 'mp3-enc'  if $bin eq 'lame' && $args !~ /(?:^| )--decode(?: |$)/;
    return 'opus-enc' if $bin eq 'opusenc';
    return 'flac-dec' if $bin eq 'flac' && $args =~ /(?:^| )-d/;
    return 'flac-enc' if $bin eq 'flac';
    return $bin;
}

# The engine's --name=value arguments, names lower-cased.
sub _engineArgs {
    my $argv = shift;
    my %a;
    for (@$argv) { $a{ lc $1 } = $2 if /^--(\w+)=(.*)$/ }
    return \%a;
}

# What the resampler stage was told: tool, target rate, precision, phase and filter shape; undef if none can be read.
# Covers soxr (in ffmpeg or dsdplay), sox's rate, and the engine's own DSD decode.
sub _resampler {
    my @stages = @_;
    for my $s (@stages) {
        my $args = join( ' ', @{ $s->{argv} } );
        # the engine decoding DSD itself: its target rate, and its low-pass and gain if the command gives them
        # (else _dsdSettings fills in the player's)
        if ( $s->{role} eq 'dsp' ) {
            my $a = _engineArgs( $s->{argv} );
            if ( uc( $a->{formatin} // '' ) eq 'DSD' && ( $a->{samplerate} // '' ) =~ /^(?:\d+|native)$/i ) {
                # native: no rate change, the DSP runs at the DSD rate (the caller fills in the target)
                my $native = $a->{samplerate} !~ /^\d+$/;
                return { tool => 'decoder', phase => 'linear', dsd => 1,
                         ( $native ? ( native => 1 ) : ( target => 0 + $a->{samplerate} ) ),
                         ( ( $a->{dsdcutoff} // '' ) =~ /^\d+(?:\.\d+)?$/ ? ( cutoff => 0 + $a->{dsdcutoff} ) : () ),
                         ( ( $a->{dsdgain} // '' ) =~ /^-?\d+(?:\.\d+)?$/ ? ( gain => 0 + $a->{dsdgain} ) : () ) };
            }
        }
        if ( ( $s->{role} eq 'soxr' || $s->{role} eq 'dsd' )
             && $args =~ /aresample=(\d+):resampler=soxr:precision=(\d+):cheby=(\d)(?::cutoff=([\d.]+))?/ ) {
            return { tool => 'soxr', phase => 'linear', target => 0 + $1, precision => 0 + $2, steep => 0 + $3,
                     passband => defined $4 ? 0 + $4 : 0, ( $s->{role} eq 'dsd' ? ( dsd => 1 ) : () ) };
        }
        if ( $s->{role} eq 'dsd' && _bin( $s->{argv} ) eq 'sox' && $args =~ / rate -v -L (\d+)$/ ) {
            return { tool => 'sox', phase => 'linear', target => 0 + $1, passband => 0, steep => 0, dsd => 1 };
        }
        if ( $s->{role} eq 'dsd' && _bin( $s->{argv} ) eq 'dsdplay' && join( ' ', map { $_ // '' } @{ $s->{argv} }[ 1, 2 ] ) eq '-R vL' ) {
            # the first -r is the rate (the file comes last)
            my ($r) = map { $s->{argv}[ $_ + 1 ] } grep { $s->{argv}[$_] eq '-r' } 3 .. $#{ $s->{argv} } - 1;
            return { tool => 'soxr', phase => 'linear', target => 0 + $r, precision => 28, passband => 0, steep => 0, dsd => 1 }
                if defined $r && $r =~ /^\d+$/;
        }
        if ( $s->{role} eq 'soxrate' && $args =~ / rate (.*) (\d+)$/ ) {
            my ( $o, $target ) = ( $1, 0 + $2 );
            my ($p) = $o =~ /-d (\d+)/;
            my ($b) = $o =~ /-B ([\d.]+)/;
            return { tool => 'sox', target => $target, precision => defined $p ? 0 + $p : undef,
                     phase => $o =~ /(?:^| )-M(?: |$)/ ? 'minimum' : $o =~ /(?:^| )-I(?: |$)/ ? 'intermediate' : 'linear',
                     passband => defined $b ? $b / 100 : 0, steep => ( $o =~ /(?:^| )-f(?: |$)/ && $o =~ /(?:^| )-t(?: |$)/ ) ? 1 : 0 };
        }
    }
    return undef;
}

# The engine's own PCM upsampling (--upsample, --upfilter): the target rate and the filter that ran; undef if none.
# --upfilter holds two filters, one for sources up to 48 kHz and one for hi-res; one value serves both. A missing or
# unknown filter means the engine's defaults. Going down, a leaky filter (halfband, slow, non-ringing) runs as Kaiser
# short in its phase, as the engine does.
my $PHASE  = qr/(?:lin|int80|int70|int|min)/;
my $FILTER = qr/(?:(?:short|long|xlong|gauss-(?:short|medium|long)|halfband|slow)-$PHASE|nonring)/;
sub _engineUp {
    my ( $a, $rate ) = @_;
    return undef unless ( $a->{upsample} // '' ) =~ /^\d+$/ && uc( $a->{formatin} // '' ) ne 'DSD';
    return undef if defined $rate && $rate == $a->{upsample};
    my @f = map { lc } split /,/, ( $a->{upfilter} // '' ), -1;
    @f = ( $f[0] ) x 2 if @f == 1;
    @f = ( 'short-int80', 'short-lin' ) unless @f == 2 && !grep { !/^$FILTER$/ } @f;
    my $f = ( defined $rate && $rate > 48000 ) ? $f[1] : $f[0];
    $f = 'short-' . ( $f =~ /-($PHASE)$/ ? $1 : 'lin' ) if defined $rate && $rate > $a->{upsample} && $f =~ /^(?:halfband|slow|nonring)\b/;
    my ( $fam, $len, $ph ) = $f eq 'nonring' ? ( 'nonring', undef, undef )
                           : $f =~ /^(gauss|halfband|slow)-(?:(short|medium|long)-)?($PHASE)$/ ? ( $1, $2, $3 )
                           : $f =~ /^(short|long|xlong)-($PHASE)$/ ? ( 'kaiser', $1, $2 ) : ();
    return { tool => 'engine', target => 0 + $a->{upsample}, filter => $f, family => $fam, len => $len,
             phase => defined $ph ? { lin => 'linear', int => 'intermediate', min => 'minimum', int80 => 'intermediate80',
                                      int70 => 'intermediate70' }->{$ph} : undef };
}

# The output format, from the last stage: FLAC, WAV (engine or sox), DSF (the engine's native DSD out), or a reduced
# stream (MP3, Opus, Ogg Vorbis; reduced => 1). $dsf: DSF out's DSD rate and modulator.
sub _output {
    my ( $last, $engineArgs, $dsf ) = @_;
    my $rate = $engineArgs->{samplerate};
    my $args = join( ' ', @{ $last->{argv} || [] } );
    if ( $last->{role} eq 'mp3-enc' ) {
        my ($kbps) = $args =~ /(?:^| )(?:--abr|-b) (\d+)(?: |$)/;
        return { format => 'MP3', kbps => defined $kbps ? 0 + $kbps : undef, reduced => 1 };
    }
    if ( $last->{role} eq 'opus-enc' ) {
        my ($kbps) = $args =~ /(?:^| )--bitrate[ =](\d+)(?: |$)/;
        return { format => 'Opus', kbps => defined $kbps ? 0 + $kbps : undef, rate => 48000, reduced => 1 };
    }
    if ( $last->{role} eq 'ogg-enc' ) {
        my ($q)    = $args =~ / -t ogg -C (\S+) /;
        my ($down) = $args =~ / rate -v (\d+)\s*$/;
        return { format => 'Ogg Vorbis', quality => $q, rate => $down ? 0 + $down : $rate, reduced => 1 };
    }
    return { format => 'FLAC', bits => 24, rate => $rate } if $last->{role} eq 'flac-enc';
    if ( $last->{role} eq 'sox' ) {
        my ($down) = $args =~ / rate -v (\d+)\s*$/;
        return { format => ( $args =~ / -t flac / ? 'FLAC' : 'WAV' ), bits => 24, rate => $down ? 0 + $down : $rate };
    }
    return { format => 'DSF', dsd => ( $dsf || {} )->{rate}, mod => ( $dsf || {} )->{mod} }
        if $last->{role} eq 'dsp' && uc( $engineArgs->{formatout} // '' ) eq 'DSF';
    return { format => ( ( $engineArgs->{formatout} // '' ) eq 'FLC' ? 'FLAC' : 'WAV' ), bits => $engineArgs->{bitsout} // 24, rate => $rate }
        if $last->{role} eq 'dsp';
    return undef;
}

# The rate the engine reads, and the rate its DSP runs at (the --upsample target, else the input rate).
# $fallbackRate is used for native DSD and for a command that states no rate.
sub _rates {
    my ( $a, $fallbackRate ) = @_;
    my $native = lc( $a->{samplerate} // '' ) eq 'native';
    my $rate = $native ? $fallbackRate : $a->{samplerate} // $fallbackRate;
    my $dspRate = ( $a->{upsample} // '' ) =~ /^\d+$/ && uc( $a->{formatin} // '' ) ne 'DSD' ? 0 + $a->{upsample} : $rate;
    return ( $rate, $dspRate );
}

# Splits a command line as the shell would: one argv per pipeline stage, quotes removed. LMS's trailing ' &' or ' |'
# is dropped.
sub stagesOf {
    my $command = shift // '';
    $command =~ s/\s*&?\s*\|?\s*$//s;
    my ( @stages, @words, $word, $q );
    my @c = split //, $command;
    for ( my $i = 0; $i < @c; $i++ ) {
        my $ch = $c[$i];
        if ( defined $q ) {
            if ( $ch eq $q ) { undef $q }
            elsif ( $q eq '"' && $ch eq '\\' && $i < $#c && $c[ $i + 1 ] =~ /[\$`"\\]/ ) { $word .= $c[ ++$i ] }
            else { $word .= $ch }
        }
        elsif ( $ch eq '"' || $ch eq "'" ) { $q = $ch; $word //= '' }
        elsif ( $ch eq '\\' && $i < $#c ) { $word .= $c[ ++$i ] }
        elsif ( $ch =~ /\s/ || $ch eq '|' ) {
            push @words, $word if defined $word;
            undef $word;
            if ( $ch eq '|' ) { push @stages, [@words] if @words; @words = () }
        }
        else { $word .= $ch }
    }
    push @words, $word if defined $word;
    push @stages, [@words] if @words;
    return @stages;
}

# What one of our commands sends the player (fromCommand's output), or undef if it has no engine for player $id.
sub streamOutput {
    my $r = fromCommand(@_);
    return $r ? $r->{output} : undef;
}

# The engine's arguments as it actually runs them, for DSD in and DSF out: DSD gain is 0 unless given (the player's
# setting is for DSD to PCM), and native to a lower DSD rate runs at 352.8k (nothing of ours takes DSD down a rate).
sub _asRun {
    my ( $argv, $srcRate, $client ) = @_;
    my $a = _engineArgs($argv);
    return $argv unless uc( $a->{formatin} // '' ) eq 'DSD' && uc( $a->{formatout} // '' ) eq 'DSF';
    my @v = @$argv;
    push @v, '--dsdgain=0' unless defined $a->{dsdgain};
    if ( lc( $a->{samplerate} // '' ) eq 'native' && ( $srcRate // '' ) =~ /^\d+$/ ) {
        my $out = _dsdOut( $client, $srcRate, $a )->{rate};
        @v = map { /^--samplerate=/i ? '--samplerate=352800' : $_ } @v if $out && $out < $srcRate;
    }
    return \@v;
}

# The Signal tab's rows (resampler, DSP, output) from the command LMS built for a stream. Needs no /proc, so works
# on every OS. undef if the command has no engine for player $id. $srcRate and $srcChannels fill in what a command
# doesn't state (an engine reading a file's own header).
sub fromCommand {
    my ( $command, $id, $srcRate, $client, $srcChannels ) = @_;
    my $want = '--clientid=' . lc( $id // '' );
    my ( @stages, $a );
    for my $argv ( stagesOf($command) ) {
        my $isEngine = scalar grep { lc($_) eq $want } @$argv;
        $argv = _asRun( $argv, $srcRate, $client ) if $isEngine;
        $a = _engineArgs($argv) if $isEngine;
        push @stages, { argv => $argv, role => _role( $argv, $isEngine ) };
    }
    return undef unless $a;
    my ( $rate, $dspRate ) = _rates( $a, $srcRate );
    my $dsf = uc( $a->{formatout} // '' ) eq 'DSF' ? _dsdOut( $client, $srcRate, $a ) : undef;
    my $res = _resampler(@stages) // _engineUp( $a, $rate );
    $res->{target} = $rate if $res && $res->{native} && defined $rate && $rate =~ /^\d+$/;
    _dsdSettings( $client, $res ) if ( ( $res || {} )->{tool} // '' ) eq 'decoder';
    return { resampler => $res, dsp => { rate => $dspRate, bitsin => $a->{bitsin}, float => ( ( $a->{bitsin} // 0 ) == 32 ? 1 : 0 ),
                                         channels => $a->{channels} // ( $srcChannels || 2 ) },
             output => _output( $stages[-1], { %$a, samplerate => $dspRate }, $dsf ) };
}

# Measures this player's running pipeline: each stage's role and CPU, the engine's speed, its settings and the audio
# processed so far. Without /proc, the engine's own report only. $fallbackRate: the track's rate, for a command that
# states none. $dsdOut: works out DSF out's rate and modulator.
sub measure {
    my ( $id, $fallbackRate, $streaming, $dsdOut ) = @_;
    return _reportOnly($id) unless available();
    my @pids = pipelinePids( $id, $streaming );
    return { running => 0 } unless @pids;

    my $tck = clk_tck();
    my ( @stages, $engineIdx );
    for my $pid (@pids) {
        my $st = _stat($pid) or next;
        next if $st->{state} eq 'Z';
        my @argv = _argv($pid) or next;
        my $isEngine = _isEngineOf( $pid, $id );
        $engineIdx = scalar @stages if $isEngine;
        push @stages, { pid => $pid, argv => \@argv, role => _role( \@argv, $isEngine ), cpu => $st->{cpu} / $tck,
                        start => $st->{start} / $tck, io => _io($pid) };
    }
    return { running => 0 } unless defined $engineIdx;

    my $e = $stages[$engineIdx];
    my $a = _engineArgs( $e->{argv} );
    my ( $rate, $dspRate ) = _rates( $a, $fallbackRate );
    my $ch = $a->{channels} // 2;

    # audio processed: the bytes through the engine's output pipe, as WAV at the rate the engine writes
    my $audio;
    my $outWav = ( $a->{formatout} // 'WAV' ) eq 'WAV';
    my $outRate = _faadRate( $a, $stages[ $engineIdx - 1 ], $dspRate, $engineIdx );
    if ( $outWav && $outRate && $ch ) {
        my $bps = $outRate * $ch * ( ( $a->{bitsout} // 24 ) / 8 );
        my $next = $stages[ $engineIdx + 1 ];
        my $bytes = $next ? $next->{io}{rchar} : $e->{io}{wchar};
        $audio = max( 0, ( $bytes // 0 ) - 44 ) / $bps if defined $bytes;
    }
    # the engine encoding FLAC itself: count the raw PCM going in instead
    if ( !defined $audio && ( $a->{formatin} // '' ) eq 'PCM' && $rate && $ch && $a->{bitsin} && $engineIdx > 0 ) {
        my $bytes = $stages[ $engineIdx - 1 ]{io}{wchar};
        $audio = $bytes / ( $rate * $ch * ( $a->{bitsin} / 8 ) ) if defined $bytes;
    }
    # DSF out: the engine writes the file itself (92-byte header, then 1 bit per sample per channel), so its own
    # write count is the audio
    my $dsf;
    if ( uc( $a->{formatout} // '' ) eq 'DSF' ) {
        $dsf = ref $dsdOut eq 'CODE' ? $dsdOut->( $fallbackRate, $a ) : undef;
        my $bytes = $e->{io}{wchar};
        $audio = max( 0, $bytes - 92 ) / ( $dsf->{rate} * $ch / 8 )
            if $dsf && $dsf->{rate} && $ch && defined $bytes && $engineIdx == $#stages;
    }

    # CPU per second of audio, not of wall time: a pipeline runs flat out until the player's buffer is full, so wall
    # time would overstate its cost. The page shows each stage's share instead; this total is in the status only
    my $cpuAll = 0;
    $cpuAll += $_->{cpu} for @stages;

    my $es = _engineSpeed( $id, $e->{pid} ) || {};
    my @out = map { { role => $_->{role}, cpu => sprintf( '%.2f', $_->{cpu} ) + 0 } } @stages;
    my $res = _resampler(@stages) // _engineUp( $a, $rate );
    $res->{target} = $rate if $res && $res->{native} && defined $rate && $rate =~ /^\d+$/;

    return {
        running   => 1,
        audio     => defined $audio ? sprintf( '%.1f', $audio ) + 0 : undef,
        cpu       => ( defined $audio && $audio > 0 ) ? sprintf( '%.1f', 100 * $cpuAll / $audio ) + 0 : undef,
        cores     => cores(),
        realtime  => $es->{speed},
        busiest   => $es->{stage},
        stage_ms  => $es->{stages},
        stages    => \@out,
        resampler => $res,
        dsp       => { rate => $dspRate, bitsin => $a->{bitsin}, float => ( ( $a->{bitsin} // 0 ) == 32 ? 1 : 0 ), channels => $ch },
        output    => _output( $stages[-1], { %$a, samplerate => $dspRate }, $dsf ),
    };
}

# The rate the engine writes at, for counting its audio. Behind faad's WAV header (the AAC rule) the command states no
# rate, so LMS's is all there is, but faad doubles any AAC at 24 kHz or under (implicit SBR): that rate doubled. Only
# the count: the Signal tab's rows keep LMS's rate. With --upsample or a stated rate, $rate as it came.
sub _faadRate {
    my ( $a, $before, $rate, $engineIdx ) = @_;
    return $rate if defined $a->{samplerate} || defined $a->{upsample} || !$engineIdx || !$before;
    return $rate unless _bin( $before->{argv} ) eq 'faad' && grep { $_ eq '-w' } @{ $before->{argv} };
    return ( ( $rate // '' ) =~ /^\d+$/ && $rate <= 24000 ) ? $rate * 2 : $rate;
}

# Reads the speed file the engine writes for this player every second.
# Returns (report, its age in seconds), or nothing if there's no file.
sub _speedReport {
    my ($id) = @_;
    my $dir = $Plugins::SqueezeDSP::Plugin::pluginTempDataDir;
    return unless defined $dir && length $dir;
    ( my $clean = $id ) =~ tr/:-/__/;
    my $file = File::Spec->catfile( $dir, "speed_$clean.json" );
    my $raw = _slurp($file);
    return unless defined $raw;
    my $j = eval { JSON::XS::decode_json($raw) };
    return unless ref $j eq 'HASH';
    my $mtime = ( stat $file )[9];
    return ( $j, defined $mtime ? time - $mtime : undef );
}

# The speed figures from this engine's report (_figures); ignores a report left by an earlier engine.
sub _engineSpeed {
    my ( $id, $pid ) = @_;
    return undef unless defined $pid;
    my ($j) = _speedReport($id);
    return undef unless $j && ( $j->{pid} // 0 ) == $pid;
    return _figures($j);
}

# Turns a speed report into { speed, busiest stage, each stage's time }.
# Speed needs 2 s of audio first. undef if the engine measured nothing (it doesn't when it encodes FLAC itself).
sub _figures {
    my ($j) = @_;
    my $speed = ( ( $j->{busy} // 0 ) > 0 && ( $j->{audio} // 0 ) >= 2 ) ? sprintf( '%.1f', $j->{audio} / $j->{busy} ) + 0 : undef;
    my $stage = ( defined $j->{stage} && !ref $j->{stage} && $j->{stage} =~ /^([a-z]+)/ ) ? $1 : undef;
    # each stage's ms of work per second of audio: for tests, not shown on the page
    my @ms = map { { name => $_->{name}, ms => $_->{ms} + 0 } }
      grep { ref $_ eq 'HASH' && defined $_->{name} && !ref $_->{name} && defined $_->{ms} && !ref $_->{ms} && $_->{ms} =~ /^\d+(?:\.\d+)?$/ }
      ( ref $j->{stages} eq 'ARRAY' ? @{ $j->{stages} } : () );
    return ( defined $speed || defined $stage || @ms ) ? { speed => $speed, stage => $stage, stages => ( @ms ? \@ms : undef ) } : undef;
}

# Without /proc (macOS, Windows): the engine's own report, if written in the last $FRESH seconds.
# Speed and busiest stage only; no per-stage costs.
our $FRESH = 3;

sub _reportOnly {
    my ($id) = @_;
    my ( $j, $age ) = _speedReport($id);
    return { running => 0 } unless $j && defined $age && $age <= $FRESH;
    my $f = _figures($j) || {};
    return { running => 1, realtime => $f->{speed}, busiest => $f->{stage}, stage_ms => $f->{stages} };
}

# What LMS's status query says is playing: mode, title, artist and format, titles as the service gives them.
# With $index: that queue entry instead (the track LMS streams ahead).
sub _now {
    my ( $client, $index ) = @_;
    my $r = eval { Slim::Control::Request::executeRequest( $client, [ 'status', $index // '-', 1, 'tags:aITo' ] ) };
    my $res = ( $r && eval { $r->getResults } ) || {};
    my $t = ( ref $res->{playlist_loop} eq 'ARRAY' && $res->{playlist_loop}[0] ) || {};
    my %n = ( mode => $res->{mode} // 'stop' );
    for ( [ title => 'title' ], [ artist => 'artist' ], [ type => 'type' ], [ rate => 'samplerate' ], [ bits => 'samplesize' ] ) {
        my ( $k, $from ) = @$_;
        $n{$k} = $t->{$from} if defined $t->{$from} && length $t->{$from};
    }
    # the replay gain on the playing track; LMS gives it for the playing one only
    $n{replay_gain} = 0 + $res->{replay_gain}
        if !defined $index && defined $res->{replay_gain} && $res->{replay_gain} =~ /^\s*-?\d+(?:\.\d+)?\s*$/;
    return \%n;
}

# Whether LMS streamed this song through one of our rules: transcoded, by a rule that runs our engine.
# For a pipeline that ended before the page saw it run (a short track, or the page opened near a track's end).
sub _ourRule {
    my ( $client, $song ) = @_;
    return 0 unless $song && eval { $song->_transcoded };
    my $in  = eval { $song->wantFormat } // '';
    my $out = eval { $song->streamformat } // '';
    return 0 unless length $in && length $out;
    my $id    = lc $client->id;
    my $tag   = '[' . ( $Plugins::SqueezeDSP::Plugin::convolver // 'SqueezeDSP' ) . ']';
    my $table = \%Slim::Player::TranscodingHelper::commandTable;
    for my $profile ( keys %$table ) {
        return 1 if $profile =~ /^\Q$in\E-\Q$out\E-.+-\Q$id\E(?:-\d+)?$/ && index( $table->{$profile} // '', $tag ) >= 0;
    }
    return 0;
}

# Whether LMS has read the playing track's whole stream: it has moved on to the next track's, or reached this one's
# end (STREAMOUT, or IDLE still holding the stream: every other way to IDLE drops the stream first).
sub _sent {
    my ( $controller, $playing, $streaming ) = @_;
    return 0 unless ref $streaming;
    return 1 if refaddr($streaming) != refaddr($playing);
    return 1 if eval { $controller->isStreamout };
    my $stream = eval { $controller->songStreamController };
    my $song   = ref $stream ? eval { $stream->song } : undef;
    return 0 unless ref $song && refaddr($song) == refaddr($playing);
    my $state = eval { $controller->_getStreamingState };
    my $idle  = eval { Slim::Player::StreamingController::IDLE() };
    return ( defined $state && defined $idle && $state == $idle ) ? 1 : 0;
}

# The page's status for one player: what's playing, the pipeline's figures and the Signal rows.
sub report {
    my $client = shift;
    my $id = $client->id;
    my $now = _now($client);
    my $playing   = eval { $client->playingSong };
    my $streaming = eval { $client->streamingSong };
    my $controller = eval { $client->controller };
    my $stream     = eval { $controller->songStreamController };

    # gapless: LMS already streams the next track, so the running pipeline is that track's
    my $next;
    if ( ref $playing && ref $streaming && refaddr($playing) != refaddr($streaming) ) {
        my $index = eval { $streaming->index };
        if ( defined $index ) {
            $next = _now( $client, $index );
            delete $next->{mode};
        }
    }

    # whether LMS holds a stream for the player (undef if it can't say)
    my $m = measure( $id, ( $next || $now )->{rate}, ref $controller ? ( ref $stream ? 1 : 0 ) : undef, sub { _dsdOut( $client, @_ ) } );
    if ( $m->{running} ) {
        # the speed, or the last one with its track's title (a gapless change has none for its first seconds)
        if ( defined $m->{realtime} ) {
            $lastSpeed{$id} = { speed => $m->{realtime}, track => ( $next || $now )->{title} };
        }
        elsif ( my $f = $lastSpeed{$id} ) {
            $m->{realtime}      = $f->{speed};
            $m->{realtime_from} = $f->{track} // '';
        }
        $last{$id} = { stream => $stream, m => {%$m} };
        weaken( $last{$id}{stream} ) if ref $stream;
    }
    elsif ( ref $playing && $now->{mode} ne 'stop' && _sent( $controller, $playing, $streaming ) ) {
        # no pipeline, but the whole track has been sent: its last figures, if they came from this same stream
        my $mem  = $last{$id};
        my $song = ref $stream ? eval { $stream->song } : undef;
        if ( $mem && ref $mem->{stream} && ref $stream && refaddr( $mem->{stream} ) == refaddr($stream)
             && ref $song && refaddr($song) == refaddr($playing) ) {
            $m = { %{ $mem->{m} }, running => 0, finished => 1 };
        }
        elsif ( _ourRule( $client, $playing ) ) {
            $m->{finished} = 1;
        }
    }
    # the Signal rows: from the command LMS built for the playing track's stream, kept per queued song, so they change
    # only at the track change. Source is the track as LMS handed it to us, not now playing (for our stream, that is
    # what we send the player). None if nothing plays or the track isn't ours
    my $s = _plays( $now, $playing, $id );
    $s = 0 if $s && !_ourRule( $client, $playing );    # re-opened on LMS's own route ('-' builds no command of ours)
    my $r = $s ? _commandRows( $client, $s ) : undef;
    if ($r) {
        @$m{qw(resampler dsp output)} = @$r{qw(resampler dsp output)};
        my $src = $s->{source} || {};
        defined $src->{rate} ? ( $now->{rate} = $src->{rate} ) : delete $now->{rate};
        defined $src->{bits} ? ( $now->{bits} = $src->{bits} ) : delete $now->{bits};
    }
    else {
        # no rows: no Source row either; now playing's figures would be our output, not the source
        delete @$m{qw(resampler dsp output)};
        delete @$now{qw(type rate bits)};
    }
    # Buffering: playing, LMS has taken nothing from the engine for 2 s, and the engine has nothing ready. A file's
    # engine always has output ready, so a file shows it only if its decoder stalls. Not for live radio (no length, it
    # sends in its own time), nor once LMS has closed its reader at the stream's end (a closed one reads as empty)
    # our engine's output as LMS reads it: its Pipeline's reader, else (a local file, opened with no Pipeline) the handle
    # itself, as LMS's Source.pm does; not on Windows, where that handle is a pipe, which select cannot read
    my $out  = eval { my $h = $stream->streamHandler; ${*$h}{pipeline_reader} || ( $^O =~ /MSWin/ ? undef : $h ) };
    my $sent = eval { $controller->master->streamBytes } // 0;
    my $t    = Time::HiRes::time();
    $lastSent{$id} = [ $sent, $t ] unless $lastSent{$id} && $lastSent{$id}[0] == $sent;
    $now->{mode} = 'buffering'
      if $now->{mode} eq 'play' && $m->{running} && $out && defined eval { fileno $out } && eval { $streaming->duration }
      && $t - $lastSent{$id}[1] >= 2 && !IO::Select->new($out)->can_read(0);
    return { now => $now, pipeline => $m };
}

# The playing song's stream of ours (Gapless::streamOf) while LMS has it playing or paused; else 0. Not when stopped,
# failed or finished. While it starts, only if it played before (a seek, a save's restart, a resume), so a play that
# never starts shows nothing and a restart doesn't blink.
sub _plays {
    my ( $now, $song, $id ) = @_;
    my $mode = $now->{mode} // 'stop';
    return 0 unless ref $song && $mode ne 'stop';
    my $st = eval { $song->status };
    return 0 if defined $st && ( $st == Slim::Player::Song::STATUS_FAILED() || $st == Slim::Player::Song::STATUS_FINISHED() );
    my $s = Plugins::SqueezeDSP::Gapless::streamOf( $id, $song ) or return 0;
    return $s unless defined $st;
    if ( $st == Slim::Player::Song::STATUS_PLAYING() ) {
        $s->{played} = 1;
        return $s;
    }
    return $s if $mode eq 'pause' || $s->{played};
    return 0;
}

# The Signal rows for one of our streams (fromCommand), read once and kept on the entry. A read that fails isn't kept,
# so the next poll tries again.
sub _commandRows {
    my ( $client, $s ) = @_;
    unless ( $s->{rows} ) {
        my $src  = $s->{source} || {};
        my $read = eval { fromCommand( $s->{command}, $client->id, $src->{rate}, $client, $src->{channels} ) };
        return undef if $@;
        $s->{rows} = { read => $read };
    }
    return $s->{rows}{read};
}

# The engine's DSD decode settings: low-pass and gain from the command, else the player's, else the engine's defaults
# (30 kHz, 0 dB) for a value out of range.
sub _dsdSettings {
    my ( $client, $r ) = @_;
    my $p = eval { Plugins::SqueezeDSP::Configuration::clientPrefs($client) } || {};
    my $num = sub { my $v = shift; ( defined $v && $v =~ /^\s*(-?\d+(?:\.\d+)?)\s*$/ ) ? 0 + $1 : undef };
    unless ( defined $r->{cutoff} ) {
        my $c = $num->( $p->{DSDCutoff} );
        $r->{cutoff} = ( defined $c && ( $c == 0 || ( $c > 20000 && $c <= 60000 ) ) ) ? $c : 30000;
    }
    unless ( defined $r->{gain} ) {
        my $g = $num->( $p->{DSDGain} );
        $r->{gain} = ( defined $g && $g >= -24 && $g <= 12 ) ? $g : 0;
    }
    # native DSD: the integrator the engine runs (the player's DSDIntegrator, else lin) and its phase
    if ( $r->{native} ) {
        my $i = lc( ( $p->{DSDIntegrator} // '' ) =~ s/^[ "]+|[ "]+$//gr );
        $r->{integrator} = $i =~ /^(?:lin|int|min|nonring)$/ ? $i : 'lin';
        $r->{phase} = { int => 'intermediate', min => 'minimum' }->{ $r->{integrator} } // 'linear';
    }
    return $r;
}

# DSF out's DSD rate and modulator, as the engine picks them: the rate from --dsdrate, else the player's DSDOutRate,
# else the source's, capped by --dsdmax, else DSDOutMax. The modulator: DSDOutMod, else standard.
my %DSD_RATES = map { $_ => 1 } ( 2822400, 5644800, 11289600, 22579200 );
sub _dsdOut {
    my ( $client, $srcRate, $args ) = @_;
    $args ||= {};
    my $p = eval { Plugins::SqueezeDSP::Configuration::clientPrefs($client) } || {};
    my $num = sub { my $v = shift; ( defined $v && $v =~ /^\s*(\d+)(?:\.0*)?\s*$/ ) ? 0 + $1 : undef };
    my $flag = $args->{dsdrate};
    my $r = ( defined $flag && lc $flag eq 'source' ) ? undef : $num->( defined $flag ? $flag : $p->{DSDOutRate} );
    my $rate = ( defined $r && $DSD_RATES{$r} ) ? $r : $num->($srcRate);
    my $max = $num->( defined $args->{dsdmax} ? $args->{dsdmax} : $p->{DSDOutMax} );
    $rate = $max if defined $rate && defined $max && $DSD_RATES{$max} && $rate > $max;
    my $mod = lc( ( $p->{DSDOutMod} // '' ) =~ s/^[ "]+|[ "]+$//gr );
    $mod = 'standard' unless $mod =~ /^(?:standard|clans|adaptive)$/;
    return { rate => $rate, mod => $mod };
}

# squeezedsp.status: the page polls this while it's open.
sub statusQuery {
    my $request = shift;
    my $client = $request->client();
    unless ($client) {
        $request->setStatusBadParams();
        return;
    }
    my $r = eval { report($client) };
    $request->addResult( 'status', $r || { error => 1 } );
    $request->setStatusDone();
}

1;
