import assert from 'node:assert/strict';
import test from 'node:test';
import { inSentence, objectCounts } from '../lib/diagram-words.ts';

const flow = { node: '节点', edge: '连线' };

test('counts use the right English plural for every kind of diagram', () => {
  assert.equal(objectCounts('flowchart', 4, 1, flow, 'en'), '4 nodes · 1 edge');
  assert.equal(objectCounts('flowchart', 1, 0, flow, 'en'), '1 node · 0 edges');
  assert.equal(objectCounts('class', 1, 2, flow, 'en'), '1 class · 2 relations');
  assert.equal(objectCounts('er', 2, 1, flow, 'en'), '2 entities · 1 relation');
  assert.equal(objectCounts('gantt', 3, 2, flow, 'en'), '3 tasks · 2 dependencies');
});

test('Chinese counts keep their measure words', () => {
  assert.equal(objectCounts('flowchart', 4, 1, flow, 'zh-CN'), '4 个节点 · 1 条连线');
});

test('names inside English sentences lose their capital and take the right article', () => {
  assert.equal(inSentence('Node', true, 'en'), 'a node');
  assert.equal(inSentence('Entity', true, 'en'), 'an entity');
  assert.equal(inSentence('Edge', false, 'en'), 'edge');
  assert.equal(inSentence('节点', true, 'zh-CN'), '节点');
});
