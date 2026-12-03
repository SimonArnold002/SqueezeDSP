/*---------------------------------------------------
Initialization and Event Handlers
-----------------------------------------------------*/

function initializeApp() {
    if (typeof myPlayer !== 'undefined' && typeof playerid !== 'undefined') {
        myPlayer.value = playerid;
    }

    SqueezeDSPGetList(function(data) {
        LocalBuildLists(data);
        SqueezeDSPFetchCurrentSettings(LocalUpdateSettings);
    });
    BuildFilterType("PEQ-filter-selector", "peak");
    
	
    setInterval(GetLogSummary, 30 * 1000);
}

function handleFileSelection(event) {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    
    if (files.length > 1) {
        outputlist('Only 1 file at a time Please');
        event.target.value = '';
        return;
    }

    const file = files[0];
    const extension = file.name.split('.').pop().toLowerCase();

    if (extension === 'txt') {
        readFile(file, ConfirmREW);
    } else if (extension === 'wav') {
        importWavFile(file, outputlist, refreshFIRWavList);
    } else {
        outputlist('Unsupported file type: ' + extension);
    }

    event.target.value = '';
}

function handleUnsavedChanges(event) {
    // anything waiting for a Save (sqdsp_data.js)
    if (typeof sqdspWaiting === 'function' && sqdspWaiting()) {
        event.preventDefault();
        event.returnValue = 'You have unsaved changes. Press Leave to exit and Cancel to go back.';
        return event.returnValue;
    }
}
