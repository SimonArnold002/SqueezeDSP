package Plugins::SqueezeDSP::Configuration;
use strict;
use Slim::Player::TranscodingHelper;
use Plugins::SqueezeDSP::Utils;
use Plugins::SqueezeDSP::TemplateConfig;
use Plugins::SqueezeDSP::Upsample;

# the state of a client whose section holds markers only: DSP off, or not connected
use constant STATE_OFF => 'dsp=off';

# each rewrite's own temporary file (initConfiguration)
my $_confWrites = 0;

# ------ configuration helpers ------
sub initConfiguration {
    my $client = shift;
    Plugins::SqueezeDSP::Utils::debug( "client " . $client->id() ." name " . $client->name ." initializing" );

    my $upgradeReason = '';
    my @origLines;
    my @clientIDs = sort map { $_->id() } Slim::Player::Client::clients();
    my @foundClients;
    my %markedState;
    my $marker = _markerRegex();

    @origLines = ();
    $Plugins::SqueezeDSP::Plugin::configPath = Plugins::SqueezeDSP::Utils::newConfigPath();
    Plugins::SqueezeDSP::Utils::debug ( "Config Path: " . $Plugins::SqueezeDSP::Plugin::configPath);

    if( -f $Plugins::SqueezeDSP::Plugin::configPath ) {
        open( my $config, '<', $Plugins::SqueezeDSP::Plugin::configPath ) || do {
            Plugins::SqueezeDSP::Utils::fatal( $client, undef, "Can't read from $Plugins::SqueezeDSP::Plugin::configPath" );
            return 0;
        };
        @origLines = <$config>;
        close( $config );

        # Check for corruption: empty file, no begin marker, or a begin marker not in today's form (Fox's read
        # '# ##rev:...'; the state field is ours)
        my @beginLines = grep( /#rev:.*#client:/i, @origLines );
        my $badMarkers = grep( $_ !~ $marker, @beginLines );
        if( !@origLines || !@beginLines || $badMarkers ) {
            Plugins::SqueezeDSP::Utils::debug( "Config file missing or corrupt, will rebuild fresh" );
            $upgradeReason = "Config file missing or corrupt" unless $Plugins::SqueezeDSP::Plugin::needUpgrade;
            $Plugins::SqueezeDSP::Plugin::needUpgrade = 1;
            @foundClients = @clientIDs;   # Include all current clients
            @origLines = ();              # Discard old contents
        } else {
            my @revs = split /\./, $Plugins::SqueezeDSP::Plugin::myconfigrevision;
            for( @beginLines ) {
                if( my ( $rev, $markedClient, $state ) = $_ =~ $marker ) {
                    my @test = split /\./, $rev;
                    for my $ver ( @revs ) {
                        my $vert = shift( @test ) || 0;
                        next if $vert == $ver;
                        Plugins::SqueezeDSP::Utils::debug ("Template version higher than config: " . $ver . " - " . $vert );
                        $upgradeReason = "Previous version $rev less than my $Plugins::SqueezeDSP::Plugin::myconfigrevision ($vert less than $ver)" unless $Plugins::SqueezeDSP::Plugin::needUpgrade;
                        $Plugins::SqueezeDSP::Plugin::needUpgrade = 1;
                        last;
                    }
                    push( @foundClients, $markedClient );
                    $markedState{ lc $markedClient } = $state;
                }
            }
            unless( $Plugins::SqueezeDSP::Plugin::needUpgrade ) {
                for my $c (@clientIDs) {
                    my $ok = 0;
                    for my $cc (@foundClients) {
                        if( $c eq $cc ) {
                            $ok = 1;
                            last;
                        }
                    }
                    unless( $ok ) {
                        $upgradeReason = "Client $c was not yet registered" unless $Plugins::SqueezeDSP::Plugin::needUpgrade;
                        $Plugins::SqueezeDSP::Plugin::needUpgrade = 1;
                        Plugins::SqueezeDSP::Utils::debug ("Client $c was not yet registered" );
                        push( @foundClients, $c );
                        last;
                    }
                }
            }
            # A known client rewrites too when its state moved: DSP switched, another output or model, or it was offline
            # (markers only) when the file was written.
            unless( $Plugins::SqueezeDSP::Plugin::needUpgrade ) {
                for my $c (@clientIDs) {
                    my $state = clientState( Slim::Player::Client::getClient($c) );
                    my $was = $markedState{ lc $c };
                    next if defined $was && $was eq $state;
                    $upgradeReason = "Client $c state " . ( $was // 'none' ) . " -> $state";
                    $Plugins::SqueezeDSP::Plugin::needUpgrade = 1;
                    Plugins::SqueezeDSP::Utils::debug ( $upgradeReason );
                    last;
                }
            }
        }
    } else {
        Plugins::SqueezeDSP::Utils::debug ("Config Not found, new one created" );
        $upgradeReason = "New configuration" unless $Plugins::SqueezeDSP::Plugin::needUpgrade;
        $Plugins::SqueezeDSP::Plugin::needUpgrade = 1;
        @foundClients = @clientIDs;
    }

    # One section per client: a client listed twice (seen once on plex after an install) is written once, and the
    # rewrite logs it at WARN with the list it read, so a recurrence shows its cause.
    my %seen;
    my @twice = grep { $seen{ lc $_ }++ == 1 } @foundClients;
    if ( @twice ) {
        $Plugins::SqueezeDSP::Plugin::log->warn( "$Plugins::SqueezeDSP::Plugin::thisapp: the conf lists @twice more than once,"
            . " so each is written once (read: @foundClients; rewriting for " . $client->id() . ")" );
        $upgradeReason = "Client @twice held twice" unless $Plugins::SqueezeDSP::Plugin::needUpgrade;
        $Plugins::SqueezeDSP::Plugin::needUpgrade = 1;
        my %once;
        @foundClients = grep { !$once{ lc $_ }++ } @foundClients;
    }

    upgradePrefs( @foundClients );
    return 1 unless $Plugins::SqueezeDSP::Plugin::needUpgrade;

    Plugins::SqueezeDSP::Utils::debug( "Need to rewrite " . $Plugins::SqueezeDSP::Plugin::configPath . " (" .$upgradeReason . ")" );
    # written whole to this rewrite's own file, then renamed over the conf, so nothing reading the conf (LMS, the next
    # rewrite) ever finds half of one
    my $path = $Plugins::SqueezeDSP::Plugin::configPath;
    my $tmp  = "$path.$$." . ++$_confWrites;
    open( my $fh, '>', $tmp ) || do {
        Plugins::SqueezeDSP::Utils::fatal( $client, undef, "Can't write to $tmp" );
        return;
    };

    my $now = localtime;
    print $fh "# Modified by $Plugins::SqueezeDSP::Plugin::thisapp, $now: $upgradeReason\n";
    foreach ( @origLines ) {
        print $fh $_ if m/# Modified by $Plugins::SqueezeDSP::Plugin::thisapp/i;
    }
    print $fh "\n";

	foreach my $clientID ( @foundClients ) {
		# A client that isn't connected has no settings or model to read: markers only.
		my $client = Slim::Player::Client::getClient($clientID);
		my $state = clientState($client);

		print $fh "# #$Plugins::SqueezeDSP::Plugin::confBegin#rev:$Plugins::SqueezeDSP::Plugin::myconfigrevision#client:$clientID#state:$state# ***** BEGIN AUTOMATICALLY GENERATED SECTION - DO NOT EDIT ****\n";

		# DSP off: no rules at all, so LMS treats the player as if the plugin were absent
		if ( $state ne STATE_OFF ) {
			# 24-bit FLAC out; WAV mode adds the WAV rules ahead of it. A reduced stream has its own rules alone (the
			# player's list leads with that format alone: applyFormatOrder).
			my $flac = ( $state =~ /\bpath=engine\b/ ) ? 'FLACENGINE' : 'FLAC24';
			my ($out) = $state =~ /\bout=(\w+)/;
			my @formats = isReduced($out) ? ( $out ) : ( $out eq 'WAV' ) ? ( 'WAV', $flac ) : ( $flac );
			# native DSD out: the DSF rule, its own output format, ahead of the PCM ones; the converter to DSD: a dsf rule
			# for every type, ahead of the PCM ones
			unshift @formats, 'DSF' if $state =~ /\bdsdout=on\b/;
			unshift @formats, 'DSFUP' if $state =~ /\bup=dsd\b/;
			# the targets for each template's own output, from the same settings: a PCM-mode player's FLAC rules stop at
			# FLAC's cap, as LMS's flac refuses 705.6k and 768k
			my $prefs = clientPrefs($client);
			my $on = $state =~ /\bup=on\b/;

			# Generate and print a template for each format
			foreach my $fmt (@formats) {
				my $up = $fmt eq 'DSFUP' ? dsdSpec( $client, $prefs, $out )
				       : ( $on && !isReduced($fmt) && $fmt ne 'DSF' ) ? upsampleSpec( $client, $prefs, $fmt eq 'WAV' ? 'WAV' : 'FLAC' ) : undef;
				my $t = template($clientID, $fmt, modelSlot($client), $up);
				print $fh $t;
				print $fh "\n";
			}
		}

		print $fh "# #$Plugins::SqueezeDSP::Plugin::confEnd#client:$clientID# ***** END AUTOMATICALLY GENERATED SECTION - DO NOT EDIT *****\n";
		print $fh "\n";
	}

    # check the file was written and isn't empty, then put it in place
    if( !close( $fh ) || !-s $tmp ) {
        Plugins::SqueezeDSP::Utils::fatal( $client, undef, "Config file written but appears empty!" );
        unlink $tmp;
        return;
    }
    rename( $tmp, $path ) || do {
        Plugins::SqueezeDSP::Utils::fatal( $client, undef, "Can't replace $path: $!" );
        unlink $tmp;
        return;
    };

    # Optionally set permissions so the file can be manually edited
    chmod 0666, $path;   # or 0644 for owner‑only write

    $Plugins::SqueezeDSP::Plugin::needUpgrade = 0;
    syncCommandTable( $Plugins::SqueezeDSP::Plugin::configPath );
    return 1;
}

# The begin marker of a client's section, with the state it was written for:
#   # #SqueezeDSP#begin#rev:0.3.00#client:aa:bb:cc:dd:ee:ff#state:dsp=on,out=FLAC,...# ***** BEGIN ...
# Strict, so Fox's markers (and his greedy '#client:(.*)#') read as corrupt.
sub _markerRegex {
    my $begin = quotemeta( $Plugins::SqueezeDSP::Plugin::confBegin );
    return qr/#$begin#rev:([0-9.]+)#client:([^#\s]+)#state:([\w=,.+*-]+)#/i;
}

# The state a connected client's section must be written for, as its marker records it. Anything but STATE_OFF
# writes rules; DSP is on only when Bypass is exactly 0.
sub clientState {
    my $client = shift;
    return STATE_OFF unless defined $client;

    # No DSP below FLAC: such a player always plays as if the plugin were absent
    return STATE_OFF unless playerTakes( $client, 'dsp' );

    my $prefs = clientPrefs($client);
    return STATE_OFF unless defined $prefs->{Bypass} && $prefs->{Bypass} eq '0';

    my $out = outputFormat( $client, $prefs );
    # Upsample records its targets and filters too, so a change to any of them rewrites the rules; a reduced stream is
    # never upsampled
    my $spec = upsampleSpec( $client, $prefs );
    # the converter to DSD: its DSD rate, the DSP's rate and its filters
    my $dspec = $spec ? undef : dsdSpec( $client, $prefs, $out );
    my @up = $spec ? ( 'up=on', "ut=$spec->{f44}.$spec->{f48}", 'uf=' . ( $spec->{filters} =~ tr/,/./r ) )
           : $dspec ? ( 'up=dsd', "udr=$dspec->{dsdrate}", 'dsdp=' . ( $dspec->{native} ? 'native' : $dspec->{f44} ),
                        'uf=' . ( $dspec->{upfilter} =~ tr/,/./r ),
                        # a DSD source's choice when not the default (so a player that hasn't chosen keeps its
                        # marker and rules); .dsf: a player that doesn't list dff keeps our dff rule
                        ( $dspec->{dsdsrc} eq 'upsample' ? ()
                            : 'usd=' . $dspec->{dsdsrc} . ( $dspec->{dsdsrc} eq 'untouched' && !$dspec->{dff} ? '.dsf' : '' ) ) )
           : ( 'up=off' );
    # MP3 at a Bitrate Limiting records the limit, so a new limit rewrites the rules
    my $kbps = mp3Limit( $client, $out );
    push @up, "br=$kbps" if $kbps;

    # DSD's decoder depends on the server's tools (ffmpeg with soxr, without it, or none: dsdplay or LMS's sox), so a
    # change found after a restart rewrites the rules
    my @state = ( 'dsp=on', "out=$out", @up, 'model=' . modelSlot($client), 'dxd=' . dxdTarget( $client, $spec, $out ),
                  'dxr=' . dsdTool() );
    # a diagnostic with no UI: the engine encodes FLAC itself
    push @state, 'path=engine' if defined $prefs->{OutputPath} && $prefs->{OutputPath} eq 'engine';
    # native DSD out: its own rule and dsf first in the list, and the DSP's rate there, so turning it on or off, or a
    # new rate, rewrites the rules. Only with the converter off: with it on, every track goes out at the converter's
    # choice
    push @state, 'dsdout=on', 'dsdp=' . ( dsdNative($prefs) ? 'native' : dsdOutDSP($prefs) )
        if !$spec && !$dspec && dsdOut( $client, $prefs, $out );
    return join( ',', @state );
}

# The Sample Rate Converter to DSD: every track out as DSD, at the player's UpsampleDSDRate.
# - A PCM track reaches the engine at its own rate; the engine takes it to 705.6k itself with the player's filters and
#   runs the DSP there.
# - A DSD track keeps DSD out's DSP rate (dsdOutDSP: DXD or 176.4k); where ffmpeg decodes it (a DFF), its soxr takes it
#   there.
# - A DSD source is the player's choice (dsdsrc): to the converter's rate, at its own rate, or untouched; dff:
#   whether the player lists dff itself.
# Only where the player can have DSD out (dsdOutTakes) and the stream-start hook is in; else undef, and the player plays
# as with the converter off.
sub dsdSpec {
    my ( $client, $prefs, $out ) = @_;
    $prefs ||= {};
    return undef unless Plugins::SqueezeDSP::Upsample::mode($prefs) eq 'dsd';
    $out //= outputFormat( $client, $prefs );
    return undef unless dsdOutTakes( $client, $out );
    return undef unless $Plugins::SqueezeDSP::Upsample::INSTALLED;
    my %o = Plugins::SqueezeDSP::Upsample::options( { %$prefs, UpsampleTarget => 'fixed' } );
    my $dsp = dsdOutDSP($prefs);
    return { %o, f44 => $dsp, f48 => $dsp, dsd => 1, upfilter => Plugins::SqueezeDSP::Upsample::filters($prefs),
             native => dsdNative($prefs), dsdsrc => Plugins::SqueezeDSP::Upsample::dsdSource($prefs),
             dff => ( grep { $_ eq 'dff' } nativeFormats($client) ) ? 1 : 0 };
}

# Whether a track of this type plays untouched on this player (converter to DSD, DSD sources untouched), through LMS's
# own rule. Type first, so a PCM track costs no settings read.
sub dsdUntouched {
    my ( $client, $type ) = @_;
    return 0 unless defined $client && defined $type && $type =~ /^(dsf|dff|wvpx)$/i;
    my $in = lc $1;
    return 0 unless clientState($client) =~ /\busd=untouched(\.dsf)?(?:,|$)/;
    return ( $in eq 'dff' && $1 ) ? 0 : 1;
}

# DSD out's DSP rate, the player's DSDOutDSP: DXD (352.8k) unless it's 176400, the lighter choice for slower machines
# (DXD costs the engine 20-28% more at DSD64). Not the player's PCM rates: its output is DSD.
sub dsdOutDSP {
    my $v = ( shift || {} )->{DSDOutDSP};
    return ( defined $v && "$v" eq '176400' ) ? 176400 : 352800;
}

# Native DSD processing, the player's DSDOutDSP 'native': a DSF on our engine's decoder runs the DSP at its own DSD
# rate, through the player's DSDIntegrator, and goes out from there. Everything else on the route (a DFF, WavPack DSD, a
# DSD rate out under the source's) stays at DXD.
sub dsdNative {
    my $v = ( shift || {} )->{DSDOutDSP};
    return ( defined $v && lc("$v") =~ /^[ "]*native[ "]*$/ ) ? 1 : 0;
}

# Native DSD out: the player's DSDOut is on and the player can have it (dsdOutTakes). The engine reads the DSD rate, max
# and modulator itself at each track.
sub dsdOut {
    my ( $client, $prefs, $out ) = @_;
    my $on = ( $prefs || {} )->{DSDOut};
    return 0 unless defined $on && "$on" =~ /^(?:1|on|true)$/i;
    return dsdOutTakes( $client, $out );
}

# Whether a player can have DSD out at all: it lists dsf itself (so it plays DSD), and its output isn't a reduced
# stream.
sub dsdOutTakes {
    my ( $client, $out ) = @_;
    return 0 unless defined $client && !isReduced($out);
    return ( grep { $_ eq 'dsf' } nativeFormats($client) ) ? 1 : 0;
}

# What decodes DSD and takes it to its target: ffmpeg through soxr ('soxr') or its own resampler ('swr'); with no
# ffmpeg, DSDPlayer's dsdplay where that plugin is enabled ('dsdplay', which seeks at once), else LMS's own sox ('sox',
# whose seek decodes up to its point).
sub dsdTool {
    return 'soxr' if Plugins::SqueezeDSP::Upsample::soxr();
    return 'swr'  if Plugins::SqueezeDSP::Upsample::ffmpegPath();
    return encoderPath('dsdplay') ? 'dsdplay' : 'sox';
}

# The player's settings ({} when it has none yet).
sub clientPrefs {
    my $client = shift;
    my $settings = Plugins::SqueezeDSP::Utils::LoadJSONFile( Plugins::SqueezeDSP::Utils::getPrefFile($client) ) || {};
    return ref $settings->{Client} eq 'HASH' ? $settings->{Client} : {};
}

# The player's output: a reduced stream ('MP3', 'OPS', 'OGG') wherever one is due; else 'WAV' (PCM mode, 24-bit WAV
# with its header) for a player that reads one; any other player stays on FLAC.
sub outputFormat {
    my ( $client, $prefs ) = @_;
    my $reduced = reducedOutput($client);
    return $reduced if $reduced;
    return ( defined $prefs->{OutputFormat} && $prefs->{OutputFormat} eq 'PCM' && playerTakes( $client, 'wav' ) ) ? 'WAV' : 'FLAC';
}

# ------ reduced streams ------
# A reduced stream keeps the DSP, at the track's own rate, and is encoded after it (never upsampled, then reduced):
#   - a player with Bitrate Limiting set gets MP3 at that limit, as LMS's own rules give it;
#   - an app that could play 24-bit FLAC but leads its list with a lossy format (LyrPlay's Opus, Ogg, AAC and MP3 modes)
#     gets the first one of its list we can encode, at Mobile Transcode's qualities: Opus, Ogg Vorbis or MP3 (AAC falls
#     to MP3).
# The format an app lists, by the reduced output that serves it
my %LOSSY = ( ops => 'OPS', ogg => 'OGG', mp3 => 'MP3', aac => 'MP3' );
# the encoder each reduced output needs, and the format it streams as
my %ENCODER = ( MP3 => 'lame', OPS => 'opusenc', OGG => 'sox' );
my %STREAM  = ( MP3 => 'mp3', OPS => 'ops', OGG => 'ogg' );

sub isReduced { return ( defined $_[0] && $ENCODER{ $_[0] } ) ? 1 : 0 }

# The format a reduced output streams as ('mp3', 'ops', 'ogg'), or undef.
sub reducedStream { return defined $_[0] ? $STREAM{ $_[0] } : undef }

# An encoder, or DSDPlayer's dsdplay, as LMS's [name] finds it, or ''. Cached for the server's life: a newly installed
# one, or a plugin enabled or disabled, needs a restart, as LMS's own binary cache does.
our %ENCODERS;
sub encoderPath {
    my $name = shift;
    return $ENCODERS{$name} //= ( eval { Slim::Utils::Misc::findbin($name) } || '' );
}

# The player's Bitrate Limiting in kbps, 0 for none, as LMS reads it for this player alone. Sync groups aren't
# supported, so a group's lower limit isn't looked for.
sub bitrateLimit {
    my $client = shift;
    my $r = eval { Slim::Utils::Prefs::maxRate( $client, 1 ) } || 0;
    return ( $r =~ /^\d+$/ ) ? 0 + $r : 0;
}

# The limit an MP3 output is encoded at (kbps), or 0 for an app's MP3 at its fixed quality.
sub mp3Limit {
    my ( $client, $out ) = @_;
    return 0 unless defined $out && $out eq 'MP3';
    return bitrateLimit($client);
}

# The reduced output due to a player that takes the DSP, or undef. Only for a player whose list we set (myFormats). A
# limit wins where the server has lame and the player lists mp3; without lame, the player keeps what it would have.
sub reducedOutput {
    my $client = shift;
    return undef unless defined $client && $client->can('myFormats') && ref $client->myFormats eq 'ARRAY';
    my @list = nativeFormats($client);
    my %has = map { $_ => 1 } @list;
    return 'MP3' if $has{mp3} && bitrateLimit($client) && encoderPath('lame') && _canDsp( $client, \@list );
    return _lossyApp( $client, \@list );
}

# Whether a player can take the DSP: 24-bit FLAC (SoftSqueeze is left out by name, as Fox did), or an app asking for a
# reduced stream (_lossyApp).
sub _canDsp {
    my ( $client, $list ) = @_;
    return 1 if ( grep { $_ eq 'flc' } @$list ) && ( $client->model() // '' ) ne 'softsqueeze';
    return _lossyApp( $client, $list ) ? 1 : 0;
}

# An app asking for a smaller stream: a player whose list we can set, with no flc in it, leading with a lossy format.
# Only squeezelite, SqueezePlay and LyrPlay keep a list that can be set, and all play 24-bit FLAC. Returns the first
# format of its list we can encode, or undef. A list leading with anything else (LyrPlay's WAV mode) isn't a request
# for a smaller stream.
sub _lossyApp {
    my ( $client, $list ) = @_;
    return undef unless $client->can('myFormats') && ref $client->myFormats eq 'ARRAY';
    return undef unless @$list && $LOSSY{ $list->[0] } && !grep { $_ eq 'flc' } @$list;
    for my $f (@$list) {
        my $out = $LOSSY{$f} or next;
        return $out if encoderPath( $ENCODER{$out} );
    }
    return undef;
}

# The player's upsampling: its two targets, its options and its PCM filters (--upfilter), or undef when Upsample is off
# or can't run for it (no hook, no known max). The targets stop at the lower of its output's cap (768k WAV, 384k FLAC)
# and the max chosen, so the marker's ut= records a change of either; a fixed target is both families' target.
# $out: the output the targets are for ('WAV' or 'FLAC'), the player's own when not given. A reduced stream is never
# upsampled: undef.
sub upsampleSpec {
    my ( $client, $prefs, $out ) = @_;
    return undef unless defined $prefs->{Upsample} && $prefs->{Upsample} eq 'on';
    $out //= outputFormat( $client, $prefs );
    return undef if isReduced($out);
    my %o = Plugins::SqueezeDSP::Upsample::options($prefs);
    my ( $ok, undef, $f44, $f48 ) = Plugins::SqueezeDSP::Upsample::available( $client,
        Plugins::SqueezeDSP::Upsample::cap( $out, $o{max} ) );
    return undef unless $ok;
    $f44 = $f48 = Plugins::SqueezeDSP::Upsample::top( $f44, $f48 ) if $o{target} eq 'fixed';
    return { f44 => $f44, f48 => $f48, %o, filters => Plugins::SqueezeDSP::Upsample::pcmFilters($prefs) };
}

# What a player can take, asked of its own list (not the one applyFormatOrder set):
#   'dsp': 24-bit FLAC (SoftSqueeze is left out by name, as Fox did), or an app asking for a lossy format (_lossyApp);
#   'wav': a WAV header in a pcm stream (squeezelite started with -W lists wav).
sub playerTakes {
    my ( $client, $what ) = @_;
    my @list = nativeFormats($client);
    return _canDsp( $client, \@list ) if $what eq 'dsp';
    return ( grep { $_ eq 'wav' } @list ) ? 1 : 0 if $what eq 'wav';
    return 0;
}

# The player's own format list, as its HELO gave it. While DSP is on, LMS sees the list applyFormatOrder set, and the
# player's own is kept in pluginData.
sub nativeFormats {
    my $client = shift;
    return $client->formats() unless $client->can('myFormats') && ref $client->myFormats eq 'ARRAY';

    my $current = $client->myFormats;
    my $saved   = $client->pluginData('origFormats');
    my $applied = $client->pluginData('appliedFormats');
    # a list other than the one we last set came from a HELO: it is the player's own
    return ( ref $saved eq 'ARRAY' && ref $applied eq 'ARRAY' && "@$current" eq "@$applied" ) ? @$saved : @$current;
}

# Every format a SqueezeDSP rule takes as input, and pcm. With prioritizeNative on (LMS's default), LMS first moves the
# source's own format to the front of the player's list, where its native passthrough rule would take it. So a DSP-on
# player lists none of these but its output format.
my %_covered;
sub coveredFormats {
    unless ( %_covered ) {
        for ( split /\n/, Plugins::SqueezeDSP::TemplateConfig::template_FLAC24() ) {
            $_covered{$1} = 1 if /^(\S+)\s+\S+\s+\$MODEL\$\s+\$CLIENTID\$\s*$/;
        }
        $_covered{pcm} = 1;
    }
    return sort keys %_covered;
}

# The third field of a rule header. LMS tries <model>-<id> before *-<id>, so a rule here beats another plugin's
# per-player rule (DSDPlayer writes * <id>). The header splits on whitespace and drops anything after '#', so an odd
# model falls back to '*'.
sub modelSlot {
    my $client = shift;
    my $model = defined $client ? ( $client->model() // '' ) : '';
    return $model =~ /^[A-Za-z0-9_.+-]+$/ ? $model : '*';
}

# Where DSD is decoded to: DXD (352.8k), or the player's top 44.1k-family rate below that (an unknown max caps nothing).
# With Upsample on ($up), DSD goes where a 44.1k-family track goes (its family's target, or the fixed target), so the
# player keeps one rate: up to 705.6k with WAV out, lowered by a max chosen. A DSF gets there through our engine's own
# decoder; a DFF through ffmpeg (with soxr if it has it). A reduced stream ($out MP3, OPS, OGG) takes DSD to 44.1k: its
# encoder works at 48k or under, so a higher rate would only cost DSP time.
sub dxdTarget {
    my ( $client, $up, $out ) = @_;
    return 44100 if isReduced($out);
    return $up->{f44} if $up;
    my $max = ( defined $client && $client->can('maxSupportedSamplerate') ) ? ( $client->maxSupportedSamplerate() || 0 ) : 0;
    my $target = 352800;
    return $target unless $max;
    $target /= 2 while $target > $max && $target > 44100;
    return $target;
}

# Whether our engine decodes a DSF itself: at every DSD target this plugin gives (44.1k to 768k, either family). The
# target is in the marker (dxd=), so a change of target rewrites the rules.
sub dsdEngine {
    my $t = dxdTarget(@_);
    return ( $t && $t <= 768000 && ( $t % 44100 == 0 || $t % 48000 == 0 ) ) ? 1 : 0;
}

# Brings LMS's live transcode table in step with the conf just written. A reload can't: it never empties the table and
# stores a repeated profile again as <profile>-N, so a removed rule would stay live until restart. Instead every rule
# that runs our engine is dropped, then the conf's rules added, read exactly as LMS reads a file. LMS's native rules and
# other plugins' rules are never touched.
sub syncCommandTable {
    my $path = shift;
    my $table = \%Slim::Player::TranscodingHelper::commandTable;
    my $caps  = \%Slim::Player::TranscodingHelper::capabilities;
    my $tag   = '[' . $Plugins::SqueezeDSP::Plugin::convolver . ']';

    my $getCapabilities = Slim::Player::TranscodingHelper->can('_getCapabilities') or do {
        Plugins::SqueezeDSP::Utils::fatal( undef, undef, "LMS has no _getCapabilities: DSP changes apply after a restart" );
        return 0;
    };

    open( my $fh, '<', $path ) or do {
        Plugins::SqueezeDSP::Utils::fatal( undef, undef, "Can't read $path to update the transcode table" );
        return 0;
    };
    my @lines = <$fh>;
    close( $fh );

    my $dropped = 0;
    for my $profile ( grep { index( $table->{$_} // '', $tag ) >= 0 } keys %$table ) {
        delete $table->{$profile};
        delete $caps->{$profile};
        $dropped++;
    }

    my $added = 0;
    for my $rule ( _readRules( \@lines, $tag ) ) {
        my ( $profile, $capLine, $command ) = @$rule;

        # a repeated profile is the next instance, tried only when the one before is rejected
        my $key = $profile;
        if ( exists $table->{$key} ) {
            my $n = 1;
            $n++ while exists $table->{"$profile-$n"};
            $key = "$profile-$n";
        }
        if ( defined $capLine ) {
            $getCapabilities->( $key, $capLine );
        } else {
            $caps->{$key} = { I => 'noArgs', F => 'noArgs' };   # LMS's default capabilities
        }
        $table->{$key} = $command;
        $added++;
    }

    Plugins::SqueezeDSP::Utils::debug( "Transcode table updated: $dropped SqueezeDSP rules dropped, $added added" );
    return 1;
}

# Our rules in conf lines, in order, read as LMS reads them: [ profile, capabilities line (undef if none), command ].
# A repeated profile is returned as it stands; the caller numbers the instances.
sub _readRules {
    my ( $lines, $tag ) = @_;
    my @lines = @$lines;
    my @rules;
    while ( defined( my $line = shift @lines ) ) {
        next if $line =~ /^\s*#/;
        next if $line =~ /^\s*$/;
        $line =~ s/#.*$//;
        $line =~ s/^\s*//;
        $line =~ s/\s*$//;
        next unless $line =~ /^(\S+)\s+(\S+)\s+(\S+)\s+(\S+)$/;
        my $profile = "$1-$2-$3-" . lc($4);

        # the line after a header is the capabilities line or the command, read as is
        my $next = shift @lines;
        my $capLine;
        if ( defined $next && $next =~ /^\s+#\s+(\S.*)/ ) {
            $capLine = $1;
            $next = shift @lines;
        }
        my $command = $next // '';
        $command =~ s/^\s*//;
        $command =~ s/\s*$//;
        next unless length($command) && index( $command, $tag ) >= 0;
        push @rules, [ $profile, $capLine, $command ];
    }
    return @rules;
}

# The rule this player would have with Upsample off, for a track already at its target rate, so no resampler runs:
# the same input type and output, the first rule without D that takes the stream mode LMS chose. [ capabilities as LMS
# parses them, command ], or undef.
sub plainRule {
    my ( $client, $profile, $mode ) = @_;
    return undef unless defined $client && defined $profile && defined $mode && $mode =~ /^[FIR]$/;
    my ( $in, $out ) = split /-/, $profile;
    return undef unless defined $out;
    my $state = clientState($client);
    return undef if $state eq STATE_OFF;
    my $fmt = $out eq 'wav' ? 'WAV' : ( $state =~ /\bpath=engine\b/ ) ? 'FLACENGINE' : 'FLAC24';
    my $tag = '[' . $Plugins::SqueezeDSP::Plugin::convolver . ']';
    my $text = template( $client->id, $fmt, modelSlot($client), undef );
    for my $rule ( _readRules( [ split /^/m, $text ], $tag ) ) {
        my ( $key, $capLine, $command ) = @$rule;
        next unless index( $key, "$in-$out-" ) == 0;
        my $caps = _capabilities($capLine) or return undef;
        next if exists $caps->{D} || !exists $caps->{$mode};
        return [ $caps, $command ];
    }
    return undef;
}

# A capabilities line parsed by LMS's own _getCapabilities, through a table key that exists only for the call; no line:
# LMS's defaults, as syncCommandTable gives them.
sub _capabilities {
    my $line = shift;
    return { I => 'noArgs', F => 'noArgs', E => {} } unless defined $line;
    my $get = Slim::Player::TranscodingHelper->can('_getCapabilities') or return undef;
    my $key = ' SqueezeDSP plain rule';
    local $Slim::Player::TranscodingHelper::capabilities{$key};
    $get->( $key, $line );
    return $Slim::Player::TranscodingHelper::capabilities{$key};
}

# Every change of a player's DSP state comes through here: settings saved, a preset loaded, the player connected. The
# conf and the live table are rewritten only when a state moved; the format order is set every time, as a HELO resets
# it.
sub applyClientState {
    my $client = shift;
    return unless defined $client;
    initConfiguration($client);
    applyFormatOrder( $client, clientState($client) );
    warnMixedSync($client);
}

# Makes every format reach the DSP. LMS walks the player's formats in order, and with prioritizeNative on first moves
# the source's own format to the front, so a covered format anywhere in the list would reach LMS's native rule ahead of
# ours. A DSP-on player's list is therefore its output format, then only formats no SqueezeDSP rule takes. DSP off
# puts the player's own list back. Players with a fixed list (no myFormats) keep it, logged.
sub applyFormatOrder {
    my ( $client, $state ) = @_;
    my $on = $state ne STATE_OFF;
    # WAV mode keeps flc after wav: a track above the max still has our FLAC rule, and a sync group with a player
    # without wav still shares a format. A reduced stream leads with its own format alone: its rules take every type.
    my ($out) = $state =~ /\bout=(\w+)/;
    my @lead = isReduced($out) ? ( reducedStream($out) ) : ( $out // '' ) eq 'WAV' ? ( 'wav', 'flc' ) : ( 'flc' );
    # DSD out (native or the converter): dsf first, so a DSF takes our dsf rule ahead of LMS's own; every other source
    # finds no rule to dsf and goes on to the PCM output. With DSD sources untouched, dff after it for a player that
    # lists it: LMS's own dff rule is a DFF's only untouched route
    unshift @lead, 'dsf', ( $state =~ /\busd=untouched(?:,|$)/ ? 'dff' : () ) if $state =~ /\bdsdout=on\b/ || $state =~ /\bup=dsd\b/;
    my %covered = map { $_ => 1 } coveredFormats();

    unless ( $client->can('myFormats') && ref $client->myFormats eq 'ARRAY' ) {
        if ( $on ) {
            my @list = $client->formats();
            my %lead = map { $_ => 1 } @lead;
            my $pn   = Slim::Utils::Prefs::preferences('server')->get('prioritizeNative');
            # a covered format listed before ours wins; with prioritizeNative, any of them
            my ($at) = grep { $lead{ $list[$_] } } 0 .. $#list;
            my @bypass = map { $list[$_] }
                grep { $covered{ $list[$_] } && !$lead{ $list[$_] } && ( $pn || !defined $at || $_ < $at ) } 0 .. $#list;
            my $msg = $client->name . " has a fixed format list (" . join( ',', @list ) . "), left as is";
            if ( @bypass ) {
                $Plugins::SqueezeDSP::Plugin::log->warn( "$msg: " . join( ',', @bypass ) . " sources bypass the DSP"
                    . ( $pn ? " (prioritizeNative is on)" : "" ) );
            } else {
                Plugins::SqueezeDSP::Utils::debug( $msg );
            }
        }
        return;
    }

    my $current = $client->myFormats;
    my @orig = nativeFormats($client);

    my @want = @orig;
    if ( $on ) {
        my %has   = map { $_ => 1 } @orig;
        my @front = grep { $has{$_} } @lead;
        my %front = map { $_ => 1 } @front;
        @want = ( @front, grep { !$front{$_} && !$covered{$_} } @orig );
    }

    $client->pluginData( 'origFormats', [ @orig ] );
    $client->pluginData( 'appliedFormats', [ @want ] );
    return if "@want" eq "@$current";

    $client->myFormats( [ @want ] );
    Plugins::SqueezeDSP::Utils::debug( $client->name . " formats: " . join( ',', @want ) );
}

# A sync group plays one stream, built from the master's rule, so a member with another DSP state hears the master's.
# Logged, not changed.
sub warnMixedSync {
    my $client = shift;
    return unless defined $client && $client->isSynced(1);

    my @members = $client->syncGroupActiveMembers();
    my %on = map { $_->id() => ( clientState($_) ne STATE_OFF ? 1 : 0 ) } @members;
    my %states = map { $_ => 1 } values %on;
    return unless keys %states > 1;

    my $master = $client->master();
    $Plugins::SqueezeDSP::Plugin::log->warn( "Sync group " . join( ', ', map { $_->name } @members )
        . " mixes DSP on and off: every member hears the master's (" . $master->name . ", DSP "
        . ( $on{ $master->id() } ? 'on' : 'off' ) . ")" );
}


# Going to run this each time the server starts and update revision number for each active client
sub upgradePrefs
{
	# Going to run this each time the server starts and update revision number for each active client
	# 
	my (  @clientIDs ) = @_;
	$Plugins::SqueezeDSP::Plugin::revision;
		
	foreach my $clientID ( @clientIDs )
	{
		Plugins::SqueezeDSP::Utils::debug( "client " . $clientID );
		my $client = Slim::Player::Client::getClient( $clientID );
	# Check IMMEDIATELY after getClient()
    unless (defined($client))
		{  # Or if (not defined $client) {
        # a player in the conf but not connected: debug log only, as this runs on every settings save
        Plugins::SqueezeDSP::Utils::debug( "No client object for ID: " . $clientID . " (not connected)" );
        next; # Skip to the next client ID
    	}
		# Check the current and previous installed versions of the plugin,
		# in case we need to upgrade the prefs store (for this client)
		
		my $myJSONFile = Plugins::SqueezeDSP::Utils::getPrefFile( $client );
		
		unless( -f $myJSONFile )
		{
			#create default file if it does not exist
			Plugins::SqueezeDSP::Utils::debug( $client,  "Player Config File $myJSONFile not found. Creating" );
			#need to create file first
			my $myDefault = my $myDefault = {
				Client     => { Bypass => "1", OutputFormat => "FLAC" },
				ClientName => "",
				Revision   => 0
			};
			Plugins::SqueezeDSP::Utils::SaveJSONFile ($myDefault, $myJSONFile );
		}

		my $myConfig = Plugins::SqueezeDSP::Utils::LoadJSONFile ($myJSONFile);
		Plugins::SqueezeDSP::Utils::debug ( $clientID . " Config File " . $myJSONFile . " loaded" );
		my $prevrev = $myConfig->{Client}->{Version};
	
		#Now touch the version numbers	
		if( defined( $client ) )
		{
			if ( $prevrev eq $Plugins::SqueezeDSP::Plugin::revision )
			{
				Plugins::SqueezeDSP::Utils::debug ( "upgrade from " . $prevrev . " not required " )	;
			}
		
			else   
			{
				Plugins::SqueezeDSP::Utils::debug( "upgrade from " . $prevrev . " to " . $Plugins::SqueezeDSP::Plugin::revision );
				Plugins::SqueezeDSP::Utils::setPref( $client, "Version", $Plugins::SqueezeDSP::Plugin::revision );
			
			}
		}
	}
}


# Picks the template for a client's output; $up is upsampleSpec's, or undef.
sub template {
    my ($clientID, $format, $model, $up) = @_;
    $model = '*' unless defined $model && length $model;
    my $client = Slim::Player::Client::getClient($clientID);

    my $source = Plugins::SqueezeDSP::TemplateConfig->can( "template_$format" ) or do {
        Plugins::SqueezeDSP::Utils::fatal( $client, 'template', "no conf template $format" );
        return '';
    };
    # DSD's decoder where the server has no ffmpeg (dsdplay or LMS's sox); MP3 at a Bitrate Limiting is encoded at it
    my $dsd = dsdTool();
    my %opts = ( dsd => ( $dsd eq 'dsdplay' || $dsd eq 'sox' ) ? $dsd : 'ffmpeg', dsdEngine => dsdEngine( $client, $up, $format ) );
    $opts{kbps} = mp3Limit( $client, $format ) if defined $client;
    if ( $format eq 'DSF' && defined $client ) {
        $opts{dsdp} = dsdOutDSP( clientPrefs($client) );
        $opts{dsdn} = dsdNative( clientPrefs($client) );
    }
    if ( $format eq 'DSFUP' && $up ) {
        # the converter to DSD: its rate, the player's filters for a PCM source, and DSD out's DSP rate for a DSD source
        # that reaches the engine as PCM (WavPack DSD)
        $opts{dsdrate}  = $up->{dsdrate};
        $opts{upfilter} = $up->{upfilter};
        $opts{dsdp}     = $up->{f44};
        $opts{dsdn}     = $up->{native};
        # a DSD source at its own rate or untouched, and whether the player lists dff
        $opts{dsdsrc}   = $up->{dsdsrc};
        $opts{dff}      = $up->{dff};
    }
    my $template = $source->( $up ? 1 : 0, \%opts );

    # the target is picked per track at stream start (Upsample.pm); the filters are the player's PCM ones (the converter
    # to DSD's template takes its own from %opts)
    if ( $up && $format ne 'DSFUP' ) {
        my $rate = Plugins::SqueezeDSP::Upsample::PLACEHOLDER() . "$up->{f44}_$up->{f48}";
        $template =~ s/\$UPRATE\$/$rate/g;
        $template =~ s/\$UPFILTER\$/$up->{filters}/g;
    }
    
    # Substitute placeholders (same as before)
    my $pipeout;
    my $pipenul;
    if (Slim::Utils::OSDetect::OS() eq 'win') {
        $pipeout = '#PIPE#';
        $pipenul = '';
    } else {
        $pipeout = '/dev/fd/4';
        $pipenul = '4>&1 1>/dev/null';
    }
    
    my $dxd = dxdTarget( $client, $up, $format );
    my $dxdaf = Plugins::SqueezeDSP::Upsample::dsdFilter($dxd);

    $template =~ s/\$CONVAPP\$/$Plugins::SqueezeDSP::Plugin::convolver/g;
    $template =~ s/\$MODEL\$/$model/g;
    $template =~ s/\$DXDAF\$ /$dxdaf/g;
    $template =~ s/\$DXD\$/$dxd/g;
    $template =~ s/\$CLIENTID\$/$clientID/g;
    $template =~ s/\$PIPEOUT\$/$pipeout/g;
    $template =~ s/\$PIPENUL\$/$pipenul/g;
    
    return $template;
}

1;
