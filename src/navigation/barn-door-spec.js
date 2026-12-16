export function isBarnDoor(d) {
    return d.barn === 'research' || d.barn === 'voedingstal-sf' || d.barn?.startsWith('Campus_Building_');
}
export function barnDoorSpec(d) {
    if (!isBarnDoor(d)) return d;
    const vehicle = d.doorType ? d.doorType === 'vehicle' : d.motion !== 'hinged';
    return {
        ...d,
        family: vehicle ? 'vehicle' : 'personnel',
        style: vehicle ? 'glazed' : 'barn-personnel',
        ...(vehicle ? {
            sections: d.sections || Math.ceil(d.height / .58),
            solidSections: d.solidPanels ? (d.sections || Math.ceil(d.height / .58)) : 2,
            glassColumns: d.glassColumns || Math.max(2, Math.ceil(d.width / 1.4))
        } : {})
    };
}
