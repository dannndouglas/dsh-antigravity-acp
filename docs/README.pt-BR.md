# Antigravity como modelo principal do DSH

Plugin independente para o DeepSeek Harness (DSH). Usa o servidor ACP oficial
do Google Antigravity como provedor de modelos e conecta automaticamente as
**ferramentas do DSH** por uma ponte MCP privada.

> [!WARNING]
> **Aviso sobre os Termos de Serviço do Antigravity.** Os
> [Termos do Antigravity](https://antigravity.google/terms) atualizados permitem
> executar o harness **não modificado** do Antigravity por interfaces suportadas
> como ACP e MCP, e afirmam explicitamente que violações podem suspender
> **apenas o acesso ao Antigravity** (com caminho de apelação), **sem impacto na
> sua Conta do Google**.
>
> Este plugin executa o servidor ACP oficial sem modificações, usa apenas ACP v1
> e MCP, não acessa APIs internas nem tokens OAuth e não faz pooling de contas.
> Porém, os mesmos termos proíbem *"repurposing the Antigravity harness to act as
> a raw model proxy for an external agent loop or inference backend"* (usar o
> harness como proxy de modelo bruto para um loop de agente externo). Como este
> plugin registra o Antigravity como provedor de modelo do loop externo do DSH (e
> ainda não foi formalmente revisado pelo Google), ainda há risco de sinalizações
> automáticas ou suspensão do acesso ao Antigravity. Consulte os
> [Termos do Antigravity](https://antigravity.google/terms) antes de instalar ou
> entrar na sua conta.

## Instalação

Use Node.js >=22.19 (o DSH **0.2.3-alpha.2+** exige Node.js **^24.22.3** ou
**>=26.13.1**) e DSH **0.2.0-rc.2**, **0.2.1-alpha.1**, **0.2.1-rc.2**,
**0.2.1-rc.3**, **0.2.1-rc.5**, **0.2.2-rc.1**, **0.2.2-rc.2**, **0.2.2-rc.3**,
**0.2.2-rc.4**, **0.2.2-rc.5**, **0.2.3-alpha.2**, **0.2.3-alpha.3**,
**0.2.3-alpha.4**, de **0.3.0-rc.1** até **0.3.0-rc.5** ou **0.4.0-rc.1**.
A versão **0.3.9** do plugin adiciona suporte às versões 0.3 e 0.4 do DSH
listadas acima e ao Cordis 4.3. O plugin usa os serviços de LLM e subprocessos
do próprio DSH. Essas versões dispensam exceções de compatibilidade.

Quando o servidor ACP anuncia a opção `thought_level` / `thinking_level`
(servidor **1.5.2+**), o seletor de esforço de raciocínio do DSH é encaminhado
para ela (mapeando `max` para `xhigh` quando disponível). Em servidores mais
antigos que codificam o nível no ID do modelo (como `-low`), o ID do modelo
continua definindo o nível e o seletor separado permanece aceito por
compatibilidade.

Na tela de plugins do DSH, use a URL do repositório:

https://github.com/dannndouglas/dsh-antigravity-acp

Se preferir instalar pelo terminal:

```powershell
dsh plugin --profile web add git+https://github.com/dannndouglas/dsh-antigravity-acp.git
```

A versão **0.3.3** também aproveita os processos prontos nos pedidos sem
ferramentas. O primeiro desses pedidos pode usar a sessão ainda vazia criada pelo
seletor de modelos, evitando abrir outro processo e criar outra sessão. Até dois
processos ficam prontos por cinco minutos. Os turnos seguintes recebem sessões
ACP novas com o histórico atual do DSH; cada turno com ferramentas recebe sua
própria ponte MCP. Não há configuração adicional.

Na comparação local com Gemini 3.8 Flash Low, dois pedidos por versão levaram
18–21 segundos até o primeiro texto na 0.3.2 e 8,7–9,2 segundos na candidata
0.3.3, após a descoberta dos modelos e sem ferramentas. São poucas amostras,
não uma garantia de tempo. Inicialização a frio, criação de novas sessões,
seleção do modelo e geração no servidor Google ainda têm custo variável.
Veja as [medições e seus limites](performance.md).

Abra o perfil e envie uma mensagem. Após instalar ou atualizar no DSH Desktop,
encerre o DSH completamente e abra de novo. O aplicativo aberto pode manter o
módulo anterior em memória, mesmo que a instalação já mostre a versão nova.
Se não houver botão de atualizar, remova o plugin, instale novamente pela mesma
URL do repositório e encerre e reabra o DSH. Não precisa baixar binários, definir variáveis, editar
arquivos ou executar login pelo terminal. Antigravity é o padrão dos chats novos,
respeitando escolhas explícitas já salvas no perfil ou na sessão.

No primeiro uso, o plugin baixa a distribuição completa oficial do Google
conforme o [ACP Registry](https://github.com/agentclientprotocol/registry/blob/main/antigravity-acp/agent.json).
Windows, macOS e Linux são suportados em x64 e arm64. O download fica em cache.

Se necessário, o servidor oficial abre o navegador ao enviar a primeira mensagem.
Autorize sua conta Google; a conversa continua automaticamente. Esse consentimento
é a única interação adicional quando a conta ainda não está autenticada. O plugin
não lê nem armazena credenciais. Os modelos aparecem no seletor normal do DSH.

## Ferramentas

O Antigravity pede uma ferramenta pela ponte MCP. O plugin emite uma chamada
normal do DSH, que aplica suas permissões, executa a ação e registra o resultado.
Depois, o resultado retoma a mesma conversa ACP sem reenviar o pedido do usuário.
Arquivos, comandos e ferramentas de extensões seguem esse caminho.

Há suporte a chamadas paralelas, múltiplas rodadas, erros e recusas. Uma ferramenta
negada continua negada. Eventos nativos ACP não são transformados em novas ações,
evitando execução duplicada. Pedidos de permissão para ferramentas fora da ponte
são recusados e a geração é encerrada; o modo YOLO não é ativado.

O DSH mantém o histórico oficial. Novos turnos partem desse contexto. O servidor
do Google corta silenciosamente, pelo final, uma requisição ACP acima de ~192 KB
(em um bloco, vários blocos ou recursos embutidos). Por isso o plugin cita primeiro
o pedido atual do usuário e mantém cada prompt abaixo de `maxPromptBytes`
(180.000 bytes): os schemas de ferramentas não são repetidos (a ponte MCP já os
fornece), as rodadas mais antigas são omitidas inteiras e só então os maiores textos
restantes são encurtados pelo meio. Cada modelo declara `contextWindow` (110.000
tokens) para que a compactação do DSH resuma o histórico antigo antes de atingir
esse limite. Somente uma troca de ferramenta ainda pendente mantém estado ACP. Conversas
simultâneas usam processos separados, incluindo chamadas feitas por subagentes.
Cancelamento funciona também enquanto a ferramenta está em execução ou aprovação.

## Opções e limites

O padrão é `toolPolicy: bridge`. Para uso avançado, um patch no perfil pode ajustar:

```yaml
- id: llm-antigravity-acp
  config:
    toolPolicy: bridge
    timeoutMs: 600000
    toolTimeoutMs: 900000
```

O prazo da geração pausa durante a ferramenta. O prazo de ferramentas inclui a
espera pela aprovação do DSH. Não é necessário definir essas opções para usar.
`text-only` permite optar por conversa sem ferramentas; `reject` recusa schemas.

O servidor oficial continua sendo um agente completo. A pasta temporária,
as permissões e a restrição de ferramentas são controles de protocolo, não um
sandbox do sistema operacional. Uma ação nativa pode ocorrer antes de ser
anunciada; o plugin não promete confinamento absoluto do executável do Google.

Texto e reasoning são suportados. Imagens/áudio binários não estão implementados.
O ACP não expõe temperature, maxTokens nem stop; quando pedidos internos do DSH
(compactação, títulos) os enviam, eles são ignorados (`ignoreUnsupportedOptions:
false` volta a recusá-los). O seletor de esforço de raciocínio do DSH é
encaminhado para `thought_level` quando anunciado pelo servidor (1.5.2+).
`server-default` segue `defaultModel` ou o modelo atual do servidor; antes do
primeiro login aparece como **Sign in to Antigravity** e a primeira mensagem abre o
login oficial. Outras falhas de descoberta aparecem no seletor de modelos do DSH. Tokens de faturamento não são
inventados a partir de ocupação de contexto. Reinícios retomam o histórico salvo
no DSH, sem persistir uma sessão ACP própria.

## Solução de problemas no DSH Desktop e no Windows

- **Aviso de incompatibilidade.** Confira a versão do plugin com
  `dsh plugin --profile desktop list`. Após atualizar, encerre o Desktop
  completamente e abra de novo. O DSH lê
  `~/.dsh/profiles/desktop/compatibility.json` antes de carregar os plugins.
  Se acusar JSON inválido depois de uma edição no Windows PowerShell 5.1,
  faça uma cópia de segurança e salve o arquivo em **UTF-8 sem BOM**. Preserve
  as entradas dos demais plugins. Este plugin dispensa uma entrada própria
  nas versões listadas acima.
- **Erro `ACP_NATIVE_TOOLS_UNSUPPORTED`.** Se configurou `command: agy`, remova
  `command` e `args` do plugin em `cordis.patch.yml`, desative `AGY_ACP_BIN` se
  apontar para a CLI e mantenha `autoInstall: true`. Reinicie o Desktop e faça
  login na primeira mensagem. Em uma cópia compilada do repositório, também é
  possível executar `node dist/cli.js login`. O servidor ACP independente usa
  a ponte do DSH. O plugin cancela chamadas de ferramentas nativas fora dela.
- **Falha ao trocar de modelo com “compaction still above threshold”.** Com
  65.536 tokens reservados, a janela padrão deixa 44.464 tokens disponíveis.
  Para uma conversa longa, aumente a janela do modelo afetado na entrada
  existente em `~/.dsh/profiles/desktop/cordis.patch.yml`. Este exemplo
  altera apenas o modelo `gemini-helium`.

```yaml
- id: llm-antigravity-acp
  config:
    contextWindows:
      gemini-helium: 1048576
```

Para mudar o padrão de todos os modelos, use `contextWindow: 1048576`
diretamente em `config`. Uma janela maior adia a compactação do DSH. O limite
de 180.000 bytes por pedido ACP continua valendo, então o plugin pode omitir
turnos antigos antes de o DSH resumi-los. Reinicie o Desktop após editar o perfil.

O [registro de testes reais](agy-acp-probe.md) documenta conversa, ferramentas,
criação/leitura de arquivo no DSH instalado, cancelamento e reconexão.
Veja [arquitetura](architecture.md) e [README completo](../README.md) para limites,
opções, diagnóstico e detalhes da ponte. Plugin comunitário independente de
Google e DeepSeek; código MIT.
