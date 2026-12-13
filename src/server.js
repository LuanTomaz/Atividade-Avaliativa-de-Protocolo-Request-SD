'use strict';

const net = require('node:net');
const { FrameDecoder, encodeMessage } = require('./protocol');

/**
 * Recebe uma requisição completa de um cliente conectado.
 * @param {import('node:net').Socket} socket Conexão TCP aceita pelo servidor.
 * @param {number} timeoutMs Tempo máximo para receber a requisição.
 * @returns {Promise<object>} Mensagem Request validada.
 * @throws {Error} Se o cliente desconectar, exceder o tempo ou enviar dados inválidos.
 */
function getRequest(socket, timeoutMs = 10000) {
  const decoder = new FrameDecoder();

  return new Promise((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      socket.removeListener('data', onData);
      socket.removeListener('error', onError);
      socket.removeListener('end', onEnd);
      socket.removeListener('timeout', onTimeout);
      socket.setTimeout(0);
    };
    const finish = (error, request) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve(request);
    };
    const onData = (chunk) => {
      try {
        const messages = decoder.push(chunk);
        if (messages.length === 0) return;
        if (messages.length !== 1 || messages[0].messageType !== 'Request') {
          throw new Error('Era esperada uma única mensagem Request.');
        }
        finish(null, messages[0]);
      } catch (error) {
        finish(error);
      }
    };
    const onError = (error) => finish(error);
    const onEnd = () => finish(new Error('Cliente desconectou antes de enviar a requisição.'));
    const onTimeout = () => finish(new Error(`Timeout ao receber requisição (${timeoutMs} ms).`));

    socket.setTimeout(timeoutMs);
    socket.on('data', onData);
    socket.once('error', onError);
    socket.once('end', onEnd);
    socket.once('timeout', onTimeout);
  });
}

/**
 * Envia a resposta associada à requisição e encerra a conexão TCP.
 * @param {import('node:net').Socket} socket Conexão usada para receber a requisição.
 * @param {object} request Requisição original, usada para copiar seus identificadores.
 * @param {*} result Valor JSON do resultado.
 * @param {string|null} error Mensagem de erro remoto ou null em caso de sucesso.
 * @returns {Promise<void>} Resolve quando a resposta é entregue ao fluxo TCP local.
 */
function sendReply(socket, request, result, error = null) {
  const reply = {
    messageType: 'Reply',
    requestId: request.requestId,
    remoteReference: request.remoteReference,
    operationId: request.operationId,
    result: error === null
      ? Buffer.from(JSON.stringify(result), 'utf8').toString('base64')
      : null,
    error,
  };
  const frame = encodeMessage(reply);

  return new Promise((resolve, reject) => {
    socket.once('error', reject);
    socket.end(frame, resolve);
  });
}

/**
 * Executa uma das operações demonstrativas oferecidas pelo servidor.
 * @param {number} operationId 1 para soma ou 2 para subtração.
 * @param {string} encodedArguments Argumentos JSON codificados em Base64.
 * @returns {number} Resultado numérico da operação.
 * @throws {Error} Para operação não suportada ou argumentos diferentes de dois números.
 */
function executeOperation(operationId, encodedArguments) {
  const args = JSON.parse(Buffer.from(encodedArguments, 'base64').toString('utf8'));
  if (
    !Array.isArray(args) ||
    args.length !== 2 ||
    !args.every((value) => typeof value === 'number' && Number.isFinite(value))
  ) {
    throw new Error('A operação exige exatamente dois argumentos numéricos.');
  }

  switch (operationId) {
    case 1:
      return args[0] + args[1];
    case 2:
      return args[0] - args[1];
    default:
      throw new Error(`Operação não suportada: ${operationId}.`);
  }
}

/**
 * Atende uma conexão: recebe a requisição, executa a operação e devolve sua resposta.
 * @param {import('node:net').Socket} socket Conexão aceita pelo servidor.
 * @param {Console} logger Destino para erros de conexão ou protocolo.
 * @returns {Promise<void>} Conclui o tratamento da conexão.
 */
async function handleConnection(socket, logger) {
  let request;
  try {
    request = await getRequest(socket);
    try {
      const result = executeOperation(request.operationId, request.arguments);
      await sendReply(socket, request, result);
    } catch (error) {
      await sendReply(socket, request, null, error.message);
    }
  } catch (error) {
    logger.error(`Falha ao atender cliente: ${error.message}`);
    socket.destroy();
  }
}

/**
 * Inicia o servidor TCP que implementa o protocolo Request-Reply.
 * @param {number} port Porta local; 0 solicita uma porta livre ao sistema.
 * @param {string} host Interface de rede na qual o servidor ficará disponível.
 * @param {Console} logger Destino de mensagens de erro.
 * @returns {Promise<import('node:net').Server>} Servidor já em estado listening.
 * @throws {Error} Se a porta não puder ser aberta.
 */
function startServer(port = 5000, host = '127.0.0.1', logger = console) {
  const server = net.createServer((socket) => {
    void handleConnection(socket, logger);
  });

  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.removeListener('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      server.on('error', (error) => logger.error(`Erro no servidor TCP: ${error.message}`));
      resolve(server);
    };

    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

module.exports = { executeOperation, getRequest, sendReply, startServer };
