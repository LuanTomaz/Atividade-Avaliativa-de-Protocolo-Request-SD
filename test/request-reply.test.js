'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { doOperation } = require('../src/client');
const { startServer } = require('../src/server');

test('cliente e servidor trocam requisições e respostas correlacionadas', async (t) => {
  const logger = { error: (message) => assert.fail(message) };
  const server = await startServer(0, '127.0.0.1', logger);
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const port = server.address().port;

  const [sum, difference] = await Promise.all([
    doOperation('127.0.0.1', port, 1, [20, 22]),
    doOperation('127.0.0.1', port, 2, [20, 22]),
  ]);
  assert.equal(sum, 42);
  assert.equal(difference, -2);
});

test('cliente recebe a falha de uma operação não suportada', async (t) => {
  const logger = { error: (message) => assert.fail(message) };
  const server = await startServer(0, '127.0.0.1', logger);
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  await assert.rejects(
    doOperation('127.0.0.1', server.address().port, 99, [1, 2]),
    /Operação não suportada: 99/,
  );
});

test('servidor informa quando os argumentos não seguem a operação', async (t) => {
  const logger = { error: (message) => assert.fail(message) };
  const server = await startServer(0, '127.0.0.1', logger);
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));

  await assert.rejects(
    doOperation('127.0.0.1', server.address().port, 1, [1]),
    /exige exatamente dois argumentos numéricos/,
  );
});
