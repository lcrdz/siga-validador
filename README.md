# SIGA – Validador de Despesas

Extensão do Chrome (Manifest V3) que confere todas as despesas da tela **Tesouraria › Despesa › Consulta** do SIGA contra a nota fiscal anexada a cada lançamento.

Para cada lançamento ela verifica:

| Critério           | SIGA                                       | Nota                           |
| ------------------ | ------------------------------------------ | ------------------------------ |
| Valor              | `Valor` do lançamento                      | "Valor a pagar" da NFC-e       |
| CNPJ do consumidor | configurável (padrão `61.526.398/0001-99`) | Consumidor da NFC-e            |
| Forma de pagamento | configurável (padrão `Dinheiro`)           | Forma(s) de pagamento da NFC-e |
| Data               | `Data Documento`                           | Data de emissão                |
| Número             | `Nº Documento`                             | Número da NFC-e                |

Também avisa quando o CNPJ do emitente da nota é diferente do fornecedor cadastrado no lançamento.

## Como funciona

1. Lê todos os lançamentos carregados na grade (inclusive os de outras páginas), direto do DataTables do SIGA.
2. Para cada um, abre o detalhe (`TES00804.aspx`), lista os anexos (`GED/ArquivoWS.asmx/Selecionar`) e baixa o PDF pelo mesmo caminho da lupa de pré-visualização do SIGA (`GED/GED99902.aspx`, que traz a autorização de acesso ao arquivo). Se esse caminho falhar, tenta o link de download (`GED/GED99901.aspx`).
3. Extrai a imagem do PDF escaneado e lê o **QR Code da NFC-e** (API nativa `BarcodeDetector` do Chrome, com `jsQR` como reserva).
4. Abre a **consulta pública da SEFAZ-SP** apontada pelo QR Code e lê os dados oficiais da nota.
5. Compara e mostra o resultado num painel lateral, destacando as linhas na grade do SIGA.

Tudo na validação é somente leitura: a extensão não altera nenhum lançamento. Ela usa a sessão do SIGA já aberta no navegador e não envia dados para nenhum outro lugar além do próprio SIGA, do armazenamento de anexos do SIGA (Azure Blob) e da SEFAZ-SP.

## Botão do SIGA

Em qualquer tela do SIGA aparece o botão **Ferramentas** no canto inferior direito, sem precisar recarregar a página depois de instalar ou atualizar a extensão (o service worker coloca os scripts nas abas do SIGA já abertas). Ao clicar, as ações aparecem empilhadas acima dele:

- **Validar despesas**: abre o painel do validador. Fora de **Tesouraria › Despesa › Consulta**, vai para essa tela e abre o painel lá.
- **Relatório do Conselho Fiscal**: abre o painel do relatório.
- **Verificar inspeções**: abre o painel das inspeções da manutenção preventiva.
- **Lançar apontamentos**: abre o painel dos apontamentos.

O botão **–** no topo de qualquer painel o minimiza para uma barra no canto, para ver a tela do SIGA atrás dele.

O ícone da extensão na barra do Chrome faz o mesmo: abre o validador na tela de despesas e o menu nas outras telas.

## Relatório do Conselho Fiscal

Baixa de uma vez o PDF da **Verificação › Verificação Conselho Fiscal › Visualizar › Imprimir › PDF** de cada casa de oração escolhida.

1. Escolha a **competência** (o padrão é o mês anterior). A verificação de uma competência é feita no mês seguinte: a de 10/2026 é a de novembro.
2. Marque as **casas de oração** (busca por nome ou código). Só aparecem casas de oração, uma vez cada: setor, PIA, secretaria, estacionamento, garagem e outros ficam de fora. Quem diz quais são é a lista de inspeções da manutenção preventiva do mês anterior. Nenhuma vem marcada de fábrica: a escolha fica salva para o usuário do SIGA que está logado e volta marcada nas próximas vezes.
3. Clique em **Baixar relatórios**. Os PDFs vão para `Downloads/Conselho Fiscal MM-AAAA/`, um por casa (`VILA CÍSPER.pdf`...). Rodar de novo substitui os arquivos.

### WhatsApp

Depois de baixar, cada casa com PDF salvo ganha a opção **+ WhatsApp** para cadastrar o número (DDD + número; com `+` para outros países). Com o número cadastrado, o ícone de conversa ao lado dele abre o link oficial `wa.me` com a mensagem já escrita. Aí é só anexar o PDF (está em `Downloads/Conselho Fiscal MM-AAAA/`, ou arraste da barra de downloads do Chrome) e enviar. A extensão não automatiza nada dentro do WhatsApp.

A mensagem fica em **Mensagem do WhatsApp**, no painel, e aceita `{casa}`, `{competencia}` e `{codigo}`. A padrão começa com "A paz de Deus!" e pede que os apontamentos sejam verificados e levados ao Diácono da Casa de Oração. Só uma mensagem alterada pelo usuário é salva; enquanto não mexer, vale a padrão da extensão.

Casas marcadas, números e mensagem ficam salvos por usuário do SIGA (identificado pelo token de login ou, na falta dele, pelo nome no cabeçalho), no `chrome.storage.local` deste navegador.

Como funciona: a tela de verificação do SIGA é um app separado (`siga-front`) que conversa com `siga-api.congregacao.org.br` usando o token que o próprio SIGA guarda no `localStorage` (`ccbsiga-token-api`). A extensão usa o mesmo token para listar competências (`listar-competencias`), casas (`lista-estabelecimentos`) e verificações (`dados-tabela`, `selecionar/{código}`), e baixa o PDF de `ver/VER00207.aspx` com a sessão aberta. Somente leitura. Se o Chrome estiver configurado para perguntar onde salvar cada arquivo, ele vai perguntar uma vez por PDF.

## Verificar inspeções

Confere de uma vez, em todas as casas de oração, as inspeções do tipo **Inspeção Semanal** de **Manut Preventiva › Inspeção** e prepara os apontamentos do item **23.01**. Somente leitura.

1. Abra **Ferramentas › Verificar inspeções** no último ou penúltimo dia do mês. A competência padrão é o mês atual: depois que a casa preenche tudo para o fechamento, o atraso deixa de aparecer.
2. Confira a situação de cada casa. Uma inspeção só está em atraso quando passa de 7 dias em aberto:
   - **Nada encerrado**: há inspeção em atraso e nenhuma foi finalizada no mês. Já vem marcada nos últimos 3 dias do mês ou depois dele.
   - **Avaliar**: há inspeção em atraso, mas parte foi finalizada. Quem decide é você.
   - **Em dia**: nenhuma inspeção em atraso.
3. Para conferir uma casa, clique em **Ver no SIGA** na linha dela. A extensão abre **Manut Preventiva › Inspeção** já filtrada na casa, na competência e no tipo semanal, e o painel fica minimizado no canto, com as marcações mantidas.
4. Clique em **Preparar apontamentos**. Fora da tela de inspeções, a extensão vai até ela e pede um segundo clique, em **Capturar e preparar**.
5. O Chrome pergunta o que compartilhar: escolha **Tela inteira** e o monitor onde está o SIGA. Uma autorização vale para todas as casas da rodada. A extensão filtra cada casa, some da tela e fotografa. Não mexa no computador até ela terminar.
6. Os apontamentos entram em **Lançar apontamentos**, com a observação e a evidência prontas. O lançamento segue as regras de lá: a extensão preenche e quem salva é você.

A evidência é uma foto (JPEG) da **tela inteira do computador**, com o relógio do sistema. Ela mostra tudo o que estiver visível: feche antes o que não deve aparecer e silencie as notificações. No modo tela cheia do macOS o relógio some. Na primeira vez, o macOS pede para liberar o Chrome em **Ajustes do Sistema › Privacidade e Segurança › Gravação de Tela**.

Só entram as casas de oração com código (`BR 00-0000 - ...`): `SET`, `DR`, `PIA` e outros ficam de fora, assim como a inspeção mensal, vista no fechamento.

Como funciona: usa a mesma API da tela (`mnt/mnt002/dados-tabela`), com o token do SIGA. As regras estão em `src/domain/inspections.js`.

## Lançar apontamentos

Preenche o formulário **Não conformidade** da verificação do Conselho Fiscal com os apontamentos gerados pela skill de conferência. **A extensão nunca salva o apontamento: quem revisa e clica em Salvar é você.**

1. No SIGA, selecione o **Setor** (a tela de verificação não abre no estabelecimento da casa de oração).
2. Em **Ferramentas › Lançar apontamentos**, clique em **Carregar arquivos** e escolha os arquivos, um por casa de oração. O painel localiza a verificação da competência e marca como **No SIGA** o que já foi lançado (mesmo item e mesmo documento).
3. Clique em **Abrir e preencher**. Se a verificação estiver **Pendente**, a extensão a passa para **Em andamento** antes de abrir, como em **Opções › Iniciar Verificação**, com a data da própria verificação ou, se ela não tiver uma válida para a competência, a data de hoje. É a única alteração que ela faz sozinha no SIGA, e só na casa que está sendo aberta. A verificação abre com o primeiro apontamento preenchido, com a evidência anexada.
4. Revise e clique em **Salvar e Novo** ou **Salvar e Fechar**. O próximo é preenchido em seguida. No fim, o cartão oferece a próxima casa de oração.

O cartão ao lado do formulário mostra a evidência e o que conferir, e permite **Pular**, **Preencher de novo** ou **Parar**. Fechar o formulário sem salvar mantém o apontamento pendente. A verificação precisa já existir: a extensão não cria nem encerra verificações.

Como funciona: a tela de verificação roda no `siga-front`, dentro de um iframe do SIGA. O script `front.js` roda nesse iframe, preenche os campos como uma pessoa faria e só avança quando vê o clique em Salvar e uma linha a mais na lista. Os arquivos carregados ficam no `chrome.storage` da extensão até você clicar em **Remover**. O formato está em [docs/APONTAMENTOS.md](docs/APONTAMENTOS.md).

## Setup para desenvolvimento

O código fica em `src/`, em ES modules. O `npm run build` empacota (esbuild) os quatro pontos de entrada em scripts únicos e monta a extensão em `dist/`, que é a pasta carregada no Chrome. Fora o `jsqr` (embutido no bundle), as dependências do `package.json` são de desenvolvimento.

### Ambiente

| Item                    | Para quê                                                                                                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google Chrome (recente) | Rodar e depurar a extensão. No macOS o QR Code é lido pela API nativa `BarcodeDetector`; em outros sistemas a extensão usa o `jsQR` (dependência npm, embutida no bundle). |
| Acesso ao SIGA          | Uma conta com acesso a **Tesouraria › Despesa** para testar com dados reais.                                                                                               |
| Node.js 20+ e npm       | Build, testes, lint e formatação.                                                                                                                                          |
| `zip`                   | Empacotar a extensão para distribuir.                                                                                                                                      |

### Comandos

Rodar na raiz do projeto.

```bash
npm install              # instala as dependências de desenvolvimento
npm run build            # gera a extensão em dist/
npm run dev              # gera dist/ e refaz a cada alteração em src/, icons/ ou manifest.json
npm test                 # roda todos os testes uma vez
npm run test:watch       # roda os testes a cada alteração
npm run test:coverage    # testes + relatório de cobertura (coverage/index.html)
npm run lint             # ESLint (npm run lint:fix corrige o que for automático)
npm run format           # formata com Prettier (npm run format:check só confere)
npm run typecheck        # checa os tipos (JSDoc) com o TypeScript: domínio, infra, casos de uso e service worker
npm run check            # checa a sintaxe dos scripts e o manifest.json
npm run verify           # tudo que a CI roda: check, lint, format:check, typecheck, test e build
npm run package          # build + ../siga-validador-<versão>.zip com o conteúdo de dist/
```

A CI (`.github/workflows/ci.yml`) roda o `verify` a cada push e pull request.

### Testes

Os testes ficam em `tests/` e rodam no Node com [Vitest](https://vitest.dev/) e jsdom, sem abrir o Chrome nem acessar o SIGA ou a SEFAZ:

- Os testes seguem as camadas (`tests/domain`, `tests/infra`, `tests/app`, `tests/background`, `tests/ui`). Casos de uso e clientes recebem as dependências por parâmetro, então os testes passam versões simuladas sem precisar de `vi.mock`; módulos com efeito ao carregar (`entries/bridge.js`, `background/index.js`, `content/init.js`) são reimportados com `vi.resetModules()`.
- `tests/ui/panel.test.js` monta o painel com `content/init.js` e o SIGA/validação simulados.
- `tests/bundle.test.js` gera os bundles e roda `dist/bridge.js` + `dist/content.js` numa página simulada do SIGA, validando um lançamento de ponta a ponta.
- `tests/helpers/files.js` lê fixtures e arquivos do projeto.
- `tests/helpers/fakes.js` simula `fetch`, `chrome.*` e PDFs escaneados.
- `tests/fixtures/` tem páginas do SIGA e da SEFAZ reconstruídas a partir das telas reais, com dados fictícios (veja o README da pasta).
- `tests/setup.js` completa o jsdom com o que o Chrome tem e ele não (`innerText`, `postMessage` com `source`, `URL.createObjectURL`).

O que não é coberto: a leitura real do QR Code numa imagem (depende de `BarcodeDetector`/canvas do navegador) e a integração com o SIGA e a SEFAZ de verdade. Antes de publicar uma versão, valide um mês real no SIGA.

### Convenções

- **Código em inglês:** nomes de variáveis, funções, arquivos, classes CSS, comentários e nomes de testes. Siglas e termos do domínio sem tradução boa ficam como são: `cnpj`, `nfce`, `sefaz`, `siga`, `uf`.
- **Português para quem usa:** textos da interface, mensagens de erro mostradas ao usuário, documentação (README, CHANGELOG...) e mensagens de commit.
- Glossário: lançamento → `entry`, nota fiscal → `invoice`, chave de acesso → `accessKey`, fornecedor → `supplier`, emitente → `issuer`, consumidor → `consumer`, forma de pagamento → `paymentMethod`, valor → `amount`, anexo → `attachment`, conferido/divergente → `ok`/`divergent`.

### Ciclo de desenvolvimento

1. Rode `npm run dev` e deixe o terminal aberto.
2. Carregue a pasta **`dist/`** em `chrome://extensions` (veja [Instalação](#instalação-modo-desenvolvedor)).
3. Depois de alterar o código, o `dist/` é atualizado sozinho: clique em **recarregar** (↻) no card da extensão e recarregue a aba do SIGA.
4. Logs e erros:
   - painel e leitura do SIGA (`content.js`): DevTools da aba do SIGA;
   - consultas à SEFAZ e downloads (`background.js`): em `chrome://extensions`, link **service worker** no card da extensão.
5. Antes de fechar uma versão: rode `npm run verify`, atualize `version` no `manifest.json` **e** no `package.json` (um teste confere que são iguais) e registre as mudanças no [CHANGELOG.md](CHANGELOG.md).

## Instalação (modo desenvolvedor)

1. Rode `npm install` e `npm run build` na pasta do projeto, ou descompacte o `.zip` gerado por `npm run package` numa pasta fixa.
2. Abra `chrome://extensions` e ative **Modo do desenvolvedor** (canto superior direito).
3. Clique em **Carregar sem compactação** e escolha a pasta **`dist/`** (ou a pasta onde descompactou o `.zip`).
4. Fixe o ícone da extensão na barra, se quiser.

## Interface

O painel abre por cima da tela de despesas, do lado direito, sem cobrir a grade do SIGA (que fica destacada com a cor do resultado de cada linha). Ele usa tokens visuais próprios (`--sv-*` em `src/ui/styles.js`: cores, espaçamento, raio e fonte), com o azul dos botões do SIGA, e acompanha o modo escuro do sistema.

Não há biblioteca de componentes: o painel roda num content script, que no Chrome executa num "mundo isolado" sem `customElements`, então bibliotecas de Web Components (Shoelace/Web Awesome, Lit…) não funcionam sem polyfill. O Shadow DOM isola o CSS do painel e o do SIGA.

## Uso

1. Entre no SIGA e abra **Tesouraria › Despesa** com o mês de trabalho desejado.
2. Clique no botão **Validar despesas** (canto inferior direito) ou no ícone da extensão.
3. Clique em **Validar lançamentos**. Em ~10 s os 20–30 lançamentos do mês estão conferidos.
4. Use os filtros (chips) ou "Mostrar só o que precisa de atenção". Os botões de cada linha abrem a imagem da **Nota**, a consulta da **SEFAZ** e o lançamento no **SIGA**.
5. Se algum lançamento der **Erro** (ex.: SEFAZ fora do ar ou bloqueada), use **Revalidar só os erros** para conferir de novo só esses.
6. **Exportar CSV** gera a planilha da conferência (abre direto no Excel).

### Status

- **OK**: os cinco critérios conferem.
- **Divergente**: algum critério não bate (a linha de detalhe mostra o valor do SIGA e o da nota) ou o lançamento não tem nota anexada.
- **Manual**: há anexo, mas não há como consultar automaticamente (recibo, NF-e modelo 55, QR ilegível, NFC-e de outro estado ou QR Code recusado pela SEFAZ em notas emitidas em contingência). Use o botão **Nota** para conferir na hora; no caso do QR recusado, a mensagem traz a chave de acesso para a consulta no portal.
- **Erro**: falha técnica (sessão expirada, SEFAZ fora do ar etc.). A mensagem diz o motivo.

## Problemas conhecidos

Veja o [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

## Estrutura

```
manifest.json
CHANGELOG.md          histórico de versões
KNOWN_ISSUES.md       limitações e problemas conhecidos
ROADMAP.md            próximas evoluções planejadas
docs/REFACTOR_PLAN.md plano de refatoração do código
docs/APONTAMENTOS.md  formato do arquivo de apontamentos
src/
  config.js           constantes: endereços, ritmo das consultas, validade do cache
  domain/             regras puras, sem DOM, rede ou chrome.*
    types.js            contratos em JSDoc (Entry, SefazInvoice, Result...)
    formats.js          números, CNPJ e textos
    access-key.js       chave de acesso de 44 dígitos com dígito verificador
    nfce-qrcode.js      interpretação do QR Code da NFC-e
    rules.js            critérios, configuração padrão e comparação
    result.js           status, mensagens e montagem do resultado
    errors.js           erros conhecidos e o status de cada um
    csv.js              exportação em CSV
    findings.js         apontamentos: leitura do arquivo, situação e duplicidade
    inspections.js      inspeções: situação de cada casa e apontamento 23.01
  infra/              acesso ao mundo externo
    siga/client.js      requisições ao SIGA (grade, detalhe, anexos, download)
    siga/parsers.js     leitura das páginas do SIGA
    siga/api-client.js  GET na API do SIGA com o token da sessão
    siga/inspection-api.js inspeções da manutenção preventiva
    siga/inspection-filter.js filtro da tela de inspeções
    siga/ng-select.js   operação dos campos de seleção do siga-front
    screen-capture.js   foto da tela do computador (evidência)
    siga/finding-form.js formulário Não conformidade (preenche, nunca salva)
    sefaz/client.js     consulta com cache e escolha da SEFAZ pelo QR Code
    sefaz/sp.js         leitura da Consulta Resumida NFC-e da SEFAZ-SP
    pdf/images.js       imagens JPEG de PDFs escaneados
    qr/reader.js        leitura do QR (BarcodeDetector + recortes + jsQR)
    storage/            configuração do usuário e cache da SEFAZ
    messages.js         protocolo content ↔ service worker
    text.js, bytes.js   utilidades de texto/HTML e bytes
  app/                casos de uso, com dependências recebidas por parâmetro
    validate-entry.js   detalhe → anexos → QR → SEFAZ → regras
    validate-batch.js   vários lançamentos com concorrência limitada
    check-inspections.js situação das inspeções de todas as casas
    collect-evidence.js mostra e fotografa cada casa
    open-inspections.js filtra a casa escolhida na tela de inspeções
    list-prayer-houses.js só as casas de oração entre os estabelecimentos
    ensure-started.js   passa a verificação pendente para Em andamento
    check-findings.js   localiza as verificações e marca o que já foi lançado
    run-findings.js     preenche um apontamento por vez no siga-front
  content/init.js     monta o painel e liga os botões aos casos de uso
  ui/                 interface
    panel.js            painel lateral e visualizador da nota (renderização e eventos)
    state.js            estado do painel e transições (funções puras)
    styles.js           CSS do painel (tokens --sv-*) e do destaque da grade
    icons.js            ícones SVG
    siga-grid.js        destaque das linhas na grade do SIGA
    inspections-panel.js painel Verificar inspeções
    minimize.js         minimizar os painéis
    findings-panel.js   painel Lançar apontamentos
    finding-card.js     cartão ao lado do formulário no siga-front
  background/         service worker
    index.js            roteador de mensagens e clique no ícone
    fetch.js            busca de URLs (SEFAZ e Azure Blob)
    sefaz-queue.js      uma consulta por vez, com intervalo
    sefaz-block.js      pausa depois de bloqueio
    firewall.js         reconhece bloqueio e desafio do firewall
  entries/            pontos de entrada do build: content.js, front.js (siga-front) e bridge.js (ponte no contexto da página)
icons/
tests/                testes (Vitest + jsdom) por camada, helpers e fixtures
scripts/build.js      empacota com esbuild e monta a extensão em dist/
dist/                 extensão pronta para o Chrome (gerada, fora do git)
.github/workflows     CI
package.json          dependências e scripts de desenvolvimento
eslint.config.js, .prettierrc.json, vitest.config.js, tsconfig.json  lint, formatação, testes e tipos
```

## Roadmap

Veja o [ROADMAP.md](ROADMAP.md).

## Histórico de versões

Veja o [CHANGELOG.md](CHANGELOG.md).
