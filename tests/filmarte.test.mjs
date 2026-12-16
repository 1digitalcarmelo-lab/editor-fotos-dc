import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filmarteTone, filmartePeople, FILMARTE_MODES } from '../js/filmarte.js';
const auto = {exp:.6,con:8,hi:-5,sh:12,wh:15,bl:-5,temp:1,tint:0};
const face = {x:.4,y:.15,w:.16,h:.2};
for (const mode of Object.keys(FILMARTE_MODES)) test(mode, () => {
  const bright=filmarteTone({...auto,exp:0},{med:.7,clipped:.12},mode);
  const dark=filmarteTone(auto,{med:.19,clipped:0},mode);
  assert(dark.exp>bright.exp); assert(dark.vig<0); assert(bright.hi<dark.hi);
  const manual={kind:'radial',x:.2,y:.2};
  const existing=[manual,{auto:'wow'},{auto:'filmarte'}];
  const lit=filmartePeople(dark,[face],()=>.89,mode,existing);
  const dim=filmartePeople(dark,[face],()=>.25,mode,existing);
  assert.equal(lit.masks[0],manual);
  assert(!lit.masks.some(m=>m.auto==='wow'));
  if (mode!=='filmarte_mesas') {
    assert(lit.a.exp<=0); assert(lit.masks.some(m=>m.auto==='filmarte'&&m.tone.exp<0));
    assert(dim.masks.some(m=>m.auto==='filmarte'&&m.tone.exp>0));
  } else assert.equal(dim.masks.length,1);
  assert.deepEqual(filmartePeople(dark,[],()=>.5,mode,existing).masks,[manual]);
  assert.equal(filmartePeople(dark,[face],()=>.25,mode,Array.from({length:8},()=>manual)).masks.length,8);
  assert.deepEqual(filmartePeople(dark,[face],()=>.25,mode,dim.masks),dim);
});
