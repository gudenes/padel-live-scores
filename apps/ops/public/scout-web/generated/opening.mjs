// Generated from admin scouting. Run node extensions/scouting-video-overlay/sync-scoring.cjs
// One optional observation per rally. Attempts and outcomes stay in the scoring events.
const depth = ['short', 'medium', 'deep'];
const fault = ['net', 'long', 'wide', 'wrong_box', 'fence', 'foot', 'other', 'unclear'];
const yesNo = ['yes', 'no'];
export const openingOptions = {
    servePlacement: ['t', 'middle', 'wide', 'unknown'], serveDepth: depth, bodyServe: yesNo, sideGlass: yesNo,
    firstFaultReason: fault, secondFaultReason: fault,
    returnSide: ['forehand', 'backhand'], returnType: ['low', 'lob'], returnTechnique: ['drive', 'block', 'slice', 'chiquita', 'other'],
    returnDirection: ['cross_court', 'middle', 'parallel'], returnDepth: depth, returnGlass: ['before', 'after'],
};
export const openingLabels = {
    servePlacement: ['Serve direction', 'Dirección del saque'], serveDepth: ['Serve depth', 'Profundidad del saque'],
    bodyServe: ['Body serve', 'Saque al cuerpo'], sideGlass: ['Serve hit side glass', 'Saque al cristal lateral'],
    bounceX: ['Bounce from centre line (m)', 'Bote desde la línea central (m)'], bounceY: ['Bounce from net (m)', 'Bote desde la red (m)'],
    firstFaultReason: ['First fault', 'Primera falta'], secondFaultReason: ['Second fault', 'Segunda falta'],
    returnSide: ['Return side', 'Lado del resto'], returnType: ['Return flight', 'Trayectoria del resto'],
    returnTechnique: ['Return technique', 'Técnica del resto'], returnDirection: ['Return direction', 'Dirección del resto'],
    returnDepth: ['Return depth', 'Profundidad del resto'], returnGlass: ['Return before/after glass', 'Resto antes/después del cristal'],
};
const spanish = { t: 'T', middle: 'Centro', wide: 'Abierto', unknown: 'Desconocido', short: 'Corto', medium: 'Medio', deep: 'Profundo', yes: 'Sí', no: 'No', net: 'Red', long: 'Largo', wrong_box: 'Cuadro equivocado', fence: 'Reja', foot: 'Pie', other: 'Otro', unclear: 'Dudoso', forehand: 'Derecha', backhand: 'Revés', low: 'Bajo', lob: 'Globo', drive: 'Plano', block: 'Bloqueo', slice: 'Cortado', chiquita: 'Chiquita', cross_court: 'Cruzado', parallel: 'Paralelo', before: 'Antes', after: 'Después' };
export function openingName(value, es = false) {
    return es ? spanish[value] ?? value : value.charAt(0).toUpperCase() + value.slice(1).replaceAll('_', ' ');
}
export function validateOpening(value, firstFault, doubleFault, noReturn) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.keys(value).length)
        throw Error('Invalid serve and return details.');
    for (const [key, v] of Object.entries(value)) {
        if (!Object.hasOwn(openingLabels, key))
            throw Error('Unknown opening field.');
        if (key === 'firstFaultReason' && !firstFault || key === 'secondFaultReason' && !doubleFault)
            throw Error('Record the corresponding service fault first.');
        if (doubleFault && !key.endsWith('FaultReason'))
            throw Error('Double faults only accept fault reasons.');
        if (noReturn && key.startsWith('return'))
            throw Error('A serve winner has no return.');
        if (key === 'bounceX' || key === 'bounceY') {
            if (!Number.isFinite(v) || v < 0 || v > (key === 'bounceX' ? 5 : 6.95))
                throw Error('Bounce outside the service box.');
        }
        else if (!openingOptions[key].includes(v))
            throw Error('Invalid ' + openingLabels[key][0].toLowerCase() + '.');
    }
    const o = value;
    if ((o.bounceX === undefined) !== (o.bounceY === undefined))
        throw Error('Enter both bounce distances or leave both blank.');
    if (o.bounceX !== undefined && o.bounceY !== undefined) {
        const third = (n, width) => Math.min(2, Math.floor(3 * n / width));
        if (o.servePlacement && o.servePlacement !== 'unknown' && o.servePlacement !== openingOptions.servePlacement[third(o.bounceX, 5)])
            throw Error('Serve direction disagrees with bounce.');
        if (o.serveDepth && o.serveDepth !== depth[third(o.bounceY, 6.95)])
            throw Error('Serve depth disagrees with bounce.');
    }
    return { ...o };
}
