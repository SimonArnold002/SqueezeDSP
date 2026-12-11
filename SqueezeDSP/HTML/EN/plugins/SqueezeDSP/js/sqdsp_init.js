/*---------------------------------------------------
Initialization and Event Handlers
-----------------------------------------------------*/

function initializeApp() {
    // every help on hover in one box, both pages' (js/sqdsp_tip.js): the skin's .tooltip boxes read from there
    if (typeof SqdspTip !== 'undefined') SqdspTip.start();

    SqueezeDSPGetList(function(data) {
        LocalBuildLists(data);
        SqueezeDSPFetchCurrentSettings(LocalUpdateSettings);
    });
    // the PEQ Bands row has no type buttons: Add makes a peak, each band picks its own (0.1.72.77)
    // the player buttons (0.1.72.77, sqdsp_core.js)
    LocalStartPlayers();
    // DSP, Exact length and Debug on one row on every device (0.1.72.77, sqdsp_core.js)
    LocalPlaceSwitches();
    // the tabs as a row wider than a phone (sqdsp_core.js LocalTabRow), then each tab's help
    LocalTabRow();
    LocalTabHelp();
    // the Signal tab's path rows (0.1.72.77, sqdsp_core.js)
    LocalBuildSignal();
    // the phone's dropdowns in place of rows of buttons (Crossfeed, DSD's low-pass and integrator), kept with them
    // (0.1.72.77, sqdsp_core.js)
    LocalPhoneSelects();
    // the open tab's card down to the support links (js/sqdsp_width.js SqdspFill)
    if (typeof SqdspFill !== 'undefined') SqdspFill.start(function () {
        return [].filter.call(document.querySelectorAll('.sqdsp-pane'), function (p) { return p.getClientRects().length; })[0] || null;
    }, 'minHeight');
    // the preset name box with the presets' list (sqdsp_core.js LocalPresetBox)
    LocalPresetBox();
    // inside Material's dialog: its own close question while changes wait for a Save, its Save sending them
    // (js/sqdsp_ask.js SqdspAsk.track; LocalRenderSave keeps it in step)
    if (typeof SqdspAsk !== 'undefined') {
        SQDSP_NOTE = SqdspAsk.track(sqdspWaiting, function () { return sqdspWaiting() ? sqdspSaveBody(SqueezeDSPData.Client) : null; });
        SQDSP_NOTE();
        SqdspAsk.placePlayerMenu();     // (that switch's menu clear of a phone's status bar)
        // Material's own player switch (its title bar) asks first too; the browser's question then not asked on top
        SqdspAsk.guardPlayer(sqdspWaiting, function (go) {
            sqdspLeaveGuard(function () {
                if (typeof handleUnsavedChanges === 'function') window.removeEventListener('beforeunload', handleUnsavedChanges);
                go();
            });
        });
    }
    
	
    setInterval(GetLogSummary, 30 * 1000);
}
