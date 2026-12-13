'use strict';

const MAX_FRAME_SIZE = 1024 * 1024;
const MESSAGE_TYPES = new Set(['Request', 'Reply']);

/**
 * Confere se a mensagem segue a estrutura e os limites do protocolo.
 * @param {object} message Mensagem já convertida de JSON.
 * @returns {object} A mensagem validada.
 * @throws {TypeError} Quando um campo possui tipo ou valor inválido.
 */
function validateMessage(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    throw new TypeError('A mensagem deve ser um objeto JSON.');
  }
  if (!MESSAGE_TYPES.has(message.messageType)) {
    throw new TypeError('messageType deve ser Request ou Reply.');
  }
  if (!Number.isSafeInteger(message.requestId) || message.requestId < 1) {
    throw new TypeError('requestId deve ser um inteiro positivo.');
  }
  if (
    !message.remoteReference ||
    typeof message.remoteReference.host !== 'string' ||
    !Number.isInteger(message.remoteReference.port) ||
    message.remoteReference.port < 1 ||
    message.remoteReference.port > 65535
  ) {
    throw new TypeError('remoteReference deve conter host e porta válidos.');
  }
  if (!Number.isSafeInteger(message.operationId) || message.operationId < 1) {
    throw new TypeError('operationId deve ser um inteiro positivo.');
  }

  if (message.messageType === 'Request') {
    if (!isBase64(message.arguments)) {
      throw new TypeError('arguments deve conter argumentos codificados em Base64.');
    }
  } else if (
    (message.result !== null && !isBase64(message.result)) ||
    (message.error !== null && typeof message.error !== 'string')
  ) {
    throw new TypeError('Reply deve conter result em Base64 ou error textual.');
  }

  return message;
}

/**
 * Valida e codifica uma mensagem JSON com prefixo de tamanho de 4 bytes.
 * @param {object} message Mensagem Request ou Reply.
 * @returns {Buffer} Quadro pronto para envio por TCP.
 * @throws {TypeError|RangeError} Se a mensagem for inválida ou exceder o limite.
 */
function encodeMessage(message) {
  validateMessage(message);
  const body = Buffer.from(JSON.stringify(message), 'utf8');
  if (body.length === 0 || body.length > MAX_FRAME_SIZE) {
    throw new RangeError(`A mensagem deve ter no máximo ${MAX_FRAME_SIZE} bytes.`);
  }

  const frame = Buffer.allocUnsafe(4 + body.length);
  frame.writeUInt32BE(body.length, 0);
  body.copy(frame, 4);
  return frame;
}

/**
 * Confere se uma string é uma representação Base64 canônica.
 * @param {unknown} value Valor recebido no campo de argumentos ou resultado.
 * @returns {boolean} True quando o valor é Base64 válido.
 */
function isBase64(value) {
  return (
    typeof value === 'string' &&
    Buffer.from(value, 'base64').toString('base64') === value
  );
}

/**
 * Acumula fragmentos TCP e devolve mensagens completas, preservando bytes incompletos.
 */
class FrameDecoder {
  /**
   * Cria um decodificador sem bytes pendentes.
   */
  constructor() {
    this.buffer = Buffer.alloc(0);
  }

  /**
   * Adiciona dados recebidos e extrai todos os quadros completos.
   * @param {Buffer} chunk Fragmento recebido do socket.
   * @returns {object[]} Mensagens completas, em ordem de chegada.
   * @throws {RangeError|SyntaxError|TypeError} Para tamanho, JSON ou mensagem inválidos.
   */
  push(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const messages = [];

    while (this.buffer.length >= 4) {
      const bodyLength = this.buffer.readUInt32BE(0);
      if (bodyLength === 0 || bodyLength > MAX_FRAME_SIZE) {
        throw new RangeError(`Tamanho de quadro inválido: ${bodyLength}.`);
      }
      if (this.buffer.length < 4 + bodyLength) {
        break;
      }

      const body = this.buffer.subarray(4, 4 + bodyLength);
      this.buffer = this.buffer.subarray(4 + bodyLength);
      messages.push(validateMessage(JSON.parse(body.toString('utf8'))));
    }

    return messages;
  }
}

module.exports = { FrameDecoder, encodeMessage, validateMessage };
