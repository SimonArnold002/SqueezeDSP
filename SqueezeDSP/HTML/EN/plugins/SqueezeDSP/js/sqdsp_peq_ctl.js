/*---------------------------------------------------
DSP Controls (PEQ, Filters, etc.)
-----------------------------------------------------*/

let highPassHelp = document.getElementById('HighPass_Help')?.value || "High Pass Help";
let lowPassHelp = document.getElementById('LowPass_Help')?.value || "Low Pass Help";
let lowShelfHelp = document.getElementById('LowShelf_Help')?.value || "Low Shelf Help";
let highShelfHelp = document.getElementById('HighShelf_Help')?.value || "High Shelf Help";
let peakHelp = document.getElementById('Peak_Help')?.value || "Peak Help";

let peakdesc = document.getElementById('Peak_Desc')?.value || "Peak";
let highPassdesc = document.getElementById('HighPass_Desc')?.value || "High Pass";
let lowPassdesc = document.getElementById('LowPass_Desc')?.value || "Low Pass";
let lowShelfdesc = document.getElementById('LowShelf_Desc')?.value || "Low Shelf";
let highShelfdesc = document.getElementById('HighShelf_Desc')?.value || "High Shelf";

let freqDesc = document.getElementById('Freq_Desc')?.value || "Frequency";
let gainDesc = document.getElementById('Gain_Desc')?.value || "Gain";
let qHelp = document.getElementById('Q_Help')?.value || "Quality factor";
let slopeHelp = document.getElementById('Slope_Help')?.value || "Slope";

let filterTypes = [];

function updateTextConstants() {
    highPassHelp = document.getElementById('HighPass_Help')?.value || "High Pass Help";
    lowPassHelp = document.getElementById('LowPass_Help')?.value || "Low Pass Help";
    lowShelfHelp = document.getElementById('LowShelf_Help')?.value || "Low Shelf Help";
    highShelfHelp = document.getElementById('HighShelf_Help')?.value || "High Shelf Help";
    peakHelp = document.getElementById('Peak_Help')?.value || "Peak Help";

    peakdesc = document.getElementById('Peak_Desc')?.value || "Peak";
    highPassdesc = document.getElementById('HighPass_Desc')?.value || "High Pass";
    lowPassdesc = document.getElementById('LowPass_Desc')?.value || "Low Pass";
    lowShelfdesc = document.getElementById('LowShelf_Desc')?.value || "Low Shelf";
    highShelfdesc = document.getElementById('HighShelf_Desc')?.value || "High Shelf";

    freqDesc = document.getElementById('Freq_Desc')?.value || "Frequency";
    gainDesc = document.getElementById('Gain_Desc')?.value || "Gain";
    qHelp = document.getElementById('Q_Help')?.value || "Quality factor";
    slopeHelp = document.getElementById('Slope_Help')?.value || "Slope";

    filterTypes = [
        { value: "peak", label: peakdesc, abbr: "P",  tooltip: peakHelp },
        { value: "lowshelf", label: lowShelfdesc, abbr: "LS", tooltip: lowShelfHelp },
        { value: "highshelf", label: highShelfdesc, abbr: "HS", tooltip: highShelfHelp },
        { value: "lowpass", label: lowPassdesc, abbr: "LP", tooltip: lowPassHelp },
        { value: "highpass", label: highPassdesc, abbr: "HP", tooltip: highPassHelp }
    ];
}

function createDefaultFilter() {
    return {
        FilterType: 'peak',
        Frequency: 1000,
        Gain: 0,
        Slope: 1.41,
        SlopeType: 'Q'
    };
}

function roundToNearest(numIn, roundto = 5) {
    return Math.round(numIn / roundto) * roundto;
}

function LocalbuildPEQ(filters, labeltype) {
    try {
        let myHTML = '';

        const createBand = (bandIndex, filter) => {
            const isPassFilter = filter.FilterType === 'lowpass' || filter.FilterType === 'highpass';
            const filterType = filter.FilterType.toLowerCase();
            
            let slopeMin, slopeMax, slopeStep, slopeLabel, slopeTooTip;
            const isSlopeFilter = (filter.SlopeType === 'slope');

            if (isSlopeFilter) {
                slopeMin = 0.05;
                slopeMax = 1.2;
                slopeStep = 0.01;
                slopeLabel = 'Slope';
                slopeTooTip = slopeHelp;
            } else {
                slopeMin = 0.1;
                slopeMax = 20;
                slopeStep = 0.01;
                slopeLabel = 'Q';
                slopeTooTip = qHelp;
            }
            
            const freqPos = log2LinearMapper(filter.Frequency);
            
            return `
            <TABLE class="table-container" id="control_${labeltype}_${bandIndex}" >
                <TR>
                    <TD class="rowTitle"><span style="font-weight: bold;">Band ${bandIndex + 1}</span></TD>
                    <TD class="rowBody" > 
                        <div class="filter-group-alt">
                            ${filterTypes.map(type => `
                                <div class="filter-type-container">
                                    <label class="filter-type">
                                        <input type="radio" name="${labeltype}.${bandIndex}.filtertype" 
                                                value="${type.value}" ${filterType === type.value ? 'checked' : ''}
                                                onchange="handleFilterTypeChange(this, ${bandIndex}); updateFilterGraphFromControl(this)">
                                        <span class="full-label">${type.label}</span>
                                        <span class="abbr-label">${type.abbr}</span>
                                    </label>
                                    <span class="tooltiptext">${type.tooltip}</span>
                                </div>
                            `).join('')}
                        </div>
                        <!-- a phone: the type as a dropdown, the buttons hidden (Simon 2026-12-10: "on both views on mobie
                             lets have a dropdown selector for the PEQ type they dont fit on mobile and looks messy";
                             sqdsp_all.css); the types' help is PEQ Bands' -->
                        <div class="sqdsp-peqtype"><select class="sqdsp-select" id="${labeltype}.${bandIndex}.typesel"
                                aria-label="Band ${bandIndex + 1}"
                                onchange="handleFilterTypeChange(this, ${bandIndex}); updateFilterGraphFromControl(this)">
                            ${filterTypes.map(type => `<option value="${type.value}" ${filterType === type.value ? 'selected' : ''}>${type.label}</option>`).join('')}
                        </select></div>
                    </TD>
                    <TD class="rowSuffix" style="text-align: right;">
                        <button class="sqdsp-click button button-red" type="button"
                                aria-label="Band ${bandIndex + 1}: ${(typeof SQDSP_L !== 'undefined' && SQDSP_L.remove) || 'Remove'}"
                                onclick="deleteFilterByIndex(${bandIndex});">${(typeof SQDSP_L !== 'undefined' && SQDSP_L.remove) || 'Remove'}</button>
                    </TD>
                </TR>
                <TR>
                    <TD class="rowTitle">${freqDesc}</TD>
                    <TD class="Slide">
                        <input class="range" type="range" orient="horizontal"
                               min="0" max="100" step="0.01" 
                               value="${freqPos}"
                               onpointerdown="showBubble(this)" 
                               onpointerup="hideBubble(this)" 
                               ondblclick="SliderReset.call(this)"
                               onchange="iSlide(this); updateFilterGraphFromControl(this)" 
                               id="${labeltype}.${bandIndex}.Frequency">
                        <output id="${labeltype}.${bandIndex}.FrequencyBubble" class="bubble"></output>
                    </TD>
                    <TD class="rowSuffix">
                        <Input type="number" onChange="valInputLog(this, true); updateFilterGraphFromControl(this)" 
                               min="20" max="20000" step="1" 
                               class="OutputVal" id="val_${labeltype}.${bandIndex}.Frequency" 
                               value="${filter.Frequency}">
                    </TD>
                </TR>
                ${!isPassFilter ? `
                <TR>
                    <TD class="rowTitle">${gainDesc}</TD>
                    <TD class="Slide">
                        <input class="range" type="range" orient="horizontal"
                               min="-25" max="15" step="0.1" 
                               value="${filter.Gain}"
                               onpointerdown="showBubble(this)" 
                               onpointerup="hideBubble(this)" 
                               ondblclick="SliderReset.call(this)"
                               onchange="iSlide(this); updateFilterGraphFromControl(this)" 
                               id="${labeltype}.${bandIndex}.Gain">
                        <output id="${labeltype}.${bandIndex}.GainBubble" class="bubble"></output>
                    </TD>
                    <TD class="rowSuffix">
                        <Input type="number" onChange="valInputDecimal(this, false); updateFilterGraphFromControl(this)" 
                               min="-25" max="15" step="0.1" 
                               class="OutputVal" id="val_${labeltype}.${bandIndex}.Gain" 
                               value="${filter.Gain}">
                    </TD>
                </TR>
                ` : ''}
                <TR>
                    <TD class="rowTitle">
                        <div class="tooltip">${slopeLabel}<span class="tooltiptext">${slopeTooTip}</span></div>
                    </TD>
                    <TD class="Slide">
                        <input class="range" type="range" orient="horizontal"
                               min="${slopeMin}" max="${slopeMax}" step="${slopeStep}" 
                               value="${filter.Slope}"
                               onpointerdown="showBubble(this)" 
                               onpointerup="hideBubble(this)" 
                               ondblclick="SliderReset.call(this)"
                               onchange="iSlide(this); updateFilterGraphFromControl(this)" 
                               id="${labeltype}.${bandIndex}.Slope">
                        <output id="${labeltype}.${bandIndex}.SlopeBubble" class="bubble"></output>
                    </TD>
                    <TD class="rowSuffix">
                        <Input type="number" onChange="valInputDecimal(this, false); updateFilterGraphFromControl(this)" 
                               min="${slopeMin}" max="${slopeMax}" step="${slopeStep}" 
                               class="OutputVal" id="val_${labeltype}.${bandIndex}.Slope" 
                               value="${filter.Slope}">
                    </TD>
                </TR>
            </TABLE>
            `;
        };

        for (let i = 0; i < filters.length; i++) {
            const filter = filters[i];
            myHTML += createBand(i, {
                FilterType: filter.FilterType || 'peak',
                Frequency: filter.Frequency || 1000,
                Gain: filter.Gain || 0,
                Slope: filter.Slope || (filter.SlopeType === 'slope' ? 0.3 : 1.41),
                SlopeType: filter.SlopeType || 'Q'
            });
        }

        return myHTML;
    } catch (e) {
        console.error("Error building PEQ profile:", e);
        return '<div class="error">Error building PEQ controls</div>';
    }
}


function AddPEQBand() {
    const client = SqueezeDSPData.Client;
    if (!client.Filters) client.Filters = [];
    
    // SqueezeDSP fork (0.1.72.77): a peak; the band's own type buttons change it (peqTakeDefaults, sqdsp_peq_lib.js)
    const selectedFilterType = 'peak';
    let frequency = 1000;
    let gain = 0;
    let slopeValue = 1.41;
    let slopeType = "Q";
    
    switch (selectedFilterType) {
        case "lowshelf":
            slopeType = "slope";
            slopeValue = 0.3;
            frequency = 300;
            gain = 3.0;
            break;
        case "highshelf":
            slopeType = "slope";
            slopeValue = 0.3;
            frequency = 8000;
            gain = 3.0;
            break;
        case "highpass":
            slopeType = "Q";
            slopeValue = 0.79;
            frequency = 20;
            break;    
        case "lowpass":
            slopeType = "Q";
            slopeValue = 0.73;
            frequency = 20000;
            break;
        default:
            slopeType = "Q";
            slopeValue = 1.41;
            frequency = 1000;
            gain = 0;
            break;
    }
    
    client.Filters.push({
        FilterType: selectedFilterType,
        Frequency: frequency,
        Gain: gain,
        Slope: slopeValue,
        SlopeType: slopeType
    });
    
    LocalChanged('Filters');
    rebuildPEQUI('peqContainer');
    // SqueezeDSP fork (0.1.72.77): the graph to the top after Add (Simon 2026-12-10: "when user press add should focus to
    // the PEQ so graph is at top of screen"), as far as the page scrolls; the frame's own page only (the SqueezeDSP page:
    // sqdsp_live.js graphToTop)
    (window.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(function () {
        const g = document.getElementById('peqGraphContainer');
        if (!g || !g.offsetHeight) return;
        window.scrollTo({ top: Math.max(0, window.pageYOffset + g.getBoundingClientRect().top - 8), behavior: 'smooth' });
    });
}

function deleteFilterByIndex(index) {
    if (!SqueezeDSPData.Client.Filters) return;
    
    if (index >= 0 && index < SqueezeDSPData.Client.Filters.length) {
        SqueezeDSPData.Client.Filters.splice(index, 1);
        rebuildPEQUI();
    }
    LocalChanged('Filters');
}

function rebuildPEQUI(containerId = 'peqContainer') {
    const container = document.getElementById(containerId);
    if (!container) return;
    
    const hasFilters = SqueezeDSPData.Client.Filters && SqueezeDSPData.Client.Filters.length > 0;
    
    // Update container visibility based on filter count
    if (container) {
        container.style.display = hasFilters ? 'block' : 'none';
    }
    
    // Update graph visibility based on both loudness AND filters
    updateGraphVisibility();
    
    // Only build UI and update graph if we have filters
    if (hasFilters) {
        container.innerHTML = LocalbuildPEQ(
            SqueezeDSPData.Client.Filters, 
            "Filters"
        );
        ListenForSlide();
        updatePEQGraph();
        sqdspDressSelects();
    } else {
        container.innerHTML = ''; // Clear any existing content
        // Still update graph in case loudness is enabled
        updatePEQGraph();
    }
}

function handleFilterTypeChange(radio, bandIndex) {
    const filter = SqueezeDSPData.Client.Filters[bandIndex];
    const previousFilterType = filter.FilterType;
    const newFilterType = radio.value;
    // SqueezeDSP fork (0.1.72.77): a band still at its type's Add values takes the new type's (sqdsp_peq_lib.js)
    const tookDefaults = peqTakeDefaults(filter, newFilterType);
    filter.FilterType = newFilterType;
    
    const wasShelf = previousFilterType.includes('shelf');
    const isShelf = newFilterType.includes('shelf');
    
    // SqueezeDSP fork (0.1.72.57): a band moved between peak and shelf converts its Q and its Slope exactly, at its gain
    // (peqShelfQToSlope / peqShelfSlopeToQ, sqdsp_peq_lib.js); Fox's own conversion was a straight line between
    // the two sliders' ranges, which changed the band's shape. A shelf holding a Q (a file's) keeps it.
    if (!tookDefaults && wasShelf != isShelf) {
        if (isShelf) {
            if (filter.SlopeType === 'Q') {
                filter.SlopeType = 'slope';
                filter.Slope = peqShelfQToSlope(filter.Slope, filter.Gain);
            }
        } else {
            if (filter.SlopeType === 'slope') {
                filter.SlopeType = 'Q';
                filter.Slope = peqShelfSlopeToQ(filter.Slope, filter.Gain);
            } else {
                filter.Slope = filter.Slope || 1.41;
            }
        }
    }
    SqueezeDSPData.Client.Filters[bandIndex] = filter;
    rebuildPEQUI();
    LocalChanged('Filters');
}

// SqueezeDSP fork (0.1.72.74, Simon 2026-12-05: "no box should allow an illeagal entry"; "They need valdating
// properly"): every number box on this page holds a number inside its range, on its step, as the new page's boxes do
// (live/sqdsp_live.js clampStep). Anything else (empty, '-', letters, a number too big to read) puts back the value
// kept for it and changes nothing: no slider move, nothing waiting to save. Returns whether the box holds a new value.
function holdNumberBox(el) {
    const raw = el.value;
    const n = (raw === '' || (el.validity && el.validity.badInput)) ? NaN : Number(raw);
    if (!isFinite(n)) {
        el.value = keptNumber(el);
        return false;
    }
    const min = parseFloat(el.min), max = parseFloat(el.max);
    let v = n;
    if (isFinite(max) && v > max) v = max;
    if (isFinite(min) && v < min) v = min;
    const t = String(el.step || '');
    const d = t.indexOf('.') < 0 ? 0 : t.length - t.indexOf('.') - 1;
    const f = Math.pow(10, d);
    v = Math.round(v * f) / f;
    el.value = String(v);
    return true;
}

// the value a number box last held: the setting it shows (val_<path>), else the value it was built with, held to its range
function keptNumber(el) {
    let cur = SqueezeDSPData.Client;
    const path = el.id.replace(/^val_/, '').split('.');
    for (let i = 0; i < path.length && cur != null; i++) cur = cur[path[i]];
    let v = (cur === '' || cur == null) ? NaN : Number(cur);
    if (!isFinite(v)) v = Number(el.defaultValue === '' ? NaN : el.defaultValue);
    if (!isFinite(v)) v = 0;
    const min = parseFloat(el.min), max = parseFloat(el.max);
    if (isFinite(max) && v > max) v = max;
    if (isFinite(min) && v < min) v = min;
    return String(v);
}

function valInputDecimal(myElement) {    
    if (!holdNumberBox(myElement)) return;
    var myElementId = myElement.id;
    var mySliderId = myElementId.replace('val_', '');
    document.getElementById(mySliderId).value = myElement.value;
    NewFieldValue(mySliderId, myElement, false);    
}

function valInputLog(myElement) {
    if (!holdNumberBox(myElement)) return;
    var myElementId = myElement.id;
    var mySliderId = myElementId.replace('val_', '');
    document.getElementById(mySliderId).value = log2LinearMapper(myElement.value);
    NewFieldValue(mySliderId, myElement, false);    
}

function NewFieldValue(FieldName, myEl) {
    const val = myEl.value;
     // Split the field name by dots to get the nested property path
    const path = FieldName.split('.');
    let current = SqueezeDSPData.Client;
    const lastIndex = path.length - 1;
    // Special handling for Filters array - they have numeric indices
    if (path[0] === 'Filters' && path.length >= 2) {
        const filterIndex = parseInt(path[1]);
        const property = path[2];
        
        if (!current.Filters) current.Filters = [];
        if (!current.Filters[filterIndex]) {
            current.Filters[filterIndex] = createDefaultFilter();
        }
        
        if (property) {
            current.Filters[filterIndex][property] = convertValue(property, val);
        }
        LocalChanged(FieldName);   // a band's value: waits for PEQ's Save
        return; // Exit early since we handled the Filters case
    }
    
    // For other properties, use the standard nested property assignment
    for (let i = 0; i < lastIndex; i++) {
        const key = path[i];
        if (!current[key]) current[key] = {};
        current = current[key];
    }
    // Set the final property value with type conversion
    current[path[lastIndex]] = convertValue(path[lastIndex], val);
    // SqueezeDSP fork (2026-11-25): a slider's or a number box's value waits for its tab's Save; any other change is
    // saved at once (sqdsp_data.js LocalChanged), as on the SqueezeDSP page
    LocalChanged(FieldName);
}

function convertValue(key, value) {
    const numericKeys = [
        'Frequency', 'Gain', 'Slope', 
        'delay', 'listening_level', 
        'Preamp', 'Balance', 'Width',
        // SqueezeDSP fork (0.1.72.74): the ReplayGain boxes and FIR Strength are saved as numbers too (as text, an empty
        // fixed_gain made the engine drop the whole ReplayGain block)
        'fixed_gain', 'spotify_gain', 'FIRStrength'
    ];
    
    if (numericKeys.includes(key)) {
        const num = parseFloat(value);
        return isNaN(num) ? 0 : num;
    }
    return value;
}

function logScaleMapper(value) {
    const minLinear = 0;
    const maxLinear = 100;
    const minLog = Math.log10(20);
    const maxLog = Math.log10(20000);
    var retval;

    const logValue = (maxLog - minLog) / (maxLinear - minLinear) * (value - minLinear) + minLog;
    retval = Math.round(Math.pow(10, logValue));
    
    if (retval > 12000) retval = roundToNearest(retval, 1000);
    else if (retval >= 5000 && retval < 12000) retval = roundToNearest(retval, 100);
    else if (retval >= 1000 && retval < 5000) retval = roundToNearest(retval, 10);
    else if (retval > 30 && retval < 1000) retval = roundToNearest(retval, 5);
    
    return retval;
}

function log2LinearMapper(value) {
    const minLog = Math.log10(20);
    const maxLog = Math.log10(20000);
    const minLinear = 0;
    const maxLinear = 100;
    
    const logValue = (Math.log10(value) - minLog) / (maxLog - minLog);
    const sliderPosition = minLinear + (logValue * (maxLinear - minLinear));
    
    return sliderPosition;
}
