import test from 'node:test'
import assert from 'node:assert/strict'
import {fresh, act, present} from '../src/engine.ts'
import {units} from '../src/curricula.ts'
test('placement keeps answers private, incorrect reasoning is never independent',()=>{
 const s=fresh(), now='2026-01-01T00:00:00.000Z'
 const send=(op:string,fields={})=>act(s,{op,...fields},now)
 send('learn')
 for(const item of units[0]!.diagnostic){
  assert.equal(present(s,now).task?.question,item.question)
  assert.equal(s.feedback,'')
  send('answer',{answer:item.answer,thinking:'majority vote'})
 }
 assert.equal(s.evidence[0]?.verdict,'partial')
 assert.ok(s.task?.items[0]?.question.includes('sum'))
})
