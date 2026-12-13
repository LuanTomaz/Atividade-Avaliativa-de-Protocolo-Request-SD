'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { FrameDecoder, encodeMessage } = require('../src/protocol');

const request = {
  messageType: 'Request',
  requestId: 7,
  remoteReference: { host: '127.0.0.1', port: 5000 },
  operationId: 1,
  arguments: Buffer.from('[2,3]').toString('base64'),
};

test('decodifica uma mensagem mesmo quando TCP a entrega em fragmentos', () => {
  const frame = encodeMessage(request);
  const decoder = new FrameDecoder();

  assert.deepEqual(decoder.push(frame.subarray(0, 3)), []);
  assert.deepEqual(decoder.push(frame.subarray(3, 9)), []);
  assert.deepEqual(decoder.push(frame.subarray(9)), [request]);
});

test('decodifica vários quadros recebidos no mesmo fragmento', () => {
  const decoder = new FrameDecoder();
  const frame = encodeMessage(request);

  assert.deepEqual(decoder.push(Buffer.concat([frame, frame])), [request, request]);
});

test('rejeita cabeçalho com tamanho de quadro inválido', () => {
  const decoder = new FrameDecoder();
  const invalidHeader = Buffer.alloc(4);
  invalidHeader.writeUInt32BE(0);

  assert.throws(() => decoder.push(invalidHeader), /Tamanho de quadro inválido/);
});
