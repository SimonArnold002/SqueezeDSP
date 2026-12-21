package Plugins::SqueezeDSP::Page;
# The SqueezeDSP page: one player's signal path, its processing speed and every setting. Also served at
# plugins/SqueezeDSP/index.html (Plugin.pm handleWebIndex), which Material's player menu and Extras open.
#
# A raw handler, so the bytes below are the whole document, with no template or skin. Two traps of raw handlers:
#   - it sets its own status code and Content-Length: LMS fills in neither, and without a length the browser waits for
#     the connection to close;
#   - the version is handed in at init: a page module that calls into Plugin.pm at request time can die part way.
# The page is a non-interpolating heredoc with @@NAME@@ placeholders, so nothing in its script is read as Perl. Its
# script and stylesheet are static files, cached for a week by LMS, so their URLs carry the version and the server's
# start time.
# Also serves the engine's log as plain text at /squeezedsp/log, and its loop timings at /squeezedsp/bench.
use strict;
use warnings;

use Encode ();
use JSON::XS ();

use constant PATH => '/squeezedsp';

my $VERSION = '';
my $BOOT    = 0;
my $LOGFILE = \undef;    # a reference to the plugin's log path, read at each request (set in initPlugin)
my $TEMPDIR = \undef;    # and to its temp folder, where /squeezedsp/bench writes (0.1.72.46)
our $PAGE;    # the document, at the end of this file

# Every label the page shows, by the name its script uses
my %LABELS = (
    title       => 'PLUGIN_SQUEEZEDSP_DISPLAYNAME',
    player      => 'PLUGIN_SQUEEZEDSP_LIVE_PLAYER',    # the heading of the player buttons' card (0.1.72.77)
    dsp         => 'PLUGIN_SQUEEZEDSP_LIVE_DSP',
    dspHelp     => 'PLUGIN_SQUEEZEDSP_BYPASS_HELP',
    exact       => 'PLUGIN_SQUEEZEDSP_EXACTLENGTH',
    exactHelp   => 'PLUGIN_SQUEEZEDSP_EXACTLENGTH_HELP',
    output      => 'PLUGIN_SQUEEZEDSP_OUTPUT',
    outputHelp  => 'PLUGIN_SQUEEZEDSP_OUTPUT_HELP',
    outputWavHelp => 'PLUGIN_SQUEEZEDSP_OUTPUT_WAV_HELP',
    steep       => 'PLUGIN_SQUEEZEDSP_LIVE_STEEP',
    noMax       => 'PLUGIN_SQUEEZEDSP_UPSAMPLE_NO_MAX',
    noHook      => 'PLUGIN_SQUEEZEDSP_UPSAMPLE_NO_HOOK',
    noUpReduced => 'PLUGIN_SQUEEZEDSP_UPSAMPLE_NO_REDUCED',
    target      => 'PLUGIN_SQUEEZEDSP_UPSAMPLE_TARGET',
    max         => 'PLUGIN_SQUEEZEDSP_UPSAMPLE_MAX',
    maxNone     => 'PLUGIN_SQUEEZEDSP_UPSAMPLE_MAX_NONE',
    dsdCutoff   => 'PLUGIN_SQUEEZEDSP_DSD_CUTOFF',
    dsdGain     => 'PLUGIN_SQUEEZEDSP_DSD_GAIN',
    dsdNone     => 'PLUGIN_SQUEEZEDSP_DSD_NONE',
    dsdOutNoDsf => 'PLUGIN_SQUEEZEDSP_DSD_OUT_NO_DSF',
    dsdOutNoReduced => 'PLUGIN_SQUEEZEDSP_DSD_OUT_NO_REDUCED',
    dsdOutMod   => 'PLUGIN_SQUEEZEDSP_DSD_OUT_MOD',
    dsdOutStandard => 'PLUGIN_SQUEEZEDSP_DSD_OUT_STANDARD',
    dsdOutAdaptive => 'PLUGIN_SQUEEZEDSP_DSD_OUT_ADAPTIVE',
    dsdOutDsp   => 'PLUGIN_SQUEEZEDSP_DSD_OUT_DSP',
    dsdOutModulator => 'PLUGIN_SQUEEZEDSP_LIVE_DSD_OUT_MODULATOR',
    # native DSD: the DSP rate's third choice and its integrator
    dsdNative     => 'PLUGIN_SQUEEZEDSP_DSD_NATIVE',
    dsdIntegrator => 'PLUGIN_SQUEEZEDSP_DSD_INTEGRATOR',
    dsdIntLin     => 'PLUGIN_SQUEEZEDSP_DSD_INT_LIN',
    dsdIntInt     => 'PLUGIN_SQUEEZEDSP_DSD_INT_INT',
    dsdIntMin     => 'PLUGIN_SQUEEZEDSP_DSD_INT_MIN',
    # the tabs, and the Sample Rate Converter, PCM and DSD Processing cards
    tabDsp      => 'PLUGIN_SQUEEZEDSP_LIVE_TAB_DSP',
    tabSrc      => 'PLUGIN_SQUEEZEDSP_LIVE_TAB_SRC',
    # the Signal tab
    tabSignal   => 'PLUGIN_SQUEEZEDSP_LIVE_TAB_SIGNAL',
    dspEngine   => 'PLUGIN_SQUEEZEDSP_DSP_ENGINE',
    wiki        => 'PLUGIN_SQUEEZEDSP_WIKI',
    xfeedSettings => 'PLUGIN_SQUEEZEDSP_XFEED_SETTINGS',
    tabPcm      => 'PLUGIN_SQUEEZEDSP_LIVE_TAB_PCM',
    tabDsd      => 'PLUGIN_SQUEEZEDSP_LIVE_TAB_DSD',
    tabPeq      => 'PLUGIN_SQUEEZEDSP_LIVE_TAB_PEQ',
    tabConv     => 'PLUGIN_SQUEEZEDSP_LIVE_TAB_CONV',
    tabXfeed    => 'PLUGIN_SQUEEZEDSP_LIVE_TAB_XFEED',
    src         => 'PLUGIN_SQUEEZEDSP_SRC',
    srcHelp     => 'PLUGIN_SQUEEZEDSP_SRC_HELP',
    convertTo   => 'PLUGIN_SQUEEZEDSP_SRC_CONVERT_TO',
    dsdRate     => 'PLUGIN_SQUEEZEDSP_SRC_DSD_RATE',
    # what the converter to DSD does with a DSD file (Upsample::dsdSource)
    dsdSource      => 'PLUGIN_SQUEEZEDSP_SRC_DSD_SOURCE',
    dsdSourceHelp  => 'PLUGIN_SQUEEZEDSP_SRC_DSD_SOURCE_HELP',
    dsdSourceUp    => 'PLUGIN_SQUEEZEDSP_SRC_DSD_SOURCE_UP',
    dsdSourceOwn   => 'PLUGIN_SQUEEZEDSP_SRC_DSD_SOURCE_OWN',
    dsdSourceLeave => 'PLUGIN_SQUEEZEDSP_SRC_DSD_SOURCE_LEAVE',
    # what each choice does, on its own button; the row's help keeps the DSF caveat
    dsdSourceUpHelp    => 'PLUGIN_SQUEEZEDSP_SRC_DSD_SOURCE_UP_HELP',
    dsdSourceOwnHelp   => 'PLUGIN_SQUEEZEDSP_SRC_DSD_SOURCE_OWN_HELP',
    dsdSourceLeaveHelp => 'PLUGIN_SQUEEZEDSP_SRC_DSD_SOURCE_LEAVE_HELP',
    filterCd    => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_CD',
    filterHiRes => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_HIRES',
    # the filter families' names: the dropdown and the Signal tab's row
    filterKaiser => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_KAISER',
    filterGauss => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_GAUSS',
    filterHalfBand => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_HALFBAND',
    filterSlow  => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_SLOW',
    filterNonRinging => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_NONRING',
    filterShort => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_SHORT',
    filterMedium => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_MEDIUM',
    filterLong  => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_LONG',
    filterXLong => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_XLONG',
    # the filter guide's link (filters.html), beside the SRC tab's filters and the DSD tab's modulator
    filterGuide => 'PLUGIN_SQUEEZEDSP_FILTER_GUIDE',
    pcmProc     => 'PLUGIN_SQUEEZEDSP_PCM_PROC',
    pcmProcHelp => 'PLUGIN_SQUEEZEDSP_PCM_PROC_HELP',
    dsdProc     => 'PLUGIN_SQUEEZEDSP_DSD_PROC',
    dsdProcHelp => 'PLUGIN_SQUEEZEDSP_DSD_PROC_HELP',
    dsdToPcm    => 'PLUGIN_SQUEEZEDSP_DSD_TO_PCM',
    dsdToDsd    => 'PLUGIN_SQUEEZEDSP_DSD_TO_DSD',
    decoder     => 'PLUGIN_SQUEEZEDSP_DSD_DECODER',
    encoder     => 'PLUGIN_SQUEEZEDSP_DSD_ENCODER',
    dspOffTab   => 'PLUGIN_SQUEEZEDSP_LIVE_DSP_OFF_TAB',
    preferNative    => 'PLUGIN_SQUEEZEDSP_PREFER_NATIVE',
    preferNativeOff => 'PLUGIN_SQUEEZEDSP_PREFER_NATIVE_OFF',
    # presets, convolution, crossfeed, the equaliser and the rest, with their help
    presetHelp  => 'PLUGIN_SQUEEZEDSP_PRESET_HELP',
    reset       => 'PLUGIN_SQUEEZEDSP_LIVE_RESET',
    clearLog    => 'PLUGIN_SQUEEZEDSP_LIVE_CLEAR_LOG',
    debugLog    => 'PLUGIN_SQUEEZEDSP_DEBUG_LOG',
    debugLogHelp => 'PLUGIN_SQUEEZEDSP_DEBUG_LOG_HELP',
    replayGain  => 'PLUGIN_SQUEEZEDSP_REPLAYGAIN',
    replayGainHelp => 'PLUGIN_SQUEEZEDSP_REPLAYGAIN_HELP',
    rgMode      => 'PLUGIN_SQUEEZEDSP_LIVE_RG_MODE',
    rgSmart     => 'PLUGIN_SQUEEZEDSP_LIVE_RG_SMART',
    rgTrack     => 'PLUGIN_SQUEEZEDSP_LIVE_RG_TRACK',
    rgAlbum     => 'PLUGIN_SQUEEZEDSP_LIVE_RG_ALBUM',
    rgFixed     => 'PLUGIN_SQUEEZEDSP_REPLAYGAIN_FIXED',
    spotifyGain => 'PLUGIN_SQUEEZEDSP_SPOTIFY_GAIN',
    spotifyGainHelp => 'PLUGIN_SQUEEZEDSP_SPOTIFY_GAIN_HELP',
    delay       => 'PLUGIN_SQUEEZEDSP_DELAY',
    delayHelp   => 'PLUGIN_SQUEEZEDSP_DELAY_HELP',
    loudness    => 'PLUGIN_SQUEEZEDSP_LOUDNESS',
    loudnessHelp => 'PLUGIN_SQUEEZEDSP_LOUDNESS_HELP',
    loudLevel   => 'PLUGIN_SQUEEZEDSP_LOUDLEVEL',
    loudLevelHelp => 'PLUGIN_SQUEEZEDSP_LOUDLEVEL_HELP',
    peqBands    => 'PLUGIN_SQUEEZEDSP_EQUALIZER',
    peqHelp     => 'PLUGIN_SQUEEZEDSP_EQUALIZER_HELP',
    add         => 'PLUGIN_SQUEEZEDSP_LIVE_ADD',
    band        => 'PLUGIN_SQUEEZEDSP_LIVE_BAND',
    remove      => 'PLUGIN_SQUEEZEDSP_LIVE_REMOVE',
    freq        => 'PLUGIN_SQUEEZEDSP_FREQ',
    gain        => 'PLUGIN_SQUEEZEDSP_GAIN',
    qHelp       => 'PLUGIN_SQUEEZEDSP_Q_HELP',
    slopeHelp   => 'PLUGIN_SQUEEZEDSP_SLOPE_HELP',
    peak        => 'PLUGIN_SQUEEZEDSP_PEAK',
    peakHelp    => 'PLUGIN_SQUEEZEDSP_PEAK_HELP',
    lowShelf    => 'PLUGIN_SQUEEZEDSP_LOWSHELF',
    lowShelfHelp => 'PLUGIN_SQUEEZEDSP_LOWSHELF_HELP',
    highShelf   => 'PLUGIN_SQUEEZEDSP_HIGHSHELF',
    highShelfHelp => 'PLUGIN_SQUEEZEDSP_HIGHSHELF_HELP',
    lowPass     => 'PLUGIN_SQUEEZEDSP_LOWPASS',
    lowPassHelp => 'PLUGIN_SQUEEZEDSP_LOWPASS_HELP',
    highPass    => 'PLUGIN_SQUEEZEDSP_HIGHPASS',
    highPassHelp => 'PLUGIN_SQUEEZEDSP_HIGHPASS_HELP',
    importFilters => 'PLUGIN_SQUEEZEDSP_IMPORTFILTERS',
    dropZone    => 'PLUGIN_SQUEEZEDSP_DROPZONE',
    chooseFile  => 'PLUGIN_SQUEEZEDSP_CHOOSEFILE',
    rewAsk      => 'PLUGIN_SQUEEZEDSP_LIVE_REW_ASK',
    wavAsk      => 'PLUGIN_SQUEEZEDSP_LIVE_WAV_ASK',
    fileLoaded  => 'PLUGIN_SQUEEZEDSP_LIVE_FILE_LOADED',
    fileImported => 'PLUGIN_SQUEEZEDSP_LIVE_FILE_IMPORTED',
    fileFailed  => 'PLUGIN_SQUEEZEDSP_LIVE_FILE_FAILED',
    fileType    => 'PLUGIN_SQUEEZEDSP_LIVE_FILE_TYPE',
    fileOne     => 'PLUGIN_SQUEEZEDSP_LIVE_FILE_ONE',
    fileNoFilters => 'PLUGIN_SQUEEZEDSP_LIVE_FILE_NOFILTERS',
    headphoneEq => 'PLUGIN_SQUEEZEDSP_HEADPHONEEQ',
    headphoneEqExp => 'PLUGIN_SQUEEZEDSP_HEADPHONEEQ_EXPERIMENTAL',
    headphoneEqHelp => 'PLUGIN_SQUEEZEDSP_HEADPHONEEQ_HELP',
    headphoneEqFind => 'PLUGIN_SQUEEZEDSP_HEADPHONEEQ_PLACEHOLDER',
    aeqFetch    => 'PLUGIN_SQUEEZEDSP_LIVE_AEQ_FETCH',
    aeqNone     => 'PLUGIN_SQUEEZEDSP_LIVE_AEQ_NONE',
    aeqFailed   => 'PLUGIN_SQUEEZEDSP_LIVE_AEQ_FAILED',
    aeqIndexFailed => 'PLUGIN_SQUEEZEDSP_LIVE_AEQ_INDEX_FAILED',
    firFile     => 'PLUGIN_SQUEEZEDSP_ROOMCORR',
    firHelp     => 'PLUGIN_SQUEEZEDSP_ROOMCORR_HELP',
    firNone     => 'PLUGIN_SQUEEZEDSP_FILTERNONE',
    firStrength => 'PLUGIN_SQUEEZEDSP_FIRSTRENGTH',
    firStrengthHelp => 'PLUGIN_SQUEEZEDSP_FIRSTRENGTH_HELP',
    crossfeed   => 'PLUGIN_SQUEEZEDSP_CROSSFEED',
    crossfeedHelp => 'PLUGIN_SQUEEZEDSP_CROSSFEED_HELP',
    # help for the rows we added
    rgModeHelp      => 'PLUGIN_SQUEEZEDSP_RG_MODE_HELP',
    upTargetHelp    => 'PLUGIN_SQUEEZEDSP_UPSAMPLE_TARGET_HELP',
    upMaxHelp       => 'PLUGIN_SQUEEZEDSP_UPSAMPLE_MAX_HELP',
    upDsdRateHelp   => 'PLUGIN_SQUEEZEDSP_UPSAMPLE_DSD_RATE_HELP',
    filterCdHelp    => 'PLUGIN_SQUEEZEDSP_UPSAMPLE_FILTER_CD_HELP',
    filterHiResHelp => 'PLUGIN_SQUEEZEDSP_UPSAMPLE_FILTER_HIRES_HELP',
    dsdOutHelp      => 'PLUGIN_SQUEEZEDSP_DSD_OUT_HELP',
    dsdCutoffHelp   => 'PLUGIN_SQUEEZEDSP_DSD_CUTOFF_HELP',
    dsdGainHelp     => 'PLUGIN_SQUEEZEDSP_DSD_GAIN_HELP',
    dsdIntegratorHelp => 'PLUGIN_SQUEEZEDSP_DSD_INTEGRATOR_HELP',
    dsdModHelp      => 'PLUGIN_SQUEEZEDSP_DSD_MOD_HELP',
    dsdDspHelp      => 'PLUGIN_SQUEEZEDSP_DSD_DSP_HELP',
    clipping    => 'PLUGIN_SQUEEZEDSP_LIVE_CLIPPING',
    clipNone    => 'PLUGIN_SQUEEZEDSP_LIVE_CLIP_NONE',
    clipYes     => 'PLUGIN_SQUEEZEDSP_LIVE_CLIP_YES',
    clipHistory => 'PLUGIN_SQUEEZEDSP_LIVE_CLIP_HISTORY',
    dsdDecoder  => 'PLUGIN_SQUEEZEDSP_LIVE_DSD_DECODER',
    dsdLowpass  => 'PLUGIN_SQUEEZEDSP_LIVE_DSD_LOWPASS',
    preamp      => 'PLUGIN_SQUEEZEDSP_PREAMP',
    headroom    => 'PLUGIN_SQUEEZEDSP_LIVE_HEADROOM',
    balanceLeft => 'PLUGIN_SQUEEZEDSP_LIVE_BALANCE_LEFT',
    balanceRight => 'PLUGIN_SQUEEZEDSP_LIVE_BALANCE_RIGHT',
    peakPreamp  => 'PLUGIN_SQUEEZEDSP_LIVE_PEAK_PREAMP',
    peakInternal => 'PLUGIN_SQUEEZEDSP_LIVE_PEAK_INTERNAL',
    peakRate    => 'PLUGIN_SQUEEZEDSP_LIVE_PEAK_RATE',
    peakOutput  => 'PLUGIN_SQUEEZEDSP_LIVE_PEAK_OUTPUT',
    peakLevel   => 'PLUGIN_SQUEEZEDSP_LIVE_PEAK_LEVEL',
    peakInput   => 'PLUGIN_SQUEEZEDSP_LIVE_PEAK_INPUT',
    preampHelp  => 'PLUGIN_SQUEEZEDSP_PREAMP_HELP',
    balance     => 'PLUGIN_SQUEEZEDSP_BALANCE',
    balanceHelp => 'PLUGIN_SQUEEZEDSP_BALANCE_HELP',
    width       => 'PLUGIN_SQUEEZEDSP_WIDTH',
    widthHelp   => 'PLUGIN_SQUEEZEDSP_WIDTH_HELP',
    apply       => 'PLUGIN_SQUEEZEDSP_LIVE_APPLY',
    # unsaved changes: shown beside the Save button, and in the page's own box when leaving
    unsaved     => 'PLUGIN_SQUEEZEDSP_LIVE_UNSAVED',
    leaveAsk    => 'PLUGIN_SQUEEZEDSP_LIVE_LEAVE_ASK',
    dontSave    => 'PLUGIN_SQUEEZEDSP_LIVE_DONT_SAVE',
    cancel      => 'PLUGIN_SQUEEZEDSP_LIVE_CANCEL',
    presets     => 'PLUGIN_SQUEEZEDSP_HTML_PRESETS',
    load        => 'PLUGIN_SQUEEZEDSP_LIVE_LOAD',
    del         => 'PLUGIN_SQUEEZEDSP_LIVE_DELETE',
    delAsk      => 'PLUGIN_SQUEEZEDSP_LIVE_DELETE_ASK',
    noPresets   => 'PLUGIN_SQUEEZEDSP_LIVE_NO_PRESETS',
    presetName  => 'PLUGIN_SQUEEZEDSP_LIVE_PRESET_NAME',
    updateAsk   => 'PLUGIN_SQUEEZEDSP_LIVE_UPDATE_ASK',
    update      => 'PLUGIN_SQUEEZEDSP_LIVE_UPDATE',
    path        => 'PLUGIN_SQUEEZEDSP_LIVE_PATH',
    speed       => 'PLUGIN_SQUEEZEDSP_LIVE_SPEED',
    realtime    => 'PLUGIN_SQUEEZEDSP_LIVE_REALTIME',
    totalCpu    => 'PLUGIN_SQUEEZEDSP_LIVE_TOTAL_CPU',
    measuring   => 'PLUGIN_SQUEEZEDSP_LIVE_MEASURING',
    stopped     => 'PLUGIN_SQUEEZEDSP_LIVE_STOPPED',
    paused      => 'PLUGIN_SQUEEZEDSP_LIVE_PAUSED',
    buffering   => 'BUFFERING',    # LMS's own word, in all its languages
    source      => 'PLUGIN_SQUEEZEDSP_LIVE_SOURCE',
    stages      => 'PLUGIN_SQUEEZEDSP_LIVE_STAGES',
    back        => 'PLUGIN_SQUEEZEDSP_LIVE_BACK',
    noPlayer    => 'PLUGIN_SQUEEZEDSP_LIVE_NO_PLAYER',
    saved       => 'PLUGIN_SQUEEZEDSP_LIVE_SAVED',
    saveFailed  => 'PLUGIN_SQUEEZEDSP_LIVE_SAVE_FAILED',
    off         => 'PLUGIN_SQUEEZEDSP_LIVE_OFF',
    dsdUp       => 'PLUGIN_SQUEEZEDSP_LIVE_UP_DSD',
);

sub labels { return {%LABELS} }

sub init {
    my ( $class, $version, $logfile, $tempdir ) = @_;
    $VERSION = defined $version ? $version : '';
    $LOGFILE = $logfile if ref $logfile eq 'SCALAR';
    $TEMPDIR = $tempdir if ref $tempdir eq 'SCALAR';
    $BOOT    = time();
    Slim::Web::Pages->addRawFunction( qr{^/squeezedsp/?$}, \&_handler );
    Slim::Web::Pages->addRawFunction( qr{^/squeezedsp/log(?:[/?]|$)}, \&_logHandler );
    Slim::Web::Pages->addRawFunction( qr{^/squeezedsp/bench(?:[/?]|$)}, \&_benchHandler );
    return;
}

sub _handler {
    my ( $httpClient, $response ) = @_;
    return unless $httpClient && $httpClient->connected;

    my $body = body();

    $response->code(200);
    $response->content_type('text/html; charset=utf-8');
    $response->header( 'Cache-Control' => 'no-cache, no-store, must-revalidate' );
    $response->header( Pragma          => 'no-cache' );
    $response->content_length( length $body );

    Slim::Web::HTTP::addHTTPResponse( $httpClient, $response, \$body );
    return;
}

# The document as bytes, as LMS counts a body's length. Used by this handler and by Plugin.pm handleWebIndex (the same
# page at plugins/SqueezeDSP/index.html).
sub body {
    my $body = page();
    $body = Encode::encode_utf8($body) if utf8::is_utf8($body);
    return $body;
}

# The document: the labels in the server's language (as JSON for the script), the version and the static files' key.
sub page {
    my %L = map { $_ => Slim::Utils::Strings::string( $LABELS{$_} ) } keys %LABELS;
    my $json = JSON::XS->new->ascii->canonical->encode( { strings => \%L, version => $VERSION } );
    $json =~ s{</}{<\\/}g;    # never a closing tag inside the script element
    my $v = _esc("$VERSION-$BOOT");
    my $html = $PAGE;
    $html =~ s/\@\@TITLE\@\@/_esc( $L{title} )/ge;
    # the player buttons' card is headed Player; the tab's title keeps the plugin's name
    $html =~ s/\@\@PLAYER\@\@/_esc( $L{player} )/ge;
    $html =~ s/\@\@V\@\@/$v/g;
    $html =~ s/\@\@DATA\@\@/$json/;
    return $html;
}

sub _esc {
    my $s = shift // '';
    $s =~ s/&/&amp;/g;
    $s =~ s/</&lt;/g;
    $s =~ s/>/&gt;/g;
    $s =~ s/"/&quot;/g;
    return $s;
}

# /squeezedsp/log: the engine's log (which LMS doesn't serve) as read-only plain text. Its last lines (lines=, default
# 300, at most 5000) from its last 2 MB, so a long log never holds the server; one player's (player=, id or name); those
# holding a text (match=, any case). With a player, its gapless note first.
our $LOG_TAIL = 2 * 1024 * 1024;

sub _logHandler {
    my ( $httpClient, $response ) = @_;
    return unless $httpClient && $httpClient->connected;

    my %q = eval { $response->request->uri->query_form };
    my $body = logText( \%q );
    $body = Encode::encode_utf8($body) if utf8::is_utf8($body);

    $response->code(200);
    $response->content_type('text/plain; charset=utf-8');
    $response->header( 'Cache-Control' => 'no-cache, no-store, must-revalidate' );
    $response->header( Pragma          => 'no-cache' );
    $response->content_length( length $body );

    Slim::Web::HTTP::addHTTPResponse( $httpClient, $response, \$body );
    return;
}

sub logText {
    my $q = shift || {};
    my $n = ( $q->{lines} // '' ) =~ /^\d+$/ ? $q->{lines} : 300;
    $n = 5000 if $n > 5000;
    $n = 1    if $n < 1;
    my $match = defined $q->{match} && length $q->{match} ? lc $q->{match} : undef;
    my $id;
    if ( defined $q->{player} && length $q->{player} ) {
        my $c = eval { Slim::Player::Client::getClient( $q->{player} ) };    # an id, an address or a name
        $id = $c ? $c->id : $q->{player};
    }
    my @out;
    if ( defined $id ) {
        my $note = eval { Plugins::SqueezeDSP::Gapless::read_note($id) };
        push @out, "# gapless note for $id: "
          . ( ref $note eq 'HASH' ? join( ' ', map { "$_=" . ( $note->{$_} // '' ) } qw(continues prev this follows next) ) : 'none' );
    }
    my $file = $$LOGFILE;
    my @lines;
    if ( defined $file && length $file && open( my $fh, '<', $file ) ) {
        binmode $fh;
        my $size = -s $fh || 0;
        if ( $size > $LOG_TAIL ) {
            seek( $fh, $size - $LOG_TAIL, 0 );
            <$fh>;    # the rest of a line cut in two
        }
        while ( my $l = <$fh> ) {
            $l =~ s/[\r\n]+\z//;
            next if defined $id    && index( $l,    $id ) < 0;
            next if defined $match && index( lc $l, $match ) < 0;
            push @lines, $l;
            shift @lines if @lines > $n;
        }
        close $fh;
    }
    else {
        push @out, '# no engine log: ' . ( defined $file && length $file ? $file : 'its path is not set' );
    }
    return join( '', map { "$_\n" } @out, @lines );
}

# /squeezedsp/bench: the engine's own loop timings (SqueezeDSP --bench, about 10 s of one core), as plain text, from
# the last run. run= starts one in the background at a lower priority (never two at once, never on Windows).
our $BENCH_STALE = 120;    # seconds: a run's part file older than this is a run that died

sub _benchHandler {
    my ( $httpClient, $response ) = @_;
    return unless $httpClient && $httpClient->connected;

    my %q = eval { $response->request->uri->query_form };
    my $body = benchText( \%q );
    $body = Encode::encode_utf8($body) if utf8::is_utf8($body);

    $response->code(200);
    $response->content_type('text/plain; charset=utf-8');
    $response->header( 'Cache-Control' => 'no-cache, no-store, must-revalidate' );
    $response->header( Pragma          => 'no-cache' );
    $response->content_length( length $body );

    Slim::Web::HTTP::addHTTPResponse( $httpClient, $response, \$body );
    return;
}

sub benchText {
    my $q   = shift || {};
    my $dir = $$TEMPDIR;
    return "# no temp folder\n" unless defined $dir && length $dir;
    my $out     = "$dir/bench.txt";
    my $part    = "$out.part";
    my $running = -e $part && time - ( stat _ )[9] < $BENCH_STALE;
    my @say;
    if ( defined $q->{run} && !$running ) {
        my $why = startBench( $part, $out );
        push @say, defined $why ? "# not started: $why" : '# started';
    }
    elsif ($running) {
        push @say, '# running';
    }
    my $last = '# none yet: /squeezedsp/bench?run=1';
    if ( open( my $fh, '<', $out ) ) {
        local $/;
        $last = <$fh> // '';
        $last =~ s/\n+\z//;
        close $fh;
    }
    return join( '', map { "$_\n" } @say, $last );
}

# Starts the engine's --bench in the background through /bin/sh, so LMS never waits on it. Writes to part, renamed to
# out when done. Returns undef when started, else the reason it didn't.
sub startBench {
    my ( $part, $out ) = @_;
    return 'not on Windows' if $^O =~ /MSWin/;
    my $bin = $Plugins::SqueezeDSP::Binary::ENGINE;
    return 'no engine' unless defined $bin && -x $bin;
    system( benchCommand( $bin, $part, $out ) );
    return;
}

# startBench's shell command, each path quoted for /bin/sh.
sub benchCommand {
    my $q = sub { ( my $s = shift ) =~ s/'/'\\''/g; "'$s'" };
    my ( $bin, $part, $out ) = map { $q->($_) } @_;
    return "(nice -n 10 $bin --bench > $part 2>&1; mv -f $part $out) </dev/null >/dev/null 2>&1 &";
}

$PAGE = <<'HTML';
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>@@TITLE@@</title>
<link rel="stylesheet" href="/material/html/font/font.css">
<script>
// Material's theme and colour, from the choice Material keeps in localStorage on this same origin: 'darker' is dark,
// 'auto' follows the system, a '-colored' or '-standard' suffix is a variant, a 'user:' theme lives under its own path.
(function () {
    var theme, col;
    try {
        theme = localStorage.getItem('lms-material::theme');
        col   = localStorage.getItem('lms-material::color');
    } catch (e) {}
    if (!theme || theme === 'darker') { theme = 'dark'; }
    if (theme === 'auto') {
        theme = (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
    }
    var parts = theme.split('-'), last = parts[parts.length - 1];
    if (parts.length > 1 && (last === 'colored' || last === 'standard')) { parts.pop(); }
    var name = parts.join('-');
    var isLight = theme.indexOf('light') === 0 || theme.indexOf('/light/') >= 0;
    function css(href) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); }
    css(name.indexOf('user:') === 0 ? '/material/usertheme/' + name.substring(5) : '/html/css/themes/' + (isLight ? 'light' : name) + '.min.css');
    if (col) { css(col.indexOf('user:') === 0 ? '/material/usercolor/' + col.substring(5) : '/html/css/colors/' + col + '.min.css'); }
    document.documentElement.className = isLight ? 'lt' : 'dk';
}());
// Material's colours before the first draw: inside Material's dialog, Material copies these values onto the page only
// once the frame has loaded, and may show the frame before that, so the same values are copied here as the head is
// read. Outside Material: nothing.
(function () {
    var pw = null, page = null;
    try { pw = window.parent !== window && window.parent.document ? window.parent : null; } catch (e) { pw = null; }
    try { page = pw && pw.document.getElementById('iframe-page'); } catch (e) { page = null; }
    if (!page) { return; }
    try {
        var cs = pw.getComputedStyle(page);
        ['--std-font-size', '--background-color', '--primary-color', '--accent-color', '--pq-current-color',
         '--inverted-text-color', '--popup-background-color', '--list-hover-color', '--text-color', '--icon-color',
         '--dark-text-color', '--light-text-color', '--menu-dlg-shadow', '--all-pad', '--scrollbar-thumb-color',
         '--std-scrollbar-thumb-color', '--scrollbar-thumb-hover-color', '--std-scrollbar-thumb-hover-color',
         '--list-item-border-color'].forEach(function (n) {
            var v = cs.getPropertyValue(n);
            if (v) { document.documentElement.style.setProperty(n, v); }
        });
    } catch (e) {}
}());
// drawn whole, never in stages: the page stays hidden until its first round of reads has drawn, at most 1.5 s
document.documentElement.classList.add('sqdsp-wait');
setTimeout(function () { document.documentElement.classList.remove('sqdsp-wait'); }, 1500);
</script>
<link rel="stylesheet" href="/plugins/SqueezeDSP/live/sqdsp_live.css?v=@@V@@">
</head>
<body>
<div class="wrap">
  <!-- the top bar: the info icon to the wiki (Material Design Icons' info_outline, Apache 2.0), the status dot and
       Saved at the left; Reset (sqdsp_live.js) and Back at the right -->
  <div class="top">
    <button type="button" class="info" id="wiki"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z"/></svg></button>
    <span class="dot" id="dot"></span>
    <span class="flash" id="flash"></span>
    <span class="topright">
      <span id="topacts"></span>
      <button type="button" id="back"></button>
    </span>
  </div>
  <div class="err" id="err"></div>
  <div class="card pickcard hide" id="pickcard"><h2>@@PLAYER@@</h2><div class="pick" id="pick"></div></div>
  <div id="app"></div>
</div>
<script>var SQDSP = @@DATA@@;</script>
<script src="/plugins/SqueezeDSP/js/sqdsp_peq_lib.js?v=@@V@@"></script>
<script src="/plugins/SqueezeDSP/js/sqdsp_graph.js?v=@@V@@"></script>
<script src="/plugins/SqueezeDSP/js/sqdsp_autoeq.js?v=@@V@@"></script>
<script src="/plugins/SqueezeDSP/js/sqdsp_width.js?v=@@V@@"></script>
<script src="/plugins/SqueezeDSP/js/sqdsp_path.js?v=@@V@@"></script>
<script src="/plugins/SqueezeDSP/js/sqdsp_ask.js?v=@@V@@"></script>
<script src="/plugins/SqueezeDSP/js/sqdsp_tip.js?v=@@V@@"></script>
<script src="/plugins/SqueezeDSP/js/sqdsp_combo.js?v=@@V@@"></script>
<script src="/plugins/SqueezeDSP/live/sqdsp_live.js?v=@@V@@"></script>
</body>
</html>
HTML

1;
