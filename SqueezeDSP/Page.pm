package Plugins::SqueezeDSP::Page;
# The SqueezeDSP page (docs/fork-plan.md, round 2): one player's signal path, its processing
# speed, and every setting the classic page has (since 0.1.72.57, Simon 2026-11-20: "interface
# parity"). The user picks one interface (the plugin's pref interface, 'classic' by default): with
# the classic one chosen this address sends the browser to the classic page, and the classic
# page's address serves this same page with the new one chosen (Plugin.pm handleWebIndex, body below;
# Material's player menu and its Extras both open that address: Plugin.pm postinitPlugin).
#
# A RAW HANDLER, so the bytes below are the whole document: no template and no skin. The classic
# page is a template inside the classic skin's settings shell, which Material then frames, and
# that shell's custom-select widgets are what showed the wrong value after a reload (ledger, THE
# DROPDOWN SHOWS ITS FIRST OPTION). Here a select is a plain select. The recipe is HQPlayer
# Bridge's Live page (Live.pm there), and its two traps hold here too:
#   - a raw handler owns its STATUS CODE and its FRAMING: LMS fills in neither, so a missing
#     code goes out as "HTTP/1.1  " and a missing Content-Length leaves the browser waiting
#     for the end of a kept-alive connection;
#   - the version is handed in at init, never fetched from Plugin.pm at request time: a page
#     module that calls into Plugin.pm without loading it dies part way through the handler.
# The page itself is a NON-interpolating heredoc with @@NAME@@ placeholders, so nothing in its
# script is Perl's before it is JavaScript's. The script and the stylesheet are static files
# beside the classic page's (HTML/EN/plugins/SqueezeDSP/live/), which LMS serves with a week's
# cache, so their URLs carry the version and the server's start time.
# Since 0.1.72.40 it also serves the engine's log as plain text at /squeezedsp/log (logText, below), the log's path
# handed in at init as a reference, as the version is.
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
    # native DSD (the native round): the DSP rate's third choice and its integrator
    dsdNative     => 'PLUGIN_SQUEEZEDSP_DSD_NATIVE',
    dsdIntegrator => 'PLUGIN_SQUEEZEDSP_DSD_INTEGRATOR',
    dsdIntLin     => 'PLUGIN_SQUEEZEDSP_DSD_INT_LIN',
    dsdIntInt     => 'PLUGIN_SQUEEZEDSP_DSD_INT_INT',
    dsdIntMin     => 'PLUGIN_SQUEEZEDSP_DSD_INT_MIN',
    # the tabs and the Sample Rate Converter, PCM and DSD Processing cards (Simon 2026-11-03)
    tabDsp      => 'PLUGIN_SQUEEZEDSP_LIVE_TAB_DSP',
    tabSrc      => 'PLUGIN_SQUEEZEDSP_LIVE_TAB_SRC',
    # the Signal tab, first, under a DSP Engine heading (Simon 2026-12-10)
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
    # what each choice does, on its own button (Simon 2026-11-25: "tool tips on the upsample DSD choices explaining what
    # they do"); the row's help keeps the DSF caveat
    dsdSourceUpHelp    => 'PLUGIN_SQUEEZEDSP_SRC_DSD_SOURCE_UP_HELP',
    dsdSourceOwnHelp   => 'PLUGIN_SQUEEZEDSP_SRC_DSD_SOURCE_OWN_HELP',
    dsdSourceLeaveHelp => 'PLUGIN_SQUEEZEDSP_SRC_DSD_SOURCE_LEAVE_HELP',
    filterCd    => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_CD',
    filterHiRes => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_HIRES',
    # the filter family's names (0.1.72.44): the dropdown and the signal path's row
    filterKaiser => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_KAISER',
    filterGauss => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_GAUSS',
    filterHalfBand => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_HALFBAND',
    filterSlow  => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_SLOW',
    filterNonRinging => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_NONRING',
    filterShort => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_SHORT',
    filterMedium => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_MEDIUM',
    filterLong  => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_LONG',
    filterXLong => 'PLUGIN_SQUEEZEDSP_SRC_FILTER_XLONG',
    # the filter guide's link (filters.html, 0.1.72.59): beside the filters on the SRC tab and the modulator on the DSD tab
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
    classicUi   => 'PLUGIN_SQUEEZEDSP_LIVE_CLASSIC_UI',
    # the controls that were on the classic page alone until 0.1.72.57 (Simon 2026-11-20: "interface parity"), with
    # the classic page's own labels and help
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
    # the help for rows that had none (Simon 2026-12-10: "add some tool tips for our added settings")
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
    dsdNoLowpass => 'PLUGIN_SQUEEZEDSP_LIVE_DSD_NO_LOWPASS',
    preamp      => 'PLUGIN_SQUEEZEDSP_PREAMP',
    preampHelp  => 'PLUGIN_SQUEEZEDSP_PREAMP_HELP',
    balance     => 'PLUGIN_SQUEEZEDSP_BALANCE',
    balanceHelp => 'PLUGIN_SQUEEZEDSP_BALANCE_HELP',
    width       => 'PLUGIN_SQUEEZEDSP_WIDTH',
    widthHelp   => 'PLUGIN_SQUEEZEDSP_WIDTH_HELP',
    apply       => 'PLUGIN_SQUEEZEDSP_LIVE_APPLY',
    # settings waiting to be saved, said plainly (Simon 2026-11-25: "the UI needs to feedback and say settings will be
    # lost or save now"): beside the button while they wait, and in the page's own box when leaving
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
    notInPath   => 'PLUGIN_SQUEEZEDSP_LIVE_NOT_IN_PATH',
    stopped     => 'PLUGIN_SQUEEZEDSP_LIVE_STOPPED',
    paused      => 'PLUGIN_SQUEEZEDSP_LIVE_PAUSED',
    source      => 'PLUGIN_SQUEEZEDSP_LIVE_SOURCE',
    stages      => 'PLUGIN_SQUEEZEDSP_LIVE_STAGES',
    float       => 'PLUGIN_SQUEEZEDSP_LIVE_FLOAT',
    back        => 'PLUGIN_SQUEEZEDSP_LIVE_BACK',
    noPlayer    => 'PLUGIN_SQUEEZEDSP_LIVE_NO_PLAYER',
    saved       => 'PLUGIN_SQUEEZEDSP_LIVE_SAVED',
    saveFailed  => 'PLUGIN_SQUEEZEDSP_LIVE_SAVE_FAILED',
    off         => 'PLUGIN_SQUEEZEDSP_LIVE_OFF',
    bypassed    => 'PLUGIN_SQUEEZEDSP_LIVE_UP_BYPASSED',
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

    # the classic interface chosen (the plugin's pref interface, Simon 2026-11-20): this page never runs then; the
    # browser goes to the classic page for the same player, inside Material's skin when Material asked for this page
    # (its entry in each player's menu and its Home tile, registered whichever interface is chosen)
    if ( interface() ne 'new' ) {
        my %q    = eval { $response->request->uri->query_form };
        my $ref  = eval { $response->request->header('Referer') } // '';
        my $base = $ref =~ m{^https?://[^/]+/material/} ? '/material/' : '/';
        my $to   = $base . 'plugins/SqueezeDSP/index.html' . ( defined $q{player} && length $q{player} ? '?player=' . uriEsc( $q{player} ) : '' );
        my $none = '';
        $response->code(302);
        $response->header( Location        => $to );
        $response->header( 'Cache-Control' => 'no-cache, no-store, must-revalidate' );
        $response->content_length(0);
        Slim::Web::HTTP::addHTTPResponse( $httpClient, $response, \$none );
        return;
    }

    my $body = body();

    $response->code(200);
    $response->content_type('text/html; charset=utf-8');
    $response->header( 'Cache-Control' => 'no-cache, no-store, must-revalidate' );
    $response->header( Pragma          => 'no-cache' );
    $response->content_length( length $body );

    Slim::Web::HTTP::addHTTPResponse( $httpClient, $response, \$body );
    return;
}

# the document as octets on the wire: LMS counts a body's length under use bytes (Slim::Web::HTTP
# prepareResponseForSending); this handler's and Plugin.pm handleWebIndex's (the same page at the classic address)
sub body {
    my $body = page();
    $body = Encode::encode_utf8($body) if utf8::is_utf8($body);
    return $body;
}

# the labels in the server's language as JSON, safe inside a script element: this page's, and the classic page's for the
# signal path both draw (js/sqdsp_path.js; Plugin.pm handleWebIndex, 0.1.72.77)
sub stringsJSON {
    my %L = map { $_ => Slim::Utils::Strings::string( $LABELS{$_} ) } keys %LABELS;
    my $json = JSON::XS->new->ascii->canonical->encode( \%L );
    $json =~ s{</}{<\\/}g;
    return $json;
}

# The document: the labels in the server's language, as JSON the script reads; the version and
# the cache key for the static files
sub page {
    my %L = map { $_ => Slim::Utils::Strings::string( $LABELS{$_} ) } keys %LABELS;
    my $json = JSON::XS->new->ascii->canonical->encode( { strings => \%L, version => $VERSION } );
    $json =~ s{</}{<\\/}g;    # never a closing tag inside the script element
    my $v = _esc("$VERSION-$BOOT");
    my $html = $PAGE;
    $html =~ s/\@\@TITLE\@\@/_esc( $L{title} )/ge;
    # the player buttons' card is headed Player (Simon 2026-12-09: "We dont need the text saying Squeezedsp (Gipsy SRC
    # Version) on all views its in the main material menu have it say Player as the are below", then "Line up Player
    # properly as its offset, also ensure spacing is same as other menu headings": a card's h2, as Signal path's); the
    # tab's title keeps the name
    $html =~ s/\@\@PLAYER\@\@/_esc( $L{player} )/ge;
    $html =~ s/\@\@V\@\@/$v/g;
    $html =~ s/\@\@DATA\@\@/$json/;
    return $html;
}

# the interface the user chose (Plugin.pm's pref, read here directly: Page.pm calls nothing in Plugin.pm)
sub interface {
    my $v = eval { Slim::Utils::Prefs::preferences('plugin.squeezedsp')->get('interface') };
    return ( defined $v && $v eq 'new' ) ? 'new' : 'classic';
}

# a value for a URL's query
sub uriEsc {
    my $s = shift // '';
    utf8::encode($s) if utf8::is_utf8($s);
    $s =~ s/([^A-Za-z0-9\-_.~])/sprintf('%%%02X', ord $1)/ge;
    return $s;
}

sub _esc {
    my $s = shift // '';
    $s =~ s/&/&amp;/g;
    $s =~ s/</&lt;/g;
    $s =~ s/>/&gt;/g;
    $s =~ s/"/&quot;/g;
    return $s;
}

# /squeezedsp/log (0.1.72.40, Simon: "make the logs viewable over HTTP"): the engine's log, squeezedsp.log in LMS's log
# folder, which LMS does not serve, as plain text and read-only: its last lines (lines=, default 300, at most 5000) from
# its last 2 MB (read from there, so a long log never holds the server), one player's (player=, its id or its name; the
# engine writes the player's id on each line), those holding a text (match=, any case). With a player, its gapless
# note first (Gapless.pm), as the plugin last wrote it.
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

# /squeezedsp/bench (0.1.72.46, Simon 2026-11-06: x86 figures from the server's own CPU, with no ssh and no play test):
# the engine's own timing of its loops (SqueezeDSP --bench, about ten seconds of one core), as plain text, the last
# run's. run= starts one in the background at a lower priority (never two at once, never on Windows).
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

# startBench: the engine's --bench into part, renamed to out when it ends, through /bin/sh in the background so LMS
# never waits on it. undef when started, else why not.
sub startBench {
    my ( $part, $out ) = @_;
    return 'not on Windows' if $^O =~ /MSWin/;
    my $bin = $Plugins::SqueezeDSP::Binary::ENGINE;
    return 'no engine' unless defined $bin && -x $bin;
    system( benchCommand( $bin, $part, $out ) );
    return;
}

# benchCommand: startBench's shell command, each path quoted for /bin/sh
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
// Material's theme, read the way the classic skin's settings header reads it: Material records
// the choice in localStorage on this same origin. 'darker' is dark, 'auto' follows the system, a
// '-colored' or '-standard' suffix is a variant, a 'user:' theme lives under its own path.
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
// MATERIAL'S COLOURS BEFORE THE FIRST DRAW (0.1.72.77; Discography's materialLook, 0.56.162): inside Material's dialog,
// Material copies these names from its #iframe-page onto this page only on the frame's load (iframe-dialog.js copyVars,
// 542-565), and shows the frame after 500 ms if the load is slower; so the same names from the same place, here, as the
// head is read. Material's own copy follows with the same values. Outside Material: nothing.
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
// DRAWN WHOLE, NEVER IN STAGES (Simon 2026-12-10: Material's switch reloads the page, "I feel you likely can make it
// smoother"): the page stays hidden until its first round of reads has drawn (sqdsp_live.js done), at most 1.5 s
document.documentElement.classList.add('sqdsp-wait');
setTimeout(function () { document.documentElement.classList.remove('sqdsp-wait'); }, 1500);
</script>
<link rel="stylesheet" href="/plugins/SqueezeDSP/live/sqdsp_live.css?v=@@V@@">
</head>
<body>
<div class="wrap">
  <!-- the top bar (Simon 2026-12-10: "remove version number completely and on web the player is repeated next to it. Move
       the interface button to be on the left it should say Classic Veiw, New View. Reset moves to the right. We have
       the material info icon to show the wiki this replaces the ?"): Classic View, the status dot and Saved at the left;
       the info icon (Material's info_outline, Material Design Icons, Apache 2.0) beside Classic View, well away from Reset
       (Simon 2026-12-10: "move the info button to next to view button but not too close"), Reset (sqdsp_live.js) alone at
       the right, as on the classic page -->
  <div class="top">
    <button type="button" id="classic"></button>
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
