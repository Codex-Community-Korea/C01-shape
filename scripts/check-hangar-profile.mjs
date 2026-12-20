import test from 'node:test';
import assert from 'node:assert/strict';
import {hangarProfiles} from '../src/orbit/hangar-profile.js';
import {PREFIX} from '../src/campaign/slots.mjs';
import {memory} from './storage-fixture.mjs';

test('chapter training can reset purchases without changing the real fleet or pilot', t=>{
  const data=memory(t), G={noSave:false,testMode:false};
  const fleet={cash:20000,owned:[0,2],pick:2,best:{canyon:42}};
  data.set(PREFIX+'hangar.v1',JSON.stringify(fleet));
  const profiles=hangarProfiles(G,[{},{},{}]);
  const regular=profiles.select(), before=new Map(data);
  G.noSave=true;
  const temp=profiles.select();
  assert.equal(temp.pick,2);
  temp.owned.push(1);
  temp.best.canyon=38;
  Object.assign(temp,{cash:125000,pick:0,owned:[0]});
  profiles.save(temp);
  profiles.completeLesson(temp);
  assert.equal(profiles.select(),temp);
  assert.deepEqual(data,before);

  G.noSave=false;
  assert.equal(profiles.select(),regular);
  profiles.save(temp);
  profiles.completeLesson(temp);
  assert.deepEqual(data,before);
  assert.deepEqual(regular,{...fleet,trained:false});
  regular.best.canyon=39;
  profiles.save(regular);
  profiles.completeLesson(regular);
  assert.equal(data.get(PREFIX+'pilot'),'1');
  assert.deepEqual(JSON.parse(data.get(PREFIX+'hangar.v1')),{...fleet,best:{canyon:39}});
  assert.deepEqual(hangarProfiles(G,[{},{},{}]).select(),regular);
});

test('test flights ignore real pilot data and never write a hangar', t=>{
  const data=memory(t);
  data.set(PREFIX+'pilot','1');
  const G={testMode:true}, profiles=hangarProfiles(G,[{}]);
  const pilot=profiles.select();
  assert.equal(pilot.trained,false);
  profiles.completeLesson(pilot);
  profiles.save(pilot);
  assert.deepEqual([...data],[[PREFIX+'pilot','1']]);
});
