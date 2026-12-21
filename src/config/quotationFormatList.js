// The ready-made quotation formats, taken from the Word files in the "quot pad" folder.
// Customer names and prices are left out on purpose; obvious typing mistakes are corrected.
// How a format is built: see `format()` at the end of the shared texts.

/* ---------- Shared texts ---------- */
const FRAME = 'Entire machine built in very heavy cast iron frame with vibration free performance and beautiful look.';
const STATIONS = 'The machine consists of unwinding and rewinding station for separate printing station with reverse printing, heaters and blowers system with AC electric motor and speed control panel consisting of necessary items like rectifier, diodes, connectors, overload relay etc. It is housed in self supporting steel with all switches, indicators and fuses etc. Mounted on sloping, consisting of anilox and synthetic rollers, covers, ink foundation.';
const anilox = (reverse) => [
    '1. Engraved and hard chrome plated ink rollers (Anilox) provided for each station.',
    '2. Longitudinal and transverse colour registration, manual operation by means of helical gears.',
    `3. Reverse drive for printing ${reverse}, etc.`,
    `4. ${FRAME}`
];
const PANEL_ITEMS = 'speed control panel consisting of necessary items like rectifier, diodes, contactor, overload relay etc. and is housed in self supporting steel cabinet with all switches, fuses, indicators etc.';
const TROUGH = 'Devices for oscillation are fitted with both the blades. Devices for changing the angle of doctor blades as desired; cylinder impression ground to give perfect impression. After presenting the impression from both the sides it can be engaged and disengaged simply by movement of a handle from one side.';
const ENGRAVED = `Engraved cylinder, ink trays and doctor blades are fitted in such a way that they can be very easily removable for shaft and replacing of doctor blades. ${TROUGH}`;

const section = (title, text) => ({ title, text });
const lines = (...list) => section('', list.join('\n'));
const size = (working, roller, ...more) => lines(`WORKING WIDTH : ${working}`, `ROLLER WIDTH : ${roller}`, ...more);
const FEATURES = section('SPECIAL FEATURES', FRAME);
const UNWINDING = section('UNWINDING UNIT', 'Consists of a shaft made of alloy steel fitted with tapered C.I. cones for assembly, specially designed; the tension of the web is controlled by clutch brake. An arrangement for lateral displacement of the parent roll is also provided.');
const REWINDING = section('REWINDING UNIT', 'Consists of a shaft made of alloy steel fitted with tapered C.I. cones for mounting bearing assembly, specially designed for smooth rotation and easy handling. Friction type clutch system is provided to control the tension and tight rewinding.');
const PRINTING = section('PRINTING UNIT', ENGRAVED);
const LAMINATION = section('LAMINATION', ENGRAVED);
const ADHESIVE_LAMINATION = section('LAMINATION', `Adhesive trays and doctor blades are fitted in such a way that they can be very easily removable for shaft and replacing of doctor blades. ${TROUGH}`);
const DRYING = section('DRYING UNIT', 'Drying glass wool heating chamber.');
const HEATED_DRYING = section('DRYING UNIT', 'Drying glass wool heating chamber with heating system.');
const drive = (hp) => section('DRIVE', `The machine will be supplied with ${hp} HP AC electric motor with ${PANEL_ITEMS}`);
const power = (hp, current = 'AC') => section('POWER CONSUMPTION', `MAIN DRIVE : ${hp} HP ${current} electric motor with speed control panel.`);

const REELS = 'WITH UNWINDING UNIT AND REWINDING UNIT, MAIN AC ELECTRIC MOTOR WITH SPEED CONTROL PANEL';
const HEATED = `${REELS} WITH HEATING CHAMBER`;
const SLITTER = 'ROLL TO ROLL SLITTING AND REWINDING MACHINE';

const pay = (percent) => `${percent}% advance along with the order, balance against delivery.`;
const within = (time) => `Within ${time} from the date of confirmation of order with advance.`;
const INSTALL = 'Customer has to pay accommodation and meals during the period of installation of the machine.';
const INSTALL_ABROAD = 'Our technician will install the machine but you have to pay accommodation, meals, up & down ticket and USD 100 per day.';
const EXTRA = 'GST @ 18%, unloading and transportation charges will be extra.';
const WIRING = 'Complete machine electrical wiring to be installed by client.';
const EXTRA_WIRING = `${EXTRA}\n${WIRING}`;

const item = (machineName, specifications = '', quantity = 1) => ({ machineName, machineModel: '', specifications, quantity, unitPrice: 0, amount: 0 });
const nameOf = (label) => label.replace(/ - .*$/, '').toUpperCase();

// label    - shown in the list; also the item name when `items` is not given
// heading  - text after "QUOTATION FOR"
// sections - blocks between the heading and the prices
// items    - names of the price lines, or item(...) for a line with details
// terms    - { pay: percent or text, time or ready, install, notes, gst, optional, warranty };
//            what the Word file does not say is left empty
const format = (id, label, heading, sections, terms, items = [nameOf(label)]) => ({
    id,
    label,
    details: {
        heading: `QUOTATION FOR ${heading}.`,
        sections,
        optional: (terms.optional || []).map((name) => ({ name, amount: 0 }))
    },
    items: items.map((entry) => (typeof entry === 'string' ? item(entry) : entry)),
    gstTax: terms.gst || 0,
    paymentTerms: typeof terms.pay === 'number' ? pay(terms.pay) : terms.pay || '',
    deliveryTerms: terms.ready || (terms.time ? within(terms.time) : ''),
    installationTerms: terms.install ?? INSTALL,
    warranty: terms.warranty || '',
    notes: terms.notes || ''
});

const PROFORMA = { pay: 35, time: '30-45 days', gst: 18, install: '' };

/* ---------- Rotogravure and foil printing ---------- */
const roto = (id, label, width, hp, terms, items, extra = '') => format(id, label, `${nameOf(label)} ${HEATED}${extra}`,
    [size(...width), FEATURES, UNWINDING, PRINTING, REWINDING, HEATED_DRYING, drive(hp)], terms, items);
// The short text used in the proformas: machine and size only.
const shortRoto = (id, label, width) => format(id, label, `${nameOf(label)} ${HEATED}`, [lines(`SIZE : ${width}`)], PROFORMA);

const ROTOGRAVURE = [
    shortRoto('roto-1', 'Single colour rotogravure printing machine - 30”', '30”'),
    shortRoto('roto-2', 'Two colour rotogravure printing machine - 20”', '20”'),
    shortRoto('roto-3-short', 'Three colour rotogravure printing machine - 20” (short)', '20”'),
    roto('roto-3-20', 'Three colour rotogravure printing machine - 20”, 3 HP', ['20”', '22”'], 3, { pay: 35, time: '30 days', install: '', optional: ['WEB GUIDE SYSTEM', 'HOT AIR', 'TENSION CONTROL'] }, undefined, ' WITH HEATING SYSTEM'),
    roto('roto-3-40', 'Three colour rotogravure printing machine - 40”, 5 HP', ['40”', '42”'], 5, { pay: 50, time: '45-60 days', notes: EXTRA_WIRING }, ['THREE COLOUR ROTOGRAVURE PRINTING MACHINE', 'HYDRAULIC WEB GUIDE SYSTEM 1 NO.', 'HEATING SYSTEM 3 PCS']),
    roto('roto-4', 'Four colour rotogravure printing machine - 20”, 5 HP', ['20”', '22”'], 5, { pay: 50, time: '45-60 days', notes: EXTRA }, ['FOUR COLOUR ROTOGRAVURE PRINTING MACHINE', 'WEB GUIDE SYSTEM 1 PC', 'AUTO TENSION BOTH SIDE', 'SLITTING MACHINE 40”', 'WEB GUIDE SYSTEM 1 PC', 'LIGHT', 'CORE CUTTING MACHINE']),
    format('roto-5', 'Five colour (3+2) rotogravure printing machine - 20”', `FIVE COLOUR (3+2) ROTOGRAVURE PRINTING MACHINE ${REELS} WITH HEATING SYSTEM WITH 2 NOS. WEB GUIDE SYSTEM`,
        [size('20”', '22”'), FEATURES, UNWINDING, drive(7.5)], PROFORMA),
    format('roto-6', 'Six colour rotogravure printing machine - 30”, 5 HP DC', 'SIX COLOUR ROTOGRAVURE PRINTING MACHINE WITH UNWINDING UNIT AND REWINDING UNIT, MAIN DC ELECTRIC MOTOR WITH SPEED CONTROL PANEL WITH HEATING CHAMBER',
        [lines('WORKING WIDTH : 30”', 'ROLLER : 32”'), section('SPECIAL FEATURES', [...anilox('3+3, 5+1'), STATIONS, `5. MAIN DRIVE: The machine will be supplied with 5 HP DC electric motor with ${PANEL_ITEMS}`].join('\n'))],
        { pay: 35, time: 'sixty days', install: '', optional: ['AUTO TENSION CONTROL', 'WEB GUIDE SYSTEM', 'HOT AIR SYSTEM'] }),
    roto('roto-6-40', 'Six colour rotogravure printing machine - 40”, 7.5 HP', ['40”', '42”'], 7.5, { pay: 35, time: 'thirty days', install: '' }, ['ROTOGRAVURE PRINTING MACHINE', 'HOT AIR SYSTEM', 'WEB GUIDE SYSTEM']),
    format('roto-6-4-2', 'Six colour (4+2) rotogravure printing machine - 20”', `SIX COLOUR (4+2) ROTOGRAVURE PRINTING MACHINE ${HEATED}`,
        [lines('MACHINE SIZE : 20”')], { ...PROFORMA, pay: '50% advance along with the order, balance before delivery.' },
        [item('SIX COLOUR (4+2) ROTOGRAVURE PRINTING MACHINE', 'a) 2 NOS. WEB GUIDE SYSTEM\nb) TENSION CONTROL SYSTEM BOTH SIDE\nc) PNEUMATIC RUBBER ROLLER'), item(SLITTER, 'WITH WEB GUIDE SYSTEM (DRUM TYPE), SIZE 40”'), 'CORE CUTTING MACHINE WITH STARTER']),
    format('roto-6-3-3', 'Six colour (3+3) foil printing machine with lamination - 20”', `3+3 SIX COLOUR ROTOGRAVURE PRINTING MACHINE ${HEATED}`,
        [size('20”', '22”'), FEATURES], { pay: '35% advance along with the order, 55% before delivery, 10% after installation.', time: '60-90 days', gst: 18, notes: `Unloading and transportation charges will be extra.\n${WIRING}` },
        ['SIX COLOUR FOIL PRINTING MACHINE', 'LAMINATION ATTACHMENT', '3+3 PRINTING ATTACHMENT',
            item('5 PCS ELECTRIC WEB GUIDE SYSTEM (BST)', '1st web guide for 1st unwinding station\n2nd web guide for 1st rewinding station\n3rd web guide for 2nd unwinding station\n4th web guide for 2nd rewinding station\n5th web guide for lamination unwinding station'),
            item('3 SET AUTO BRAKING (DYNASPEED BRAKE)', '1. a. 7.5 HP motor for main drive\nb. 20 KGM braking system for 1st unwinding station (Dynaspeed)\nc. 5 HP motor for 1st rewinding station\n2. a. 5 HP motor for 2nd 3 colour machine main drive\nb. 10 KGM braking system for 2nd unwinding station (Dynaspeed)\nc. 7.5 HP motor for 2nd rewinding station\n3. a. 5 HP motor for lamination nipping unit\nb. 10 KGM braking system for lamination unwinding unit (Dynaspeed)'),
            '7 PCS PNEUMATIC RUBBER ROLLER (SMC)', '6 PCS AIR SHAFT', '2 SET REVERSE PRINTING ATTACHMENT', item('HOT AIR GAS', '1 PC CHILLING ROLLER')]),
    format('roto-6-coating', 'Six colour rotogravure with lamination, coating, embossing and sheet cutting - 40”', `SIX COLOUR ROTOGRAVURE PRINTING MACHINE WITH LAMINATION AND COATING ATTACHMENT WITH MAYER BAR SYSTEM ${HEATED}`,
        [lines('SIZE : 40”')], { ...PROFORMA, time: '90 days' },
        [item('SIX COLOUR ROTOGRAVURE PRINTING MACHINE WITH LAMINATION AND COATING ATTACHMENT', 'i) PNEUMATIC RUBBER ROLLER\nii) 2 NOS. WEB GUIDE SYSTEM\niii) 4 DRIVE SYSTEM\niv) HOT AIR SYSTEM'), item('ROLL TO ROLL EMBOSSING MACHINE', 'WITH DESIGN ROLLER AND PAPER ROLLER, SIZE 40”'), item('ROLL TO SHEET CUTTING MACHINE', 'WITH DOUBLE STAND, WITH CONVEYOR WITH TABLE, SIZE 40”')]),
    roto('roto-6-export', 'Six colour rotogravure printing machine - export', ['40”', '42”'], 7.5, { pay: 50, time: '90 days', install: INSTALL_ABROAD },
        ['SIX COLOUR ROTOGRAVURE PRINTING MACHINE', '2 PCS ELECTRONIC WEB GUIDE SYSTEM', '5 DRIVE SYSTEM', 'HOT AIR GAS', '5 PCS MOTORISED REGISTRATION CONTROL SYSTEM', '8 PCS PNEUMATIC ROLLER', '6 PCS DOCTOR BLADE PNEUMATIC', '4 PCS REWINDING/UNWINDING SHAFT', 'AUTO REEL LOADING/UNLOADING ATTACHMENT', 'WEB VIDEO']),
    format('roto-7', 'Seven colour rotogravure printing machine - 22”', `SEVEN COLOUR ROTOGRAVURE PRINTING MACHINE ${HEATED}`,
        [lines('WITH 2 WEB GUIDE SYSTEMS', 'WITH AUTO BRAKING SYSTEM FOR UNWINDING', 'WITH HOT AIR SYSTEM WITH DUCTING', '3 STATIONS REVERSE FOR PRINTING', 'CENTRE AND SURFACE REWINDING'), size('22”', '24”', 'COLOUR : BLUE AND WHITE'), FEATURES, section('DRIVE', `7.5 HP Siemens AC electric motor with ${PANEL_ITEMS}`)],
        { ...PROFORMA, pay: '50% advance along with the order, balance before delivery.' }),
    roto('roto-7-4-3', 'Seven colour (4+3) rotogravure printing machine - 20”, 7.5 HP', ['20”', '22”'], 7.5, { pay: 50, time: '45-60 days', notes: EXTRA },
        ['SEVEN COLOUR FOIL PRINTING MACHINE', '4+3 ATTACHMENT', '2 PCS WEB GUIDE SYSTEM UNWINDER SIDE', '2 SET 3 DRIVE SYSTEM', 'PNEUMATIC ROLLER 7 PCS', '2 SET REVERSE PRINTING ATTACHMENTS']),
    roto('roto-8', 'Eight colour rotogravure printing machine - 40”, 7.5 HP', ['40”', '42”'], 7.5, { pay: 35, time: '30 days', install: '' }),
    roto('roto-8-full', 'Eight colour rotogravure printing machine - 40” with attachments and slitting', ['40”', '42”'], 7.5, { pay: 50, time: '45 days' },
        ['EIGHT COLOUR ROTOGRAVURE PRINTING MACHINE 40”', '3 PCS ELECTRONIC WEB GUIDE (BST)', '5 DRIVE SYSTEM', 'LAMINATION ATTACHMENT', 'HOT AIR', '7 PCS MOTORISED REGISTRATION CONTROLLER', '9 PCS PNEUMATIC ROLLER', '2 PCS AIR SHAFT', 'SLITTING MACHINE 40”', 'PHOTOCELL WEB GUIDE SYSTEM', '4 DRIVE SYSTEM']),
    format('roto-8-shaftless', 'Eight colour shaftless rotogravure, lamination and slitting machines - 50”', `EIGHT COLOUR SHAFTLESS ROTOGRAVURE PRINTING MACHINE ${HEATED}`,
        [size('50”', '52”')], { pay: 50, time: '6 months', notes: `GST @ 18% and unloading extra, transportation included.\n${WIRING}` },
        [item('EIGHT COLOUR SHAFTLESS ROTOGRAVURE PRINTING MACHINE', 'WEB GUIDE SYSTEM 2 PCS\n5 DRIVE SYSTEM\n1 PC HOT AIR 2.5 LAC CALORIE\nMOTORISED REGISTRATION UP & DOWN 8 PCS\nMOTORISED REGISTRATION LEFT & RIGHT 8 PCS\nIMPRESSION ROLLER PNEUMATIC (SMC) 10 PCS\nDOCTOR BLADE PNEUMATIC (SMC) 8 PCS\nWEB VIDEO\nSHAFTLESS REWINDING / UNWINDING\nARC MAKE REGISTER MASTER'),
            item('LAMINATION MACHINE', `${HEATED}\nWORKING WIDTH 50”, ROLLER WIDTH 52”\nHYDRAULIC WEB GUIDE SYSTEM 3 PCS\n1 PC HOT AIR GAS 2 LAC CALORIE\n5 DRIVE SYSTEM\n4 PCS AIR SHAFT`),
            item(`${SLITTER} (DRUM TYPE)`, 'WORKING WIDTH 50”, ROLLER WIDTH 52”\nPHOTOCELL WEB GUIDE SYSTEM 1 PC\n4 DRIVE SYSTEM\n10 PCS BLADE HOLDERS')]),
    format('foil-2', 'Two colour foil printing machine - 20”, 3 HP', `TWO COLOUR FOIL PRINTING MACHINE ${HEATED}, WEB GUIDE SYSTEM AND METERING METER`,
        [size('20”', '22”'), FEATURES, HEATED_DRYING, drive(3)], PROFORMA),
    format('foil-3', 'Three colour foil printing machine - 20”', `THREE COLOUR FOIL PRINTING MACHINE ${HEATED} WITH WEB GUIDE SYSTEM AND AUTO TENSION CONTROL BOTH SIDE`,
        [lines('SIZE : 20”')], PROFORMA),
    format('banana-leaf', 'Banana leaf making machine - two colour with lamination, 40”', `BANANA LEAF MAKING MACHINE, TWO COLOUR PRINTING WITH LAMINATION ATTACHMENT ${HEATED}`,
        [size('40”', '42”'), FEATURES, UNWINDING, LAMINATION, REWINDING, DRYING], { pay: 35, time: '45 days', install: '' }),
    format('lamination-attachment', 'Lamination attachment for rotogravure printing machine - 20”', 'LAMINATION ATTACHMENT FOR ROTOGRAVURE PRINTING MACHINE', [size('20”', '22”')], PROFORMA),
    format('reverse-station', 'Reverse station attachment for existing machine - 30”', 'REVERSE STATION ATTACHMENT FOR EXISTING MACHINE', [size('30”', '32”')], PROFORMA),
    format('tension-web-guide', 'Auto tension control and web guide system', 'AUTO TENSION CONTROL SYSTEM BOTH SIDE AND WEB GUIDE SYSTEM',
        [], { pay: '100% advance.', ready: 'Within 7 days.', gst: 18, install: '' }, ['AUTO TENSION CONTROL SYSTEM BOTH SIDE', 'WEB GUIDE SYSTEM'])
];

/* ---------- Flexographic printing ---------- */
const ONE_SET = 'WITH ONE SET PRINTING CYLINDER';
const ABB_REELS = REELS.replace('MAIN AC', 'MAIN ABB AC');

const FLEXO = [
    format('flexo-2', 'Two colour (1+1) flexographic printing machine - 30”', `TWO COLOUR FLEXOGRAPHIC PRINTING MACHINE (1+1 PRINTING MACHINE) ${ABB_REELS} ${ONE_SET}`,
        [lines('SIZE : 30”')], { ...PROFORMA, time: '90 days' }),
    format('flexo-4', 'Four colour flexographic printing machine - 70” with gusseting', `FOUR COLOUR FLEXOGRAPHIC PRINTING MACHINE ${REELS} ${ONE_SET}`,
        [lines('WORKING WIDTH : 70”', 'ROLLER SIZE : 72”', 'REPEAT : 28” TO 90”'), section('SPECIAL FEATURES', [...anilox('2+2, 3+1'), '', STATIONS].join('\n'))],
        { pay: 50, time: '45-60 days', gst: 18, notes: EXTRA_WIRING },
        [item('FOUR COLOUR FLEXOGRAPHIC PRINTING MACHINE', 'ELECTRONIC WEB GUIDE SYSTEM (BST)\n3 DRIVE SYSTEM WITH TOUCH PANEL SCREEN (ABB)\nELECTRICAL CRANE SYSTEM\nCORONA TREATER BOTH SIDE (NAG CONTROL)\nSLITTING ATTACHMENT WITH EXTRA REWINDER AND MOTOR\nREEL LOADING ATTACHMENT\n4 PCS - DOCTOR ASSEMBLY'), item('GUSSETING MACHINE 70”', 'EXTRA FRAME 19 INCH TO 2.5 INCH')]),
    format('flexo-4-30', 'Four colour flexographic printing machine - 30”, 5 HP DC', 'FOUR COLOUR FLEXOGRAPHIC PRINTING MACHINE WITH UNWINDING UNIT AND REWINDING UNIT, MAIN DC ELECTRIC MOTOR WITH SPEED CONTROL PANEL WITH ONE SET CYLINDER',
        [lines('WORKING WIDTH : 30”', 'ROLLER : 32”'), section('SPECIAL FEATURES', [...anilox('2+2, 3+1'), '', STATIONS.replace('AC electric', 'DC electric')].join('\n')),
            lines('MAIN DRIVE : 5 HP DC electric motor with speed control panel', 'ONE NO. : Air blower, 1/2 HP AC', 'TWO NOS. : Exhaust fan', 'HEATING LOAD : 16 KW')],
        { pay: 35, time: 'sixty days', install: '' }),
    format('flexo-6', 'Six colour flexographic printing machine - 30” with crane system', `SIX COLOUR FLEXOGRAPHIC PRINTING MACHINE ${ABB_REELS} WITH WEB GUIDE SYSTEM AND CRANE SYSTEM AND CYLINDERS`,
        [lines('SIZE : 30”', 'COUNTRY OF ORIGIN : INDIA', 'INCO TERMS : EX-FACTORY, DELHI')], { install: '' },
        ['SIX COLOUR FLEXOGRAPHIC PRINTING MACHINE (HSN CODE 84431600)', 'WEB GUIDE SYSTEM (HSN CODE 84798999)', 'CRANE SYSTEM (HSN CODE 84261100)']),
    format('paper-cup-printing', 'Two colour paper cup printing machine - 30”', `TWO COLOUR PAPER CUP PRINTING MACHINE ${ABB_REELS} ${ONE_SET}`, [size('30”', '32”')], PROFORMA),
    format('paper-printing-set', 'Paper printing, small cutting and parporet machines', 'PAPER PRINTING MACHINE, SMALL CUTTING MACHINE AND PARPORET MACHINE',
        [], { pay: 35, time: '30-45 days', install: '' }, ['PAPER PRINTING MACHINE', 'SMALL CUTTING MACHINE', 'PARPORET MACHINE'])
];

/* ---------- Coating ---------- */
const COATING = [
    format('air-knife', 'Air knife paper coating machine - 40”', `AIR KNIFE PAPER COATING MACHINE ${HEATED} WITH HEATING SYSTEM`,
        [size('40”', '42”', 'CHAMBER LENGTH : 50 FEET'), FEATURES, UNWINDING, REWINDING, section('POWER CONSUMPTION', '5 drive system, electric motor with speed control panel.'), DRYING],
        { pay: 50, time: '60 days', notes: EXTRA_WIRING, optional: ['WEB GUIDE SYSTEM'] },
        ['AIR KNIFE COATING MACHINE', '2 PCS ELECTRONIC WEB GUIDE SYSTEM', '5 DRIVE SYSTEM', 'CHILLING PLANT 5 TR', '2 PCS CHILLING ROLLER', '2 PCS HOT AIR SYSTEM GAS', '2 PCS AIR SHAFT', '2 PCS HYDRAULIC REEL LOADING ATTACHMENT']),
    format('paper-coating', '2 station printing, one station paper coating machine - 50”', `2 STATION PRINTING, ONE STATION PAPER COATING MACHINE ${HEATED}`,
        [size('50”', '52”', 'MACHINE LENGTH : 60 FEET'), FEATURES, UNWINDING, REWINDING, power(7.5), DRYING], { pay: 35, time: '45-60 days', notes: EXTRA },
        ['2 STATION PRINTING ONE STATION PAPER COATING', '2 PCS WEB GUIDE SYSTEM', '5 DRIVE SYSTEM', '2 PCS CHILLING ROLLER & 1 PC HEATING ROLLER', 'CHILLING PLANT', 'HOT AIR']),
    format('paper-coating-1', 'Paper coating machine with single colour - 50”', `PAPER COATING MACHINE WITH SINGLE COLOUR ${HEATED}`,
        [size('50”', '52”', 'CHAMBER LENGTH : 40 FEET')], { pay: '35% advance of the total value of the machine, 45% at the time of delivery, 20% after delivery.', install: '' }),
    format('paper-coating-2-3', 'Double / three colour paper coating machine - 40”', `DOUBLE COLOUR PAPER COATING MACHINE ${HEATED}`,
        [lines('SIZE : 40”')], { pay: 35, time: 'sixty days', install: '', optional: ['THREE COLOUR PAPER COATING MACHINE, SIZE 40”'] }, ['DOUBLE COLOUR PAPER COATING MACHINE']),
    format('printing-coating-3', 'Printing with water proof coating machine, three stations - 30” (with slitting 62”)', `THREE COLOUR STATION MACHINE, TWO STATIONS FOR PRINTING AND ONE STATION FOR WATER PROOF, ${HEATED}`,
        [size('30”', '32”'), FEATURES, UNWINDING, REWINDING], { pay: 50, time: '75-90 days', gst: 18 },
        [item('THREE STATIONS FOR PRINTING AND ONE STATION FOR WATER PROOF COATING', 'WEB GUIDE SYSTEM 2 PCS\nHOT AIR SYSTEM WITH DUCTING\n2 PCS MAYER BAR ATTACHMENT (1ST AND 3RD STATION)\nTOUCH PANEL\nFOR 3 DRIVE SYSTEM:\nA) 20 KGM BRAKING SYSTEM FOR UNWINDING STATION\nB) 10 HP MAIN MOTOR AND DRIVE\nC) 10 HP MOTOR AND DRIVE FOR REWINDING STATION'),
            item(`${SLITTER} 62”`, 'WEB GUIDE SYSTEM\nAUTO BRAKING ONE SIDE WITH POUND CUTTING ATTACHMENT FOR PAPER AND CUTTING ATTACHMENT FOR FILM ALSO')]),
    format('bopp-coating', 'BOPP tape coating plant - 55”', 'FULLY AUTOMATIC ADHESIVE BOPP TAPE PLANT',
        [section('1. PRODUCT APPLICATION', 'a. BOPP self adhesive tape.'),
            section('2. TECHNICAL DATA', 'a. Web width: 55 inches.\nb. Machine speed: 90-100 meters/min.\nc. Coating speed: 90-100 meters/min. approx. for BOPP tapes, depending on coating thickness.\nd. Adhesive: Water base acrylic emulsion.'),
            section('3. COATING SYSTEM', 'Reverse roll with Mayer bar (one Mayer bar and one smooth bar, or Mayer bar as per your requirement).\nImpression roller pneumatic.'),
            section('4. UNWIND STATION', 'a. Max. parent roll dia: 750 mm.\nb. Core ID: 76 mm.'),
            section('5. DRYING STATION', 'a. To extend chamber length, every 10 feet Rs. 1,50,000.00.\nb. Oven length: 75 feet.\nc. Drying system: Hot air.\nd. Heat source: Hot air generator, LPG fired.\ne. Web support: Idler rolls fitted at regular intervals.\nf. Temperature indicators: In remote control pendant.'),
            section('6. REWIND STATION', 'a. Single station centre rewind.\nb. Core ID: 76 mm.\nc. Automatic web guide system 1 pc.\nd. Length counter.\ne. Rewind shafts.'),
            section('7. DRIVE SYSTEM', 'a. 5 HP AC variable frequency main drive at rewind.\nb. 3 HP AC variable frequency main drive at knurling roll (outfeed).\nc. Blowers: Drying zones.'),
            section('8. INCLUSIONS', 'a. Hot air generator.\nb. Main air duct and insulation.\nc. Internal air distribution and exhaust ducts, dampers and insulation.\nd. Overhead fuel tank and piping.\ne. Electrical control panel for the complete plant.'),
            lines('CHAMBER LENGTH : 95 FEET')],
        { pay: 50, time: '90 days', notes: 'GST @ 18%, transportation charges will be extra.' },
        ['BOPP TAPE COATING MACHINE - 55 INCH', 'WEB GUIDE SYSTEM', 'AUTO TENSION (BOTH SIDE)', 'CHAMBER LENGTH', '3 PCS HOT AIR GAS', 'BOPP TAPE SLITTING MACHINE', 'MULTI BLADE CORE CUTTING MACHINE']),
    format('surface-protection', 'Surface protection film coating machine - 52”', `SURFACE PROTECTION FILM COATING MACHINE WITH ONE COLOUR PRINTING ATTACHMENT ${HEATED}`,
        [size('52”', '55”', 'CHAMBER LENGTH : 60 FEET'), FEATURES, UNWINDING, REWINDING, power(7.5), DRYING], { pay: 50, time: '90 days', notes: EXTRA },
        ['SURFACE PROTECTION FILM COATING MACHINE', '2 PCS WEB GUIDE SYSTEM', 'SINGLE COLOUR PRINTING ATTACHMENT', 'TIMING BELT FOR CHAMBER ROLLER', '1 PC HOT AIR GAS', '3 DRIVE SYSTEM', 'PNEUMATIC REWINDING SHAFT', 'PNEUMATIC UNWINDING SHAFT']),
    format('wax-coating', 'Wax coating machine - 30”', `WAX COATING MACHINE ${REELS} WITH HEATING TRAY WITH HEAT CONTROL PANEL WITH CHILLING ROLLER`,
        [size('30”', '32”'), FEATURES, power(5), section('MACHINE DETAILS', 'BODY STRUCTURE : CI CASTING\nFREE ROLLER : ALUMINIUM + STEEL\nBEARING : FLT\nMOTOR : HAVELLS\nMACHINE DIMENSION : WIDTH 5 FEET, LENGTH 15 FEET, HEIGHT 8 FEET\nHEATING LOAD : 6 KW, STOF TANK (3 HEATERS)')],
        { pay: 35, time: '45-60 days', gst: 18, notes: `Unloading and transportation charges will be extra.\n${WIRING}` }),
    format('wax-coating-600', 'Paper wax coating machine - 600 mm', `PAPER WAX COATING MACHINE ${REELS} WITH CHILLING ROLLER 2 NOS. WITH DOCTOR BLADE`,
        [lines('WORKING WIDTH : 600 MM')], { pay: 35, time: '30 days', install: '' }),
    format('hot-melt', 'Hot melt coating machine - 13”', `HOT MELT COATING MACHINE ${REELS} WITH EXHAUST FAN AND HEATING TRAY`,
        [size('13”', '15”', 'CHAMBER LENGTH : 15 FEET', 'HEIGHT : 6.5 FEET'), lines('WEB GUIDE SYSTEM (BST) : 1 NO.', 'AIR SHAFT (MONA) : 2 NOS.', 'PNEUMATIC ROLLER PER STATION : 1 NO.', 'UNWINDING STATION : EXTRA')],
        { pay: '30% advance, 60% after inspection, then 10% after installation.', gst: 18, install: '' }),
    format('metalised', 'Metalised film window machine and washing plant - 1300 mm', `METALISED FILM WINDOW MACHINE AND WASHING PLANT ${REELS}`,
        [lines('WORKING WIDTH : 1300 MM', 'ROLLER : 1350 MM'), FEATURES, section('EXTRA FEATURES (DYNASPEED)', '1. Unwinding station with automatic braking system (20 Kg).\n2. Coating station with drive (3 HP).\n3. Washing station with drive (3 HP).\n4. Nipping station with drive (3 HP).\n5. Rewinding station with drive (7.5 HP).\n6. With touch screen (HMI).')],
        { pay: 50, time: '90 days', gst: 18, notes: `Freight extra at actual.\n${WIRING}` }, ['METALISED FILM WINDOW MACHINE', 'WEB GUIDE SYSTEM', 'GAS HOT AIR SYSTEM WITH DUCTING'])
];

/* ---------- Lamination ---------- */
const unwinder = (title) => section(title, 'BRAKING SYSTEM : Pneumatic brake\nMAX. ROLL DIAMETER / WEIGHT : 1000 mm / 350 kgs\nINSIDE CORE DIAMETER : 76 mm / 152 mm\nCORE OD : 100 mm\nDIRECTION UNWINDING : Both direction unwinding');
const SOLVENTLESS = [
    lines('WORKING WIDTH : 50 inches', 'MACHINE SPEED : 400 mpm'),
    section('SPECIFICATION DETAILS', 'MACHINE SPEED : 400 MPM\nMAX. WORKING WIDTH : 1300 MM\nROLLER FACE WIDTH : 1350 MM\nMIN. WORKING WIDTH : 200 MM\nMAX. ROLL WEIGHT : 700 KGS\nUNWIND CORE DIA : 3” & 6”\nMAX. REWIND ROLL DIA : 1000 MM\nMAX. REWIND ROLL WEIGHT : 700 KGS\nREWIND CORE DIA : 6”\nMIN. SIZE UNWINDER/REWINDER : 200 MM\nINLET COMPRESSED AIR : 7 BAR (CLEAN & DRY), NOT IN OUR SCOPE\nDRIVE & CONTROL PANEL : SIEMENS\nDIMENSION L x W x H : 20 FT x 10 FT x 9.5 FT\nWEIGHT : APPROX. 7 TO 8 TON'),
    section('SHAFTLESS UNWIND', 'SHAFTLESS UNWIND : 02 SET (1200 MM WIDTH, 1000 MM REEL DIAMETER)\nMAIN MOTOR : 01 NO. 15 HP (AC SERVO MOTOR)\nU1 OR U2 : 02 NOS. EACH 7.5 HP (AC SERVO MOTOR)\nMETERING : 01 NO. 3 HP (AC MOTOR)\nREWINDER : 01 NO. 10 HP (AC MOTOR)\nLAMINATOR : 01 NO. 5 HP (AC SERVO MOTOR)\nWEB GUIDE AUTO MOVEMENT : 02 SET\nLINE/EDGE GUIDER : 02 SET (+ 50 MM, MAKE BST / E+L)\nROLLER 1200 MM (ADJUSTING) : AS PER REQD.'),
    section('ANNEXURE - SOLVENTLESS LAMINATION MACHINE', 'MACHINE TYPE : Solvent less lamination\nMAXIMUM WEB WIDTH : 50 inches\nMECHANICAL SPEED : 400 mpm/max.\nWORKING SPEED : 300 mpm/max.\nUNWIND / REWIND DIAMETER : 1350 mm / 350 kgs'),
    lines('(Maximum working speed depends upon type and thickness of material, adhesive, operator skill, coating thickness, temperature etc.)'),
    section('APPLICATION, PRIMARY UNWINDER', 'POLYESTER : 10-18 micron\nMETALIZED POLYESTER : 12-25 micron\nLDPE, HDPE, LLDPE : 40-80 micron\nALU-FOIL : 06-40 micron'),
    section('APPLICATION, SECONDARY UNWINDER', 'POLYESTER : 10-18 micron\nBOPP : 12-80 micron\nLDPE, LLDPE : 20-200 micron'),
    unwinder('PRIMARY UNWINDER'),
    unwinder('SECONDARY UNWINDER'),
    section('REWINDER', 'TENSION SYSTEM : Motorized\nMAX. ROLL DIAMETER / WEIGHT : 800 mm / 450 kgs\nINSIDE CORE DIAMETER : 76 mm / 152 mm\nCORE OD : 100 mm\nDIRECTION REWINDING : Both direction rewinding'),
    section('TENSION RANGE', 'PRIMARY UNWINDER UNIT : 3 - 40 kg (30N - 400N)\nSECONDARY UNWINDER UNIT : 3 - 40 kg (30N - 400N)\nREWINDER UNIT : 5 - 40 kg (50N - 400N)\nCOATER UNIT : 3 - 40 kg (30N - 400N)\nLAMINATOR UNIT : Adjustable taper tension 0% to 40% of set value of rewinding'),
    section('TECHNICAL SPECIFICATIONS', 'COATING UNIT : 1 No.\nLAMINATOR : 1 No.\nREWINDER : 1 No.\nPRIMARY UNWINDER : Pneumatic brake\nSECONDARY UNWINDER : Pneumatic brake\nMETERING DRIVE : 1 No.\nROLLER HEATING : 1 No., through water heating (two separate units)\nMIXER & DISPENSING UNIT : For two components adhesive (solvent less)\nVAPOR EXHAUSTING : Yes\nDIRECTION OF THE MACHINE : LH (LEFT) TO RH (RIGHT)\nELECTRIC SUPPLY VOLTAGE : 415 ± 5%, 50 Hz ± 2%, 3 ph\nCONTROL VOLTAGE : 24 VDC / 230 VAC'),
    section('AIR', 'AIR PRESSURE AT MACHINE : Minimum 6 kg/cm2\nWATER CONTENT : 0.01% (dry air)'),
    section('WATER', 'WATER PRESSURE AT MACHINE : Minimum 2 - 3 kg/cm2\nWATER TEMPERATURE : 15 - 30 °C'),
    section('GENERAL', '1. The minimum and maximum thicknesses that can be processed refer to materials having standard characteristics that can be found in the market. However, it is very important to note that every material listed above can be processed in the tension range mentioned above and the speed of the machine will depend on it.\n2. The lamination machine is made to handle a high number of webs of different mechanical and chemical characteristics and with even opposing sensibility to heat or solvents. It has to accept reels already finished by other machines with disbanding, printing overfill or incorrect tensions in rewinding.\n3. Each machine function - speed, tension, adhesive, material temperatures, pneumatic pressure, mechanical sensibility - is finely adjustable in the available range. As a consequence the operator’s experience and ability will be needed to choose, among the different possible combinations (the adjustment of parameters), which will achieve the optimum lamination results.'),
    section('COMPOSITION OF THE MACHINE, FOUNDATION', '1. The machine does need particular foundation and can be fixed to the floor, reasonably leveled condition and in line with the lamination and coating columns.\n2. Steel plates, fixed on each side of the two columns, can be perfectly leveled by fitting bolts.'),
    section('UNWINDERS & REWINDER', '1. Machine is equipped with two unwinders and rewinder for reels having diameter up to 1000 mm, very similar in construction.\n2. Primary unwinder is mounted behind the coating unit on the coating column whereas the secondary unwinder and the rewinder are mounted on opposite sides of the lamination column. Unwinding tension is controlled by load cell roller with pneumatic brake and that of rewinder by means of load cell which operates the motor keeping the preset tension constant.\n3. The lay-on roller provided on rewinder is kept in contact with winding substrate (reel) with two pneumatic cylinders. In addition to compacting the web, it also performs other functions like prevention of air accumulation between layers of substrate & discharge of static electricity of winding material.\n4. The coating station is composed of the coating unit, the suction hood and the primary material unwinders.')
];

const LAMINATING = [
    format('lamination-100', 'Lamination machine - 100”', `LAMINATION MACHINE ${HEATED}`,
        [size('100”', '102”'), FEATURES, UNWINDING, ADHESIVE_LAMINATION, REWINDING, DRYING], { pay: 35, time: '90 days', notes: EXTRA_WIRING },
        ['LAMINATION MACHINE', '2 PCS HYDRAULIC WEB GUIDE SYSTEM (DELUXE)', '1 PC HOT AIR', item('3 DRIVE SYSTEM', 'a) 6 CALIBER AIR BRAKING SYSTEM\nb) 5 HP MOTOR FOR COATING STATION\nc) 5 HP MOTOR FOR NIPPING STATION'), 'SLITTING ATTACHMENT']),
    format('lamination-roto-set', 'Lamination machine 102” and roto printing machine 52” with rubber rollers', 'LAMINATION MACHINE AND ROTO PRINTING MACHINE',
        [], { pay: 35, time: '90 days', notes: EXTRA_WIRING },
        ['LAMINATION MACHINE 102”', 'ROTO PRINTING MACHINE 52”', item('RUBBER ROLLER', 'IN PRINTING MACHINE: 21 INCHES, 28 INCHES, 36 INCHES\nIN LAMINATION MACHINE: 1300 MM, 1600 MM, 2000 MM, 2250 MM, 2500 MM'), 'LAMINATION 102” ADHESIVE CYLINDER']),
    format('lamination-mayer', 'Lamination machine with 5 zone heating box and Mayer bar - 30”', `LAMINATION MACHINE ${REELS} WITH ELECTRIC HEATING SYSTEM WITH 5 ZONE HEATING BOX AND MAYER BAR SYSTEM ATTACHMENT`,
        [size('30”', '32”', 'CHAMBER LENGTH : 30 FEET', 'HEIGHT : 8.5 FEET'), lines('WEB GUIDE SYSTEM (BST) : 2 NOS.', 'AIR SHAFT (MONA) : 3 NOS.', 'PNEUMATIC ROLLER PER STATION : 2 NOS.', 'AUTO TENSION CONTROL : BOTH SIDE', 'CHAMBER : ALL ROLLERS DRIVEN')],
        { pay: '30% advance, 60% after inspection, then 10% after installation.', gst: 18, install: '' }),
    format('lamination-dc', 'Lamination printing machine - 30”, DC motor', `LAMINATION PRINTING MACHINE ${HEATED.replace('MAIN AC', 'MAIN DC')}`,
        [lines('WORKING WIDTH : 30”', 'ROLLER : 32”'), FEATURES, UNWINDING, section('LAMINATION UNIT', 'Adhesive trays and blades are fitted in such a way that they can be easily removed from the machine for the make ready and wash up. Doctor blade holders are easily removable for sharpening and replacing doctor blades as desired. According to the dia of coating cylinder the rubberized impression cylinder is precision ground to give perfect impression. After presenting the impression from both the sides it can be engaged and disengaged simply by movement of a handle from one side.')],
        { install: '' }),
    format('lamination-1-colour', 'Lamination machine with single colour printing - 32”', `LAMINATION MACHINE WITH SINGLE COLOUR PRINTING ${HEATED}`,
        [size('32”', '34”'), FEATURES, power(5)], { pay: 35, time: 'forty five days', install: '', optional: ['HOT AIR (WITH DUCTING)', 'WEB GUIDE SYSTEM'] }),
    format('lamination-2-colour', 'Two colour rotogravure printing with lamination machine - 40”', `TWO COLOUR ROTOGRAVURE PRINTING WITH LAMINATION MACHINE ${HEATED} (5 HP / 2 NOS. AC MOTOR WITH LOAD CELL)`,
        [size('40”', '42”'), FEATURES, UNWINDING, LAMINATION, REWINDING, DRYING], { pay: 35, time: '60 days', install: '', optional: ['WEB GUIDE SYSTEM'] }),
    format('paper-foil-lamination', 'Paper and foil lamination machine with shellac wash coat - 50”', `PAPER AND FOIL LAMINATION MACHINE WITH SHELLAC WASH COAT, ${REELS} WITH HEATING`,
        [size('50”', '52”'), FEATURES, UNWINDING, ADHESIVE_LAMINATION, REWINDING, DRYING], { pay: 50, time: '60-90 days', notes: EXTRA },
        ['PAPER AND FOIL LAMINATION MACHINE', 'SHELLAC WASH ATTACHMENT', '2 PCS ELECTRONIC WEB GUIDE SYSTEM (BST)', '2 PCS HOT AIR GAS', '5 DRIVE SYSTEM', '2 PCS CHILLING ROLLER WITH DRIVE', '3 PCS AIR SHAFT 3 INCHES', '3 PCS AIR SHAFT 6 INCHES', '3 PCS HYDRAULIC SYSTEM FOR 3 STAND', '2 NIPPING EXTRA']),
    format('paper-foil-coating', 'Paper aluminium foil lamination machine with one side coating - 1100 mm', `PAPER ALUMINIUM FOIL LAMINATION MACHINE WITH ONE SIDE COATING ATTACHMENT ${HEATED}`,
        [size('1100 MM', '1150 MM'), FEATURES, UNWINDING, LAMINATION, REWINDING, DRYING,
            section('DRIVE SYSTEM', 'AC motor ABB 5 HP for coating and 10 HP for rewinding.\n1. Speed: 150 m/min.\n2. Braking system: Pneumatic system at both sides.\n3. Unwinding and rewinding reel dia: 1000 mm.\n4. Chamber rollers: All rollers are driven with timing belt.\n5. Chilled roller: Before rewinding.\n6. Pneumatic system: 3 nos. of pressure rollers, 2 nos. of doctor blade.\n7. Rollers: All rollers are dynamically balanced. Rubber roller dia 150 mm with 6210 bearing.')],
        { pay: 35, time: 'sixty days', install: '', optional: ['HOT AIR', 'WEB GUIDE'] }),
    format('paper-plate', 'Paper plate lamination machine - 24”, 5 HP', `PAPER PLATE LAMINATION MACHINE ${HEATED}`,
        [size('24”', '26”'), FEATURES, UNWINDING, ADHESIVE_LAMINATION, REWINDING, DRYING, drive(5)], { pay: 35, time: '45 days', gst: 18 },
        ['PAPER PLATE LAMINATION MACHINE', '1 PC WEB GUIDE SYSTEM']),
    format('solventless', 'Solventless lamination machine - 50”, 400 mpm (with annexure)', 'SOLVENTLESS LAMINATION MACHINE', SOLVENTLESS,
        {
            pay: 50, time: '90 days', install: '',
            warranty: 'We will provide you the assistance for installation and one year mechanical warranty against manufacturing defect. The electronic and electrical parts are not covered under the warranty.',
            notes: 'GST @ 18% extra.\nPacking charge: Nil (extra if required wooden box packing).\nFreight charge: Extra at actual at the time of delivery.'
        })
];

/* ---------- Slitting, rewinding and cutting ---------- */
const cantilever = (id, label, width, speed, { max, stations, unwind, guiding }) => format(id, label, 'CANTILEVER SLITTING MACHINE',
    [lines(`WORKING WIDTH : ${width} inches`, `MACHINE SPEED : ${speed} mpm`),
        section('TECHNICAL SPECIFICATION', `MACHINE : CANTILEVER SLITTING MACHINE\nTYPE OF SLITTING : RAZOR / ROTARY CUTTER\nMAXIMUM WEB WIDTH : ${max}\nMINIMUM WEB WIDTH : 700 mm\nMINIMUM SLITTING WIDTH : 70 mm\nMACHINE HEIGHT : FOUR FEET\nMACHINE SPEED : ${speed} MPM\nWINDING UNIT : CANTILEVER\nNIP UNIT : A.C. MAIN DRIVE\nWINDING DRIVE (${stations} STATION) : SYNCHRONIZED TO MAIN DRIVE\nUNWIND DRIVE : ${unwind}\nTYPE OF UNWINDER : SHAFTLESS\nTYPE OF WINDER : DUPLEX\nLAY ON ROLLER FUNCTION : PNEUMATIC\nNIP ROLLER LOADING : PNEUMATIC\nWEB GUIDING : ${guiding}`)],
    { pay: 50, time: '90-120 days', notes: EXTRA_WIRING });
const SYNC = 'SYNCHRONIZED TO MAIN DRIVE';
const PANEL_ONLY = 'WITH UNWINDING UNIT AND REWINDING UNIT WITH AC ELECTRIC MOTOR WITH PANEL';
const TABLE = 'WITH UNWINDING UNIT, MAIN AC ELECTRIC MOTOR WITH SPEED CONTROL PANEL WITH CONVEYOR WITH TABLE';

const SLITTING = [
    format('slitting', 'Slitting and rewinding machine (drum type) - 40”, 5 HP', `${SLITTER} ${PANEL_ONLY}, DRUM TYPE`,
        [size('40”', '42”'), FEATURES, power(5)], { pay: 30, time: '45-60 days', notes: EXTRA_WIRING },
        ['SLITTING MACHINE 42”', '1 PC PHOTOCELL WEB GUIDE SYSTEM (BST)', '3 PCS AIR SHAFT', 'AUTO BRAKING ONE SIDE']),
    format('slitting-web-guide', 'Slitting and rewinding machine with web guide - 40”, 7.5 HP', `${SLITTER} ${PANEL_ONLY} WITH WEB GUIDE SYSTEM (DRUM TYPE)`,
        [size('40”', '42”'), FEATURES, power(7.5)], { pay: 35, time: 'sixty days', install: '' }),
    format('slitting-export', 'Slitting and rewinding machine - 60”, export', `${SLITTER} ${REELS} (DRUM TYPE)`,
        [size('60”', '62”'), FEATURES, power(7.5)], { pay: 50, time: '45 days', install: INSTALL_ABROAD },
        ['PAPER CUP BOTTOM SLITTING MACHINE', 'ELECTRONIC WEB GUIDE SYSTEM', '4 DRIVE SYSTEM', 'WOODEN PACKING CHARGES', 'SHIPPING CHARGES']),
    cantilever('cantilever-600', 'Cantilever slitting machine - 52”, 600 mpm', 52, 600, { max: '1300 mm', stations: 1, unwind: SYNC, guiding: 'ELECTRONIC' }),
    cantilever('cantilever-400', 'Cantilever slitting machine - 52”, 400 mpm', 52, 400, { max: '1300 mm', stations: 1, unwind: 'BRAKING SYSTEM', guiding: 'ELECTRONIC' }),
    cantilever('cantilever-50', 'Cantilever slitting machine - 50”, 600 mpm, 2 station', 50, 600, { max: '50 inches', stations: 2, unwind: SYNC, guiding: 'AUTO' }),
    format('bopp-mini-slitting', 'Mini BOPP tape slitting machine - four shaft', `FOUR SHAFT MINI BOPP TAPE SLITTING ${PANEL_ONLY}`,
        [FEATURES, power(1)], { pay: 50, time: '30-45 days', notes: EXTRA_WIRING }, ['MINI TAPE SLITTING MACHINE', 'MULTI CORE CUTTING MACHINE (MANUAL)']),
    format('bopp-slitting', 'BOPP slitting and rewinding machine - 50” with core cutting and slicer', `BOPP SLITTING AND REWINDING MACHINE ${PANEL_ONLY}`,
        [size('50”', '52”'), FEATURES, power(5)], { pay: 30, time: '30-45 days', gst: 18, notes: EXTRA_WIRING },
        ['SLITTING MACHINE 52”', 'CORE LOADER ATTACHMENT', '5 PCS DIA', 'FULLY AUTOMATIC MULTI BLADE CORE CUTTING MACHINE', 'SLICER MACHINE WITH SERVO, SIZE 52”']),
    format('rewinding-surfacer', 'Rewinding surfacer machine - 1300 mm', 'REWINDING SURFACER MACHINE WITH AC ELECTRIC MOTOR WITH PANEL',
        [size('1300 MM', '1400 MM', 'SPEED : 400 MTR PER MIN', 'UNWINDING UNIT : 5 HP MOTOR WITH TENSION LOAD CELL', 'REWINDING UNIT 1ST : 5 HP MOTOR WITH ENCODER', 'REWINDING UNIT 2ND : 3 HP MOTOR', 'DRIVE : ABB', 'WEB GUIDE SYSTEM : MAKE BST', 'AIR SHAFT : 3 PCS, MAKE MONA')], { pay: 50, time: '45 days' }),
    format('doctoring', 'Doctoring machine - 2 HP', 'DOCTORING MACHINE WITH AC ELECTRIC MOTOR WITH SPEED CONTROL PANEL', [FEATURES, power(2)], { pay: 35, time: 'sixty days', install: '' }),
    format('doctoring-cantilever', 'Cantilever doctoring machine - 20”, 3 HP', 'CANTILEVER DOCTORING MACHINE WITH AC ELECTRIC MOTOR WITH SPEED CONTROL PANEL WITH WEB GUIDE SYSTEM WITH LIGHT WITH TRIMMING AND BLOWER (MACHINE PAINT ORANGE)',
        [size('20”', '22”'), FEATURES, power(3)], { pay: 50, time: '30 days', notes: EXTRA }),
    format('gusseting', 'Gusseting machine - 70”, 2 HP DC', `GUSSETING MACHINE ${REELS.replace('MAIN AC', 'MAIN DC')}`,
        [size('70”', '72”', 'GUSSET : 4 INCHES TO 15 INCHES ONE SIDE'), FEATURES, power(2, 'DC')], { pay: 50, time: '90-120 days', notes: EXTRA_WIRING }, ['GUSSETING MACHINE', 'EXTRA FRAME 19 INCH TO 2.5 INCH']),
    format('unwinding', 'Unwinding machine - 40”', 'UNWINDING MACHINE', [lines('SIZE : 40”')], { ...PROFORMA, time: '15 days' }),
    format('reel-cutting', 'Reel to reel cutting machine - 40”, 5 HP', `REEL TO REEL CUTTING MACHINE ${TABLE}`,
        [size('40”', '42”'), FEATURES, power(5)], { pay: 35, time: '30 days', install: '', optional: ['WEB GUIDE SYSTEM'] }),
    format('sheet-cutting', 'Sheet cutting machine - 20”, 3 HP (with slitting 42”)', `SHEET CUTTING MACHINE ${TABLE}`,
        [size('20”', '22”'), FEATURES, power(3)], { pay: 50, time: '45-60 days', notes: EXTRA_WIRING }, ['SHEET CUTTING MACHINE 20 INCH', 'SLITTING MACHINE 42 INCH']),
    format('reel-to-sheet', 'Reel to sheet cutting machine - 40”', `REEL TO SHEET CUTTING MACHINE ${TABLE}`, [lines('SIZE : 40”')], { ...PROFORMA, time: '60 days' }),
    format('core-cutting', 'Core cutting machine - 1 HP', 'CORE CUTTING MACHINE WITH AC ELECTRIC MOTOR WITH STARTER', [FEATURES, power(1)], PROFORMA),
    format('foil-rewinding', 'Kitchen foil rewinding machine - 20” with counting meter', 'KITCHEN FOIL REWINDING MACHINE WITH AC ELECTRIC MOTOR AND SPEED CONTROL PANEL',
        [lines('WORKING WIDTH : 20”'), FEATURES, section('POWER CONSUMPTION', 'a) Main Drive : 1 HP AC electric motor with speed control panel\nb) Core Rewinding : 1” to 3”\nc) Roll Rewinding : 5 Kg to 10 Kg\nd) Reel Weight : 30 Kg to 35 Kg\ne) Counting Meter : 1 No.\nf) Paper Bag Kanghi : 1 No.')], { pay: 35, time: 'twenty days', install: '' }),
    format('foil-rewinding-12', 'Kitchen foil rewinding machine - 12”', 'KITCHEN FOIL REWINDING MACHINE WITH AC ELECTRIC MOTOR AND SPEED CONTROL PANEL',
        [lines('WORKING WIDTH : 12”'), FEATURES, power(1)], { pay: 50, time: '30 days', install: '', notes: 'GST, loading, unloading and transportation charges will be extra.' }),
    format('foil-paper-rewinding', 'Foil and paper rewinding machine with 2 colour printing', 'FOIL AND PAPER REWINDING MACHINE WITH 2 COLOUR PRINTING WITH AC ELECTRIC MOTOR AND SPEED CONTROL AND CORE SIZE 40 MM', [], PROFORMA),
    format('aluminium-foil', 'Aluminium foil machine - export', 'ALUMINIUM FOIL MACHINE', [], { pay: '100% advance.', ready: 'Ready stock.', install: '' }, [item('ALUMINIUM FOIL MACHINE', '', 2), 'WOODEN PACKING CHARGES'])
];

/* ---------- Paper bag, eyelet and creasing ---------- */
const BAG_MAKE = section('', '“MMW” make brand new automatic paper bag making machine having mouth drum, ball bearing type, high speed heavy duty, automatic roller drive system.');
const BAG_USES = section('', 'Paper bags are used by grocers, textile and cloth merchants, dry cleaners, sweets, etc. due to some distinct advantages, particularly lower price over the other conventional packaging medium. Paper bags are even used by the hawkers and vendors on the footpath for packaging fruits, vegetables etc.\nThe introduction of shopping companies and consumer stores in the semi urban and rural area is creating additional demand for paper bags. Paper bags manufacture therefore may be taken up as a profitable manufacturing activity in selected areas.');
const PLATES = 'a) Five sets of the plates for flat and satchel paper bag\nb) Five nos. gear of required teeth';
const STEREO = `${PLATES}\nc) One set of stereo cylinder`;
const accessories = (text) => section('THE MACHINE WILL BE SUPPLIED WITH THE FOLLOWING STANDARD ACCESSORIES', text);
const range = (title, width, length) => section(title, `WIDTH : ${width}\nLENGTH : ${length}`);
const bagHeading = (tail, printing = ' WITH TWO COLOUR FLEXOGRAPHIC PRINTING MACHINE') => `PAPER BAG MAKING MACHINE${printing} WITH AC ELECTRIC MOTOR WITH SPEED CONTROL PANEL, ${tail}`;
const STANDARD_RANGE = range('STANDARD SIZE 36” RANGE OF BAGS', '10 cm x 42 cm (4” x 18”)', '18 cm x 60 cm (7” x 24”)');
const bagProforma = (id, label, inches, colours, speed, bags) => format(id, label, `${nameOf(label)} DC ELECTRIC CONTROL PANEL SYSTEM WITH MOTOR AND SPEED, ${colours} COLOUR FLEXOGRAPHIC PRINTING MACHINE, STANDARD SIZE ${inches}”`,
    [section(`STANDARD SIZE ${inches}” RANGE OF BAGS`, bags), lines(`Machine speed : ${speed} bags per minute`, 'Required man power : 2 people', 'Power consumption : 3 HP DC electric motor make ABB with panel', 'Required space : 8 x 25 ft (with flexographic printing)'), accessories(STEREO)], PROFORMA);

const PAPER_BAG = [
    format('bag-14', 'Paper bag making machine - baby 14”, two colour', bagHeading('BABY SIZE 14”'),
        [BAG_MAKE, BAG_USES, FEATURES, accessories(STEREO), range('BABY 14” RANGE OF BAGS', '5 cm x 18 cm (2” x 7”)', '10 cm x 30 cm (4” x 12”)')], { pay: 50, time: '30-45 days', gst: 18 }, ['PAPER BAG MAKING MACHINE WITH TWO COLOUR FLEXO PRINTING']),
    format('bag-24', 'Paper bag making machine - medium 24”', bagHeading('MEDIUM SIZE 24”', ''),
        [BAG_MAKE, BAG_USES, FEATURES, accessories(PLATES), range('MEDIUM 24” RANGE OF BAGS', '10 cm x 30 cm (4” x 12”)', '17 cm x 45 cm (7” x 18”)')],
        { pay: 50, time: '30-45 days', optional: ['PAPER BAG MAKING MACHINE WITH FOUR COLOUR FLEXO PRINTING'] }, [item('PAPER BAG MAKING MACHINE', 'WITH TWO COLOUR FLEXO PRINTING')]),
    format('bag-36', 'Paper bag making machine - standard 36”, two colour', bagHeading('STANDARD SIZE 36”'),
        [BAG_USES, FEATURES, accessories(STEREO), STANDARD_RANGE], { pay: 50, time: '45-60 days', notes: EXTRA_WIRING }, ['PAPER BAG MAKING MACHINE WITH TWO COLOUR FLEXO PRINTING MACHINE']),
    format('bag-45', 'Paper bag making machine - standard plus 45”, two colour', bagHeading('STANDARD PLUS 45”'),
        [BAG_MAKE, BAG_USES, FEATURES, accessories(STEREO), section('TWO COLOUR FLEXOGRAPHIC PRINTING ATTACHED', 'The two colour flexographic printing unit works with the paper bag making machine, and bags may be printed and made in one continuous operation. The max. paper width and max. printing width of the above machine is 50”. It has been designed to print on the web of paper in one or two colours and work continuously with the bag machine, the paper being first printed and subsequently made into bags.'),
            range('STANDARD 45” RANGE OF BAGS', '10 cm x 51 cm (4” x 18”)', '18 cm x 61 cm (7” x 24”)')],
        { pay: 35, time: '30-45 days', gst: 18, notes: 'GST, loading, insurance, packing, transportation and installation charges will be extra.' }, ['PAPER BAG MAKING MACHINE WITH TWO COLOUR FLEXO PRINTING', 'TRANSPORTATION CHARGES']),
    format('bag-36-napkin', 'Paper bag making machine 36” and paper napkin machine', bagHeading('STANDARD SIZE 36”'),
        [STANDARD_RANGE, section('AUTOMATIC PAPER NAPKIN MACHINE', 'SIZE : 27 x 27 NAPKIN\nMOTOR : 2 HP DC motor with DC driver (single or 3 phase)\nSPEED : 400 to 600 sheets/min.\nWEIGHT : 1700 Kgs approx.\nMAN POWER : One operator\nRAW MATERIAL : Tissue paper 15 to 17 GSM\nMAXIMUM UNWIND DIA : 44” max.\nDIMENSION : 96” L x 85” W x 45” H\nEMBOSSING UNIT : Single male/female embossing (design as per requirement)\nFOLDING UNIT : Rotary cutting system one drum for 1/4th folding, digital counting with totaliser\nATTACHMENT WITH : Anti static eliminator\nACCESSORY : One extra cutting blade')],
        { pay: 50, time: '90 days', gst: 18 }, ['PAPER BAG MAKING MACHINE WITH TWO COLOUR FLEXO PRINTING', 'AUTOMATIC PAPER NAPKIN MACHINE']),
    bagProforma('bag-proforma', 'Automatic paper bag making machine - 36” (proforma)', 36, 'TWO', '100 to 300', 'FLAT MIN. : 10 x 18 cm (4” x 7”)\nFLAT MAX. : 46 x 60 cm (18” x 24”)'),
    bagProforma('packing', 'Automatic packing machine - 34”, four colour', 34, 'FOUR', '70 to 175', 'FLAT MIN. : 10 x 18 cm (4” x 7”)\nFLAT MAX. : 46 x 65 cm (18” x 26”)'),
    format('bag-colour-attachment', 'Two colour attachment for paper bag making machine - 14”', 'TWO COLOUR ATTACHMENT FOR PAPER BAG MAKING MACHINE WITH DC ELECTRIC MOTOR AND SPEED CONTROL PANEL',
        [lines('SIZE : 14” BABY MACHINE')], { ...PROFORMA, time: '20 days' }, ['TWO COLOUR ATTACHMENT', item('CYLINDER', '14 CM - 2 PCS\n16 CM - 2 PCS\n18 CM - 2 PCS\n20 CM - 2 PCS\n22 CM - 2 PCS')]),
    format('handle-gumming', 'Handle gumming machine - paper bag handles', 'HANDLE GUMMING MACHINE WITH AC ELECTRIC MOTOR WITH SPEED CONTROL PANEL',
        [section('', '“MMW” make brand new handle gumming machine having mouth drum, ball bearing type, high speed heavy duty, automatic roller drive system.\nPaper bag handles are used by grocers, textile and cloth merchants, dry cleaners, sweets, etc. due to some distinct advantages, particularly lower price over the other conventional packaging medium. Paper bags are even used by the hawkers and vendors on the footpath for packaging fruits, vegetables etc.')], { pay: 50, time: '30-45 days', gst: 18 }),
    format('handle-pasting', 'Glueing machine for handle pasting', 'GLUEING MACHINE FOR HANDLE PASTING', [], { pay: 35, time: '30 days', gst: 18, install: 'Training and installation from our side for 5 days.' }, ['GLUEING MACHINE FOR HANDLE PASTING', 'COMPRESSOR AND CABLE']),
    format('eyelet-double', 'Automatic double eyelet machine', 'AUTOMATIC DOUBLE EYELET MACHINE',
        [section('TECHNICAL SPECIFICATION', 'SIZES : 21 INCH x 24 INCH x 65 INCH (L x W x H) APPROX.\nWEIGHT : 100 KG APPROX.\nMOTOR : ½ HP')], { ...PROFORMA, time: 'thirty days' }),
    format('eyelet-single', 'Automatic single eyelet machine', 'AUTOMATIC SINGLE EYELET MACHINE', [], { ...PROFORMA, pay: 50, time: '30 days' }),
    format('creasing', 'Creasing machine - 24”, 1 HP', 'CREASING MACHINE WITH 1 HP AC ELECTRIC MOTOR WITH STARTER', [lines('WORKING WIDTH : 24”'), FEATURES, power(1)], { pay: 50, time: '30-45 days', gst: 18 })
];

/* ---------- Napkin, toilet roll and embossing ---------- */
const TISSUE = [
    format('napkin', 'Automatic paper napkin machine - 30 x 30, two colour', 'AUTOMATIC PAPER NAPKIN MACHINE',
        [lines('SIZE : 30 x 30 NAPKIN', 'PRINTING UNIT : Two colour flexo printing attachment', 'MOTOR : 3 HP DC motor with DC driver (single or 3 phase)', 'SPEED : 400 to 450 sheets/min.', 'WEIGHT : 1700 Kgs approx.', 'MAN POWER : One operator', 'RAW MATERIAL : Tissue paper 15 to 17 GSM', 'MAXIMUM UNWIND DIA : 44” max.', 'DIMENSION : 96” L x 85” W x 45” H', 'EMBOSSING UNIT : Two male/female embossing (design as per requirement)', 'FOLDING UNIT : Rotary cutting system one drum for 1/4th folding, digital counting with totaliser', 'ACCESSORY : One extra cutting blade')], { pay: 50, time: '30 days', gst: 18 }),
    format('napkin-4-line', 'Automatic four line paper napkin machine - export', 'AUTOMATIC FOUR LINE PAPER NAPKIN MACHINE', [], { install: '' }, ['AUTOMATIC FOUR LINE PAPER NAPKIN MACHINE', 'SHIPPING CHARGES AND WOODEN PACKING CHARGES']),
    format('toilet-roll', 'Toilet roll making machine - 30”, two colour with embossing', 'TOILET ROLL MAKING MACHINE WITH TWO COLOUR FLEXOGRAPHIC PRINTING MACHINE WITH EMBOSSING WITH PERFORATION AND SLITTING ARRANGEMENT WITH CUTTING OF THREE BLADES',
        [lines('SIZE : 30”', 'PERFORATION : 10 TO 20 CMS.', 'EMBOSSING : METAL TO METAL TO RUBBER', 'PRINTING FACILITY : ONE TO TWO COLOUR FACILITY', 'REEL WIDTH : 203 MM x 3 REELS = 610 MM', 'CONVERTING WEB : 33 TO 45 GSM, 1-PLY', 'CONVERTED PRODUCT MAX. LENGTH : 400 MTRS.', 'CONVERTING SPEED : 80 TO 90 MTS/MINUTE', 'POWER REQUIRED : VARIABLE SPEED DRIVE, 3 HP', `SPECIAL FEATURES : ${FRAME}`)], { pay: 35, time: '30 days', install: '' }),
    format('toilet-roll-32', 'Toilet roll making and rewinding machine with roll cutting - 30”', 'TOILET ROLL MAKING AND REWINDING MACHINE WITH EMBOSSING ATTACHMENT AND PERFORATION ATTACHMENT',
        [lines('SIZE : 30”', 'ROLLER SIZE : 32”')], { pay: 35, time: '30 days', gst: 18, install: 'Training and installation from our side for 5 days.' }, ['TOILET ROLL MAKING AND REWINDING MACHINE', 'TOILET PAPER ROLL CUTTING MACHINE WITH AC ELECTRIC MOTOR WITH SPEED CONTROL PANEL']),
    format('embossing-sheet', 'Roll to sheet embossing machine - 60”', 'ROLL TO SHEET EMBOSSING MACHINE WITH UNWINDING UNIT AND MAIN AC ELECTRIC MOTOR WITH SPEED CONTROL PANEL (WITHOUT EMBOSSING ROLLERS)',
        [size('60”', '62”'), FEATURES, power(7.5)], { pay: 50, time: '45-60 days', notes: 'GST @ 18%, transportation charges will be extra.' },
        ['ROLL TO SHEET EMBOSSING MACHINE', '5 MTR CHAMBER WITHOUT HEATING', 'COATING SYSTEM', '4 DRIVE AUTOMATIC SYNCHRONISED SYSTEM', 'SHEET CUTTING ATTACHMENT', '3 PCS HEATER WITH BLOWER', 'CONVEYOR BELT', 'HYDRAULIC SYSTEM']),
    format('embossing-reel', 'Reel to reel embossing machine - 30”', `REEL TO REEL EMBOSSING MACHINE ${REELS} (WITH EMBOSSING ROLLERS)`, [size('30”', '32”')], PROFORMA)
];

/* ---------- Spare parts ---------- */
const PARTS = { pay: '100% advance.', gst: 18, install: '' };
const SPARES = [
    format('spares-bag', 'Spare parts - paper bag making machine', 'PAPER BAG MAKING MACHINE STANDARD MODEL SPARE PARTS', [], { ...PARTS, notes: 'Per day fitter charge will be extra.' },
        [item('35 TEETH GEAR 1.5” BORE', '', 3), '35 TEETH GEAR 34 MM BORE', '40 TEETH BEVEL GEAR', item('4” x 21” ROLLER', '', 3), '3” x 21” ROLLER', '1/4” x 27” ROLLER', item('BLACK RUBBER RING', '', 6), '30 TEETH GEAR WITH BEARING 6204', item('BEARING 6202', '', 4), item('BEARING 6204', '', 10), 'BEARING 6205', 'BEARING 6206', 'BEARING 6007']),
    format('spares-bag-plates', 'Paper bag machine extra plates, gears, cylinders and rollers', 'EXTRA PLATES, GEARS, CYLINDERS AND ROLLERS FOR PAPER BAG MAKING MACHINE',
        [section('BAG SIZES', '14 x 25 CM : CYLINDER 28 CM - 2 PCS\n18 x 28 CM : CYLINDER 31 CM - 2 PCS\n22 x 31 CM : CYLINDER 36 CM - 2 PCS\n28 x 33 CM : CYLINDER 41 CM - 2 PCS\n31 x 36 CM : CYLINDER 47 CM - 2 PCS\n36 x 41 CM : CYLINDER 28 CM\n42 x 42 CM : CYLINDER 28 CM\n14 x 47 CM : CYLINDER 28 CM\n14 x 51 CM : CYLINDER 28 CM\n14 x 59 CM : CYLINDER 28 CM'),
            section('SUPPLIED FREE WITH THE MACHINE', 'PLATE WITH GUSSETS : 14, 17, 18, 21 AND 25 CM\nGEAR : 25, 32, 39, 41 AND 50 CM\nCYLINDER : 46 CM WITH GEAR\nROLLER : 54 CM - 4 PCS')],
        { install: '' },
        [item('EXTRA PLATES', '46 CM, 8 INCH, 8¼ INCH'), item('EXTRA GEARS', '46 CM, 40 CM, 36 CM'), item('EXTRA CYLINDERS', '40 CM - 2 PCS, 36 CM - 2 PCS'), item('GEARS FOR CYLINDERS', '40 CM - 2 PCS, 36 CM - 2 PCS'), item('ROLLERS', '64 CM (25 INCH) - 1 PC\n48 CM (19 INCH) - 2 PCS\n40 CM (16 INCH) - 4 PCS\n36 CM (14 INCH) - 2 PCS')]),
    format('spares-flexo', 'Spare parts - flexo printing machine 30”', 'SPARE PARTS FOR FLEXO PRINTING MACHINE 30”', [], PARTS,
        [item('CYLINDERS 15”', '', 4), item('HEATER BOX', '', 4), 'WINDING SHAFT', 'UNWINDING SHAFT', item('GEAR 56 TEETH', '', 4), item('GEAR 64 TEETH', '', 4), item('INK TRAY 32”', '', 2), 'ANILOX ROLLER', 'BLOWER 3 HP', 'WOODEN PACKING']),
    format('spares-flexo-52', 'Spare parts - flexo printing machine 52”, block cylinders', 'FLEXO PRINTING MACHINE 52” ROLLER SPARE PARTS', [], { ...PARTS, ready: 'Within 10 days.', notes: 'Wooden box charges extra.\nTransportation from factory extra.' },
        [item('84 TEETH BLOCK CYLINDER', '', 2), item('75 TEETH BLOCK CYLINDER', '', 2), item('74 TEETH BLOCK CYLINDER', '', 2)]),
    format('spares-cylinders', 'Cylinders for flexo printing machine 65”', 'CYLINDERS FOR FLEXO PRINTING MACHINE 65”', [], { ...PARTS, ready: 'Within 10-15 days.' }, ['CYLINDER 22”', 'CYLINDER 24”', 'CYLINDER 28”', 'WOODEN PACKING']),
    format('spares-slitting', 'Spare parts - slitting machine', 'SPARE PARTS OF SLITTING MACHINE', [], { ...PARTS, ready: 'Ready stock.' }, ['SPARE PARTS OF SLITTING MACHINE'])
];

/** [{ group, formats }] in the order they are listed. */
export const FORMAT_GROUPS = [
    { group: 'Rotogravure and foil printing', formats: ROTOGRAVURE },
    { group: 'Flexographic printing', formats: FLEXO },
    { group: 'Coating', formats: COATING },
    { group: 'Lamination', formats: LAMINATING },
    { group: 'Slitting, rewinding and cutting', formats: SLITTING },
    { group: 'Paper bag, eyelet and creasing', formats: PAPER_BAG },
    { group: 'Napkin, toilet roll and embossing', formats: TISSUE },
    { group: 'Spare parts', formats: SPARES }
];
