import test from 'node:test';
import assert from 'node:assert/strict';
import { relativePosition, restorePosition, constrainPosition } from '../public/pal-position.js';
const screen = {width:1024,height:824}, box = {width:100,height:100};
test('拖动超出两端不离开视口，损坏的位置回到右下',()=>{
  assert.deepEqual(constrainPosition({x:-30,y:840},screen,box),{x:12,y:712});
  assert.deepEqual(restorePosition({x:null,y:NaN},screen,box),{x:912,y:712});
  assert.deepEqual(constrainPosition(null,screen,box),{x:912,y:712});
});
test('位置按可移动范围记忆，切换手机后仍保留相对位置',()=>{
  const relative = relativePosition({x:462,y:187},screen,box);
  assert.deepEqual(relative,{x:.5,y:.25});
  assert.deepEqual(restorePosition(relative,{width:324,height:724},box),{x:112,y:162});
  assert.deepEqual(restorePosition(relative,screen,box),{x:462,y:187});
});
test('极小视口及无移动空间时仍有有效位置',()=>{
  assert.deepEqual(constrainPosition({x:100,y:90},{width:110,height:80},box),{x:5,y:0});
  assert.deepEqual(relativePosition({x:0,y:0},box,box),{x:.5,y:.5});
});
