// Low engine pulses or a quieter electric whine, routed through the game mix.
export function vehicleMotor(engine) {
    let source,volume;
    return function update(machine,speed) {
        const ctx=engine.ctx;
        if(!ctx) return;
        const now=ctx.currentTime;
        if(!machine) {
            if(source) {
                volume.gain.setTargetAtTime(0,now,.04);
                source.stop(now+.24);
                source=null;
            }
            return;
        }
        if(!source) {
            source=ctx.createOscillator();
            source.type=machine.exos?'sine':'triangle';
            volume=ctx.createGain();
            volume.gain.value=0;
            source.connect(volume).connect(engine.bus('sfx'));
            source.start();
        }
        const rpm=Math.min(1,Math.abs(speed)/(machine.exos?5.5:9));
        source.frequency.setTargetAtTime(machine.exos?124+rpm*107:47+rpm*49+Math.sin(now*12),now,.11);
        volume.gain.setTargetAtTime((machine.exos?.013:.048)*(.45+rpm),now,.15);
    };
}
