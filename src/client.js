'use strict';

const net = require('node:net');
const { FrameDecoder, encodeMessage } = require('./protocol');

let requestSequence = 0;

/**
 * Envia uma requisição TCP e aguarda a resposta com o mesmo identificador.
 * Cada chamada usa uma conexão própria e codifica os argumentos JSON como bytes Base64.
 * @param {string} host Nome ou endereço do servidor.
 * @param {number} port Porta TCP do servidor.
 * @param {number} operationId Identificador numérico da operação remota.
 * @param {*} args Valor JSON enviado como argumentos da operação.
 * @param {{timeoutMs?: number}} options Opções da chamada; timeoutMs limita a espera.
 * @returns {Promise<*>} Resultado JSON devolvido pelo servidor.
 * @throws {Error} Em timeout, erro de socket, resposta inválida ou falha remota.
 */
function doOperation(host, port, operationId, args, options = {}) {
  const timeoutMs = options.timeoutMs ?? 5000;
  if (typeof host !== 'string' || host.length === 0) {
    return Promise.reject(new TypeError('host deve ser uma string não vazia.'));
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return Promise.reject(new TypeError('port deve estar entre 1 e 65535.'));
  }
  if (!Number.isSafeInteger(operationId) || operationId < 1) {
    return Promise.reject(new TypeError('operationId deve ser um inteiro positivo.'));
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return Promise.reject(new TypeError('timeoutMs deve ser positivo.'));
  }

  requestSequence = requestSequence >= Number.MAX_SAFE_INTEGER ? 1 : requestSequence + 1;
  const requestId = requestSequence;
  const socket = net.createConnection({ host, port });
  const decoder = new FrameDecoder();
  const request = {
    messageType: 'Request',
    requestId,
    remoteReference: { host, port },
    operationId,
    arguments: Buffer.from(JSON.stringify(args), 'utf8').toString('base64'),
  };

  return new Promise((resolve, reject) => {
    let settled = false;

    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      socket.removeAllListeners();
      socket.destroy();
      if (error) reject(error);
      else resolve(value);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => {
      try {
        socket.write(encodeMessage(request));
      } catch (error) {
        finish(error);
      }
    });
    socket.on('data', (chunk) => {
      try {
        const messages = decoder.push(chunk);
        if (messages.length === 0) return;
        if (messages.length !== 1) {
          throw new Error('O servidor enviou mais de uma resposta.');
        }

        const reply = messages[0];
        if (reply.messageType !== 'Reply' || reply.requestId !== requestId) {
          throw new Error('A resposta não corresponde à requisição atual.');
        }
        if (reply.error !== null) {
          throw new Error(`Falha na operação remota: ${reply.error}`);
        }
        finish(null, JSON.parse(Buffer.from(reply.result, 'base64').toString('utf8')));
      } catch (error) {
        finish(error);
      }
    });
    socket.once('timeout', () => finish(new Error(`Timeout após ${timeoutMs} ms.`)));
    socket.once('error', (error) => finish(error));
    socket.once('end', () => finish(new Error('Conexão encerrada antes da resposta.')));
    socket.once('close', () => {
      if (!settled) finish(new Error('Conexão fechada antes da resposta.'));
    });
  });
}

module.exports = { doOperation };
