# Protocolo Request-Reply

Implementação didática em Node.js do protocolo de requisição-resposta descrito na seção 5.2 de *Sistemas Distribuídos: Conceitos e Projeto*, de Coulouris et al. O cliente envia uma requisição, o servidor executa a operação solicitada e devolve uma resposta; o cliente fica aguardando até receber essa resposta ou ocorrer um erro/timeout.

## Requisitos

- Node.js 18 ou superior
- Nenhuma dependência externa

## Como executar

Na pasta do projeto, abra dois terminais.

No primeiro, inicie o servidor:

```bash
node src/index.js server 5000
```

No segundo, envie uma operação de soma:

```bash
node src/index.js client 127.0.0.1 5000 somar 20 22
```

Resultado esperado:

```text
Resultado: 42
```

Para testar subtração, use `subtrair` no lugar de `somar`. O servidor oferece as operações `1` (soma) e `2` (subtração), cada uma com dois argumentos numéricos.

## Testes automatizados

```bash
npm test
```

Os testes verificam quadros TCP fragmentados ou agrupados, cabeçalhos inválidos, chamadas simultâneas e propagação de erros do servidor.

## Formato das mensagens

Cada mensagem é um objeto JSON UTF-8 precedido por um inteiro sem sinal de 4 bytes em ordem de rede (big-endian), que informa o tamanho do JSON. Esse prefixo permite identificar mensagens completas mesmo quando o TCP divide ou agrupa os dados recebidos. O tamanho máximo de uma mensagem é 1 MiB.

Uma requisição contém:

```json
{
  "messageType": "Request",
  "requestId": 1,
  "remoteReference": { "host": "127.0.0.1", "port": 5000 },
  "operationId": 1,
  "arguments": "WzIwLDIyXQ=="
}
```

`arguments` é o vetor de bytes dos argumentos JSON, codificado em Base64. A resposta usa `messageType: "Reply"`, copia `requestId`, `remoteReference` e `operationId`, e contém `result` em Base64 ou uma mensagem em `error`. O cliente confere o tipo e o identificador antes de aceitar o resultado.

## Métodos e responsabilidades

| Método | O que faz |
| --- | --- |
| `doOperation(host, port, operationId, args, options)` | No cliente, serializa os argumentos, gera um `requestId`, envia a requisição e aguarda a resposta correspondente. Verifica o identificador, converte o resultado JSON e propaga erros e timeout. |
| `getRequest(socket, timeoutMs)` | No servidor, recebe os dados do socket, recompõe o quadro TCP e retorna uma única mensagem `Request` validada. |
| `sendReply(socket, request, result, error)` | Cria a resposta copiando os identificadores da requisição, serializa o resultado ou erro e encerra a conexão após enviá-la. |
| `executeOperation(operationId, encodedArguments)` | Decodifica e valida os dois argumentos numéricos; executa soma (ID 1) ou subtração (ID 2). |
| `handleConnection(socket, logger)` | Coordena `getRequest`, execução da operação e `sendReply` para uma conexão; registra falhas de transporte/protocolo. |
| `startServer(port, host, logger)` | Abre o socket TCP e associa cada conexão recebida ao tratamento Request-Reply. |
| `encodeMessage(message)` | Valida a mensagem, transforma-a em JSON UTF-8 e acrescenta o prefixo de tamanho. |
| `validateMessage(message)` | Confere os campos, tipos, identificadores e valores Base64 da mensagem. |
| `isBase64(value)` | Verifica se o campo que transporta os bytes é uma string Base64 válida. |
| `FrameDecoder()` | Inicializa o acumulador de bytes recebidos, sem dados pendentes. |
| `FrameDecoder.push(chunk)` | Acumula fragmentos TCP, extrai quadros completos e mantém os bytes ainda incompletos para a próxima leitura. |
| `main(args)` | Interpreta os comandos `server` e `client` da interface de linha de comando. |

## Relação com a seção 5.2

A implementação representa as três primitivas centrais do livro: `doOperation` (cliente), `getRequest` (servidor) e `sendReply` (servidor). As mensagens carregam tipo, identificador da requisição, referência remota, identificador da operação e argumentos/resultados. O `requestId` faz com que o cliente rejeite uma resposta atrasada ou pertencente a outra chamada.

O transporte é TCP, como permite a seção 5.2. TCP fornece entrega confiável e ordenada dos bytes da conexão, então este exemplo não implementa retransmissões, filtragem de duplicatas nem histórico de respostas. Um timeout do cliente encerra a chamada com erro; não há repetição automática. Portanto, em caso de falha durante a conexão, o cliente não consegue concluir se o servidor chegou a executar a operação: o protocolo não promete execução exatamente uma vez.

Cada chamada usa uma conexão TCP e uma requisição. A demonstração atende conexões simultâneas, mas não pretende ser um serviço de produção nem inclui autenticação, criptografia ou recuperação de falhas de processo.

