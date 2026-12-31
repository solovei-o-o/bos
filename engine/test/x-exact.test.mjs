import test from 'node:test'
import assert from 'node:assert/strict'
import {calculate} from '../runtime/x/exact.mjs'

test('X uses exact arithmetic for explicit work expressions, including a real model regression',()=>{
  for(const [text,output] of [
    ['What is 4 * (10 + 3)? Reply with only the result.','52'],
    ['Обчисли: (36 − 10) × (3 ÷ 2)','39'],
    ['כמה זה 12 / (2 + 1)?','4'],
    ['Сколько будет (0,1 + 0,2) × 10?','3'],
    ['0.1+0.2','0.3'],['(1 / 3) * 6','2'],['1/-2','-0.5'],['3*4+10/2','17'],
    ['Обчисли 28 - 28','0'],['999999999999999 * 2','1999999999999998'],
    ['порахуй 6 − (-2)','8'],['(0.00000001 * 0.00000001)','0.0000000000000001']
  ])assert.equal(calculate(text),output,text)
  for(const text of ['15/05','6-4','20/12/2026','2026-12-29','+123-456-789','3,456+7','1.02,3','3 + 3 UAH','3*(1/0)','(1 / 3)','3 * 2.3.4','1+','2**4','4 (5+6)','-','2-1\n3+5','Show currency rates: 2+3','* 3','4\u00b2+6','('.repeat(11)+'3+3'+')'.repeat(11),'1+'.repeat(30)+'1']){
    assert.equal(calculate(text),undefined,text)
  }
  assert.equal(calculate('What was your answer?', [{content:'4*(10+3)'},{content:'52'}]),'52')
  assert.equal(calculate('What was your answer?', [{content:'4*(10+3)'},{content:'116'}]),undefined)
})
