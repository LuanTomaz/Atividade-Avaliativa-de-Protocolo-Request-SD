'use strict';

const { doOperation } = require('./client');
const { startServer } = require('./server');

const usage = [
  'Uso:',
  '  node src/index.js server [porta]',
  '  node src/index.js client <host> <porta> <somar|subtrair> <numero1> <numero2>',
].join('\n');

/**
 * Executa a interface de linha de comando do exemplo.
 * @param {string[]} args Argumentos recebidos do processo.
 * @returns {Promise<void>} Conclui após iniciar o servidor ou receber o resultado do cliente.
 */
async function main(args) {
  const [mode, ...rest] = args;

  if (mode === 'server') {
    const port = rest[0] === undefined ? 5000 : Number(rest[0]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('A porta deve estar entre 1 e 65535.');
    }
    const server = await startServer(port);
    console.log(`Servidor Request-Reply ouvindo em ${server.address().address}:${server.address().port}`);
    process.once('SIGINT', () => {
      server.close(() => console.log('\nServidor encerrado.'));
    });
    return;
  }

  if (mode === 'client') {
    const [host, rawPort, operation, rawA, rawB] = rest;
    const port = Number(rawPort);
    const a = Number(rawA);
    const b = Number(rawB);
    const operationId = operation === 'somar' ? 1 : operation === 'subtrair' ? 2 : 0;
    if (!host || !Number.isInteger(port) || !Number.isFinite(a) || !Number.isFinite(b) || operationId === 0) {
      throw new Error(usage);
    }

    const result = await doOperation(host, port, operationId, [a, b]);
    console.log(`Resultado: ${result}`);
    return;
  }

  throw new Error(usage);
}

main(process.argv.slice(2)).catch((error) => {
  console.error(`Erro: ${error.message}`);
  process.exitCode = 1;
});
