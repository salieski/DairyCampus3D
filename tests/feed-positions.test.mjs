import test from 'node:test';
import assert from 'node:assert/strict';
import {feedPlaces,HERD} from '../src/cows/herd.js';
import {placeCows} from '../src/cows/cow-placement.js';

test('directions and feed strip widths use the fence edge as the datum',()=>{
    for(const direction of [-1,1]) for(const w of [.4,.5,2.1]) {
        const places=feedPlaces([{kind:'feed',x:0,z:0,yaw:direction*Math.PI/2,w,d:12}]);
        assert.ok(places.length>10);
        for(const p of places) assert.ok(Math.abs(w/2-direction*p.x-HERD.neckToBody)<1e-5);
    }
});
test('Praktijkstal side row aligns with the diagonal opening centres',()=>{
    const row=feedPlaces([{kind:'feed',praktijk:true,x:-12.02,z:-5.23,yaw:Math.PI/2,w:.5,d:37.3}]);
    assert.ok(row.length>=51);
    for(const p of row) {
        const slot=(p.z+21.45)/.705;
        assert.ok(Math.abs(slot-Math.round(slot))<1e-5);
    }
});
test('walking neighbours give way to a cow with her head in the rack',()=>{
    const placed=placeCows([{id:1,x:0,z:0,yaw:0,activity:'eating'}, {id:2,x:.4,z:0,yaw:0,activity:'walking'}]);
    assert.equal(placed.get(1).x,0);
    assert.ok(placed.get(2).x>.7);
});
