# Novidades

O que entrou em cada versão do Dissero. Cada versão tem a sua seção aqui, e o texto dela vira as notas da
[release no GitHub](https://github.com/lexoperandi/disserohub/releases) (`npm run release`), que o Dissero abre em
**Configurações › Sobre › Ver o que mudou**.

O formato segue o [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/), e os números seguem o
[versionamento semântico](https://semver.org/lang/pt-BR/): correção sobe o último número (0.2.**1**), novidade sobe o
do meio (0.**3**.0).

## [Não lançado]

## [1.0.11] - 2026-12-16

- Nos detalhes do agente principal do Claude Code, **Contexto** mostra quantos tokens a conversa ocupa agora. Quando o Claude Code informa o limite da sessão, o cartão também mostra uma barra. Ela fica âmbar acima de 60% e vermelha acima de 85%. Para ocultar os dois indicadores, desative **Configurações → Escritório → Contexto usado**.
- A lista, a busca, os detalhes e as etiquetas do escritório passam a reconhecer o perfil do Codex. A dica ao passar o mouse mantém o nome do personagem. Se o Codex omitir o perfil principal, uma declaração explícita nas instruções do turno pode identificá-lo.
- O leitor reutiliza os registros locais e o comando opcional da linha de status do Claude Code. A atualização não inicia serviços adicionais.
- Integração seletiva do [Habblaud 1.0.11](https://github.com/marmottajr/habblaud/releases/tag/v1.0.11), com contribuições de @roblesleo e @saulotarsobc.

## [1.0.10] - 2026-12-15

- Em Configurações → Aparência → Salas de projeto, escolha entre salas abertas ou com divisórias de vidro. A nova opção organiza as seis mesas em três duplas e mantém as áreas comuns.
- O seletor de pastas reúne caminhos equivalentes do Windows e do WSL e mostra o caminho da sessão mais recente. O modo direto usa o caminho montado para abrir o projeto pelo WSL.
- Um Codex iniciado pelo Claude Code pode aparecer na sala de quem o iniciou, mesmo trabalhando em outra pasta. Quem já usa o hook do Codex deve atualizá-lo com `npm run codex:install` para receber esse vínculo.
- A atualização não cria processos adicionais para consultar cotas do Codex. O cartão mostra a última leitura disponível nos arquivos da sessão.
- O manifesto de integridade passa a produzir o mesmo resultado em cópias Git isoladas e clones com as quebras de linha definidas pelo projeto.
- Integração seletiva do Habblaud 1.0.9 e 1.0.10, com contribuições de @edu-lara e @gabrielphdc.

## [1.0.8.1] - 2026-12-12

- O instalador nativo agora aceita versões oficiais com três números e revisões do DisseroHub com quatro. A instalação continua restrita à última versão estável publicada em `lexoperandi/disserohub`.
- Esta revisão inclui as [melhorias da 1.0.8](https://github.com/lexoperandi/disserohub/releases/tag/v1.0.8). Instalações que consultam o endereço antigo do repositório precisam de migração administrada para voltar a receber atualizações.

## [1.0.8] - 2026-12-12

- Marque sessões com uma estrela no Histórico ou nos detalhes de agentes e salas. As favoritas ficam no alto da lista enquanto a sessão estiver no histórico recente.
- Feche o aviso de escritório vazio com o botão ×. Ele reaparece quando o escritório volta a ficar vazio.
- Uma conversa reaberta recupera a aparência do personagem. O papel do subagente do Codex é atualizado quando chega o registro da sessão.
- Servidores de desenvolvimento em segundo plano continuam visíveis sem deixar o agente esperando. Os caches de ilustrações e arquivos de entrega reaproveitam melhor as entradas.
- Textos de atividade, tarefas, mensagens e resumos de aprovação passam pelo mascaramento de dados sensíveis antes de serem encurtados.
- O instalador do Codex trata caminhos do Windows e preserva a posição dos hooks de outros aplicativos. O hook passa a conferir uma prova local antes de aceitar decisões do escritório. Em Docker, gere novamente as montagens com `npm run docker:up` ao atualizar.
- O servidor verifica a porta e a origem das requisições de alteração. Uma lista ilegível de sessões remotas encerradas exige novo login. Uma falha ao avisar sobre uma versão nova deixa a consulta funcionar.
- Integração seletiva das versões 1.0.4 a 1.0.8 do Habblaud. A base técnica permanece em 0.11.0 e o canal de atualização continua em `lexoperandi/disserohub`.

## [1.0.3.12] - 2026-11-18

- Guias de instalação nativa e Docker aceitam as revisões públicas de quatro números e conferem a tag pela versão pública, preservando a versão npm de três números.

## [1.0.3.11] - 2026-11-04

- Removida da seção Sobre a explicação técnica da numeração e da base do Habblaud. A versão do Dissero, a verificação de atualizações e o instalador continuam disponíveis.
- Documentação de versionamento ajustada para refletir o conteúdo atual da interface.
- Cenários de navegador do ritmo de uso usam um horário fixo, evitando que o teste do limite diário atravesse a meia-noite e falhe conforme a hora de execução.

## [1.0.3.10] - 2026-11-04

### Central de trabalho

- Visão dos projetos, fila de itens que precisam de atenção, modelos de tarefa e diagnóstico das integrações, preservando o escritório e os painéis existentes.
- Tarefas persistentes por projeto, com responsável, prioridade, situação, critérios de aceite e dependências. As tarefas e suas salas permanecem disponíveis após encerrar sessões ou reiniciar o Dissero.
- Revisão de entregas com aprovação, pedido de ajustes e histórico. A conclusão exige conferir os critérios de aceite e concluir as dependências; a revisão não envia comandos aos agentes.
- Proteção contra alterações simultâneas em duas abas, gravação atômica e preservação dos rascunhos durante interrupções da conexão.

### Ritmo de uso

- Correção da contagem quando amostras de atividade vencem e alinhamento do limite de inatividade com o monitor Windows, mantendo separados os tempos pessoal e dos agentes.
- O alerta de limite diário aparece mesmo quando também há um lembrete de pausa pendente.
- Uma aba em primeiro plano deixa de consumir o aviso do sistema sem emiti-lo. Notificações também consideram a janela sem foco, com deduplicação entre abas.
- Ativação das notificações pelo painel, com orientação sobre a permissão do navegador e a necessidade de manter a página aberta. Demonstração, reprodução e desconexão não exibem avisos pessoais.

### Compatibilidade e validação

- Correções para caminhos e links de entregas no Windows, preservando a proteção de diretórios e arquivos.
- Testes com caminhos e permissões adequados ao sistema, portas aceitas pelo Fetch e prazos que distinguem a inicialização dos processos da espera funcional dos hooks.
- Execução dos testes no Windows com dois workers de threads e isolamento mantido; comparações de pixels e transcrições mais eficientes.
- Validação local com 1.643 testes aprovados, 18 testes condicionais ignorados e 30 cenários de navegador, além de checagem de tipos e build.

## [1.0.3.9] - 2026-10-26

### Projetos e início de tarefas

- Salas cadastradas manualmente permanecem no escritório quando agentes de outras salas encerram suas sessões.
- Cada sala oferece Nova tarefa com a pasta preenchida; a disponibilidade segue as permissões de criação de sessões da instalação.
- O cadastro pode ser retirado do escritório sem apagar a pasta nem encerrar agentes em atividade.
- O formulário de tarefa permanece dentro da tela quando aberto pela lista de salas.

### Vida no escritório

- Destinos variados e permanências mais longas para visitantes e equipe de apoio, com troca de visitantes após saída e intervalo de retorno.
- Equipe de apoio visita locais livres próximos de agentes em atividade, com intervalos entre visitas e preservação das mesas de trabalho.
- Rótulos mostram o nome e a função dos personagens, sem o complemento ambiente.

## [1.0.3.8] - 2026-10-25

### Ritmo de uso

- Novo botão ao lado de Meu dia com tempos separados de interação pessoal e atividade dos agentes, por dia, semana e mês.
- Ícone de coração com pausa, modal centralizado e histórico diário com linhas identificadas para você e os agentes.
- Padrões de lembrete após 120 minutos, pausa de 15 minutos e limite pessoal diário de oito horas.
- Bloco contínuo, maior bloco, pausas registradas e limite diário, com lembretes configuráveis, pausa temporizada e opção de adiar.
- Observação local de aplicativos de IA compatíveis em foco no Windows, sem capturar conteúdo digitado, títulos de janela ou URLs.
- Histórico com cobertura explícita, sem preenchimento retroativo, protegido no acesso local; aviso para falhas de persistência.

## [1.0.3.4] - 2026-10-24

### Atualização pelo próprio Dissero

- **Configurações → Sobre → Atualizar para v…** baixa e instala a versão estável mais recente do DisseroHub no serviço nativo Windows gerenciado. O painel mostra download, dependências, compilação e reinício, e recarrega após confirmar a nova versão.
- A instalação é preparada em uma pasta separada. Os dados e as sessões externas do Claude e Codex permanecem preservados. Terminais abertos no próprio Dissero precisam ser encerrados antes da atualização.
- Se a nova versão não iniciar corretamente, o serviço volta à instalação anterior. A recuperação também cobre interrupção do instalador durante a troca.
- A instalação exige a página local, a versão exata exibida e uma release oficial compatível. Execuções de desenvolvimento, Docker e serviços sem o launcher informam que a instalação automática não está disponível.

## [1.0.3.3] - 2026-10-23

### Adicionado

- Vida no escritório: uma recepcionista e três pessoas circulam pelas áreas comuns de segunda a sexta, das 8h às 18h no horário do aparelho. A opção pode ser desligada nas configurações e respeita redução de movimento. Essa população é independente das sessões, não faz chamadas de IA e não altera contadores, feed ou histórico dos agentes.

### Corrigido

- Subagentes concluídos não reaparecem apenas porque um lock antigo foi reencontrado, o histórico foi relido ou chegaram resultados e eventos de compactação atrasados. Uma tarefa nova continua permitindo retomada imediata.
- Sessões e tarefas encerradas, paradas ou interrompidas não voltam ao estado de trabalho por eventos atrasados. Chamadas, perguntas e aprovações abandonadas não contaminam a próxima execução.
- Comandos ainda em execução impedem a retirada por silêncio ou ociosidade. Os hooks acompanham cada chamada por ID, e concluir uma preserva outras chamadas pendentes.
- Trabalho novo pode interromper a caminhada de saída antes da entrada no elevador. A recuperação após ausência temporária do snapshot e a troca de sessão preservam o personagem quando a saída ainda é reversível.
- Snapshots antigos sucessivos não cancelam uma saída válida, e subagentes antigos não entram quando o snapshot atual informa que o principal terminou. Saída forçada e salas ocultas continuam sendo respeitadas.

### Compatibilidade

- Mantidos a base técnica Habblaud 0.11.0 com as integrações já publicadas, o prazo normal de descanso dos principais e o canal de atualização exclusivo do DisseroHub. O plugin hospedado do Dissero mantém sua distribuição independente.

## [1.0.3.2] - 2026-10-17

### Adicionado

- Canal local MCP `dissero-perguntas` para perguntas com resposta direta no cartão do agente. A resposta conclui a própria chamada que está aguardando, sem fila de mensagens. Inclui alternativas, texto livre, cancelamento, prazo e vínculo à sessão original.
- Instalador dedicado para Codex e Claude Code, preservando outras integrações e sessões em execução. O cliente precisa carregar o novo MCP para oferecer `ask_user` ao agente.

### Compatibilidade

- Perguntas feitas com a nova ferramenta usam o canal direto. Cartões nativos já abertos no aplicativo continuam no cliente de origem; não são considerados respondidos pelo novo canal.
- Para habilitar o canal, execute `npm run questions:install -- --provider both --port 4748` e recarregue os MCPs ou abra uma nova sessão no cliente. Ajuste a porta para a instalação local.

## [1.0.3.1] - 2026-10-17

### Corrigido

- Perguntas do Codex continuam visíveis no painel, mas o formulário que enviava respostas pela fila comum foi retirado: esse envio deixava o cartão original aberto e podia atrasar a resposta até o fim da tarefa. O servidor também recusa esse caminho em páginas antigas ainda abertas. As respostas diretas do Claude pelo plugin de permissões continuam disponíveis.

### Alterado

- Correções próprias passam a usar um quarto número: 1.0.3.1, 1.0.3.2 e assim por diante, mantendo 1.0.3 como referência oficial revisada. O verificador compara revisões numericamente e reconhece a próxima versão oficial como mais recente.

### Limites conhecidos

- A resposta imediata ao cartão original do Codex pelo Dissero continua pendente de uma integração com o cliente. O canal de mensagens comuns continua sendo uma fila e não resolve esse cartão.
- Instalações anteriores à 1.0.3.1 precisam receber esta primeira revisão pelo procedimento administrado/manual, pois o verificador antigo reconhece somente três números. A partir desta versão, o verificador reconhece as próximas revisões normalmente.

## [1.0.3] - 2026-10-16

### Alterado

- A numeração do DisseroHub passa a acompanhar a release oficial do Habblaud revisada, começando pela 1.0.3. A versão 0.11.3 já publicada permanece no histórico.
- A seção Sobre distingue a referência de numeração revisada (1.0.3) da base técnica efetiva (0.11.0 com backports e customizações). A mudança de número não representa uma incorporação integral do motor 1.0.3.
- O publicador verifica o alinhamento entre a versão da distribuição, a referência oficial revisada e os metadados da base técnica antes de publicar.

### Compatibilidade

- Avaliada a release oficial 1.0.3, commit `faa1a012b5fbf632c66dc6801c5383e53a542406`. Sua correção trata do retorno da cidade do World ao escritório ao abrir pedidos e avisos; esse fluxo não existe no DisseroHub e não exige backport.
- As melhorias e as ressalvas da 0.11.3 são preservadas. O World continua fora desta distribuição, e as atualizações continuam sendo disponibilizadas somente pelo DisseroHub.

## [0.11.3] - 2026-10-16

### Adicionado

- Respostas a perguntas assíncronas do Codex no painel do agente, com alternativas, texto livre e acompanhamento do envio. O formulário permanece vinculado à pergunta original e evita duplicar respostas em uma nova tentativa. Perguntas bloqueantes continuam sendo respondidas no cliente de origem; o aceite da fila não é confirmação de consumo pelo agente.
- Prompts de primeira instalação para Windows, macOS e Linux, com Node.js/npm como método padrão e Docker opcional. Incluem diagnóstico e política provisória de capacidade da máquina. A integração automática com o plugin jurídico permanece desativada e a homologação de instalações limpas continua pendente.

### Melhorado

- Salas de projetos com quatro composições diferentes, preservando as estações de trabalho e a circulação.
- Sala temporária com canto de leitura, sofá, poltronas, mesa baixa, estante e iluminação, sem registrar estações para agentes.

### Corrigido

- Móveis altos afastados do vão das portas e poltronas da convivência alinhadas com espaço até a mesa.
- A alternativa de cópia em janelas modais usa um campo auxiliar dentro da janela aberta e devolve o foco ao controle de origem, inclusive quando a operação é recusada. Correção pontual do Habblaud incorporada sem adicionar o World.

### Validação e distribuição

- A API moderna de cópia foi conferida com texto sintético. No fallback legado, foram verificados seleção, evento de cópia, foco e limpeza; a confirmação do conteúdo final no clipboard de um navegador convencional permanece pendente.
- O canal de atualização continua exclusivo do DisseroHub. O Habblaud World e o plugin jurídico hospedado não fazem parte desta atualização.

## [0.11.2] - 2026-10-14

### Corrigido

- A consulta de versões pode usar uma sessão local já existente do GitHub CLI quando a cota anônima do GitHub se esgota. A alternativa é limitada às releases públicas do DisseroHub; não instala o CLI, não distribui tokens e preserva o erro original se não houver uma sessão disponível.

### Atualização

Instale somente esta release do DisseroHub, preservando dados e customizações conforme o README. O botão **Verificar agora** continua sendo apenas uma consulta, e o plugin hospedado do Dissero mantém sua distribuição independente.

## [0.11.1] - 2026-10-14

Primeira distribuição pública do DisseroHub, baseada no Habblaud v0.11.0. Os registros das versões anteriores abaixo pertencem ao projeto original.

### Adicionado

- Identidade visual do Dissero, interface em português, escritório jurídico e áreas comuns refinadas.
- Painéis adaptáveis, filtros de atividade, navegação e registro de projetos, enquadramento persistente e melhorias de legibilidade.
- Integrações locais com Claude Code e Codex, inventário de subagentes, perguntas e preservação da presença após ociosidade.
- Canal próprio de versões: a consulta de atualizações usa somente `brunoflma/disserohub`. A publicação exige CI aprovada no commit exato e recusa a origem do Habblaud.

### Atualização

O botão **Verificar agora** apenas consulta as versões do DisseroHub. A atualização é administrada: preserve os dados locais e qualquer alteração de código, selecione a tag desta release e siga o README. Nunca substitua esta instalação pelo pacote oficial do Habblaud. O plugin hospedado do Dissero possui distribuição independente.

## [0.11.0] - 2026-10-13

Para atualizar: `git pull` e `npm run docker:up` (ele também atualiza o mod do Habblaud nas contas). O acesso pelo
celular é opcional e fica desligado até você rodar `npm run remote:setup`; o passo a passo está no README, em
"Celular com login e HTTPS". O Novo agente precisa de `HABBLAUD_PTY=1` no `.env`.

### Adicionado

- **Celular com login e HTTPS (opcional, desligado até configurar):** `npm run remote:setup` pergunta usuário, senha
  (guardada só como hash scrypt no `.env`), um nome para o endereço (`https://<nome>.local`) e, se quiser, um endereço
  próprio (ex.: `meuclaude.home`). Ele cria uma CA local e o certificado do servidor e deixa o anúncio do
  `<nome>.local` rodando como serviço. O celular entra numa **segunda porta** (443 se estiver livre, senão 4748), que
  só é publicada depois do setup: toda requisição nela exige login, e por padrão o celular **aprova e recusa pedidos
  de permissão**; mensagens, terminal (com as **Entregas**: o que cada agente terminou, com resumo e anexos) e o
  Novo agente só com `HABBLAUD_REMOTE_ALLOW`. A porta 4747 continua só no computador e sem login. **Configurações ›
  Acesso pelo celular › Sair** encerra o login daquele aparelho (uma cópia do cookie também deixa de valer). Contribuição de
  @jasminaladdn (#96).
- **Novo agente (botão + na barra do topo, opt-in com `HABBLAUD_PTY=1`):** começa uma sessão do Claude Code em
  segundo plano no computador (`claude --bg`), na pasta escolhida (os projetos recentes vêm sugeridos), com o pedido
  escrito e anexos; ela aparece no escritório e recebe mensagens e permissões pelo Habblaud. Numa pasta que o Claude
  Code ainda não conhece, abre a tela de sessão nova do app do Claude preenchida. No Docker, quem começa é o auxiliar
  do host (`npm run codex:bridge`, que agora roda também sem o Codex). Pelo celular, também precisa de `spawn` em
  `HABBLAUD_REMOTE_ALLOW`.
- **Ditado** no Novo agente e na caixa de mensagem: o navegador grava e o **Whisper local** transcreve (`whisper-cli`
  + `ffmpeg` + um modelo multilíngue); a voz não sai do computador. Sem eles, o botão não aparece.
- **Espera de até 24 h pelo escritório:** `HABBLAUD_PERMISSION_TIMEOUT` aceita até 86400 s (antes 1800, e o plugin
  cortava em 330 s). O padrão continua 5 min. Numa espera longa, sem nenhuma página que responda por 5 min (e sem o
  celular com login configurado para responder), o pedido volta ao terminal.
- **Mensagens para sessões do app desktop do Claude:** o plugin `habblaud-mensagens` também pergunta ao Habblaud nas
  sessões com `CLAUDE_CODE_ENTRYPOINT=claude-desktop` (antes só nas que tinham terminal na tela).
- Pedido esperando sem botões no escritório (o hook já devolveu ao terminal, ou a sessão abriu sem o plugin): o
  rodapé do terminal diz para responder no Claude Code (ou no Codex).

### Segurança

- Na porta remota, quem separa "do próprio computador" de "da rede" é a porta em que a conexão chegou, nunca o
  cabeçalho Host. As rotas dos hooks, dos plugins e do auxiliar do host, o terminal interativo, o editor de
  personagem e renomear salas nunca valem por ela, nem com login.
- A CA local só assina `localhost`, nomes `.local`, o endereço próprio e IPs de rede privada (`nameConstraints`
  crítico): mesmo com a chave vazada, um certificado para outro site é recusado. A chave nunca vai para o container.
- Sessão em cookie `HttpOnly`, `SameSite=Strict` e `Secure`, assinado com HMAC (trocar a senha derruba todas). Uma
  conferência de senha por vez, contada antes do scrypt; depois de 5 senhas erradas seguidas, cada tentativa espera
  de 1 s a 5 min.
- No Docker, o auxiliar do host só lê arquivos de entrega de pastas de projeto conhecidas (as que o Claude Code tem em
  `<conta>/projects`), da pasta temporária e dos anexos, e nada com cara de segredo. Arquivos e ditado usam rodadas
  com espera (o servidor só responde quando chega trabalho), em vez de perguntar a cada meio segundo.

### Corrigido

- Celular: tocar num campo de texto não dá mais zoom (o Safari do iPhone amplia campos com letra menor que 16 px).
- No timelapse, os avisos do canto ficam acima da barra de reprodução, em vez de cobrir a linha do tempo e os botões.
- Com muitas contas ou a janela estreita, os cartões de uso vão para uma segunda linha da barra superior, em vez de
  cobrir os botões da direita (zoom, Meu dia, Configurações, Ajuda).
- No celular (até 480 px), a barra superior não corta mais o logo e o botão do painel lateral: os
  contadores descem para a linha dos cartões de uso.
- "Meu dia" no celular: o seletor Demonstração | Dados reais não sai mais da tela (em francês, nem a 390 px).
- Dois pedidos de permissão do mesmo agente no mesmo instante: o detalhe do mais novo não diz mais que há outro
  pedido esperando atrás dele.
- "Meu dia": o limite de 1.000 esperas por dia vale também quando todas estão abertas (antes a lista e o arquivo do
  dia cresciam sem teto).
- Um arquivo de conversa reescrito no mesmo lugar (em vez de só crescer) volta a ser lido do começo; antes o
  conteúdo novo era ignorado ou lido a partir do meio.

## [0.10.0] - 2026-10-13

Para atualizar: `git pull` e `npm run docker:up`. A interface segue o idioma do navegador (ou Configurações › Idioma).
Os textos que o servidor monta continuam em português; para outro idioma, defina `HABBLAUD_LANG` (`en`, `es` ou `fr`)
no `.env` antes do `docker:up`. Em outubro, o tema automático já deixa o escritório no clima de Halloween; para o
visual de sempre, escolha **Nenhum** em Configurações › Aparência.

### Adicionado

- **Temas do escritório** em Configurações › Aparência: decoração em pixel art (árvores com presentes, guirlandas e
  neve nas janelas no Natal; abóboras, fantasmas, teias e morcegos no Halloween), luzes, tapetes e acessórios nos
  personagens. **Automático**, o padrão, segue o calendário: Halloween de 1º a 31 de outubro e Natal de 1º de
  novembro a 26 de dezembro (no resto do ano, o visual de sempre). **Nenhum** deixa o visual de sempre o ano todo, e
  **Natal** e **Halloween** fixam um tema. A escolha fica salva no navegador.
- **Interface em inglês, espanhol e francês.** Os textos passam por `tr()` (`shared/i18n.ts`), com o português como
  língua de origem: um texto sem tradução continua em PT. A interface segue o navegador e pode ser fixada em
  **Configurações › Idioma**. Os textos montados pelo servidor (atividades, avisos, terminal, logs e scripts de
  instalação) seguem `HABBLAUD_LANG` (`pt-BR`, `en`, `es` ou `fr`) e, sem ele, o idioma do sistema, menos o inglês
  (muita máquina e todo container vêm em inglês por padrão): para o servidor em inglês, `HABBLAUD_LANG=en`.
  `npm run i18n:check` lista os textos ainda sem tradução. O francês veio da comunidade (#67).
- **README em inglês**, com versões em português (`README.pt-BR.md`), espanhol e francês, e a linha de idiomas no
  topo de cada um.

## [0.9.0] - 2026-10-13

Para atualizar: `git pull` e `npm run docker:up`. O terminal interativo vem desligado e só funciona fora do Docker:
`npm install`, `npm run build` e `HABBLAUD_PTY=1 npm start` (leia antes o aviso em "Privacidade e segurança" no
README).

### Adicionado

- **Terminal interativo (opt-in, `HABBLAUD_PTY=1`):** o Claude Code de verdade numa janela do escritório, com abas para
  os agentes do mesmo projeto. **Nova sessão** abre um Claude Code na pasta da sala; **Assumir daqui** encerra a sessão
  aberta noutro terminal e continua a mesma conversa aqui (`claude --resume`); **Encerrar** e o X das abas fecham a
  sessão, aqui ou noutro terminal. Só para sessões do Claude Code (nem Codex nem demo). Antes de encerrar um processo de
  fora, o Habblaud confere que o PID ainda é aquele Claude Code. Usa `node-pty` e `@xterm/headless` (dependências
  opcionais); a tela volta inteira ao reconectar ou trocar de aba, com os modos que o Claude ligou. Ao iniciar, abre
  um terminal de teste: se o `node-pty` ou o `claude` não funcionarem, o recurso fica desligado, com o motivo no log
  (no macOS, antes ele corrige a permissão de execução que falta no `spawn-helper` do `node-pty` 1.1.0).
- **Abas e atalho do terminal:** a janela de terminal ganhou abas com os agentes principais do mesmo projeto (com o
  começo do que cada um faz), e a lista lateral, um atalho ao lado de cada agente que abre o terminal dele. Com um
  terminal aberto, clicar noutro agente da lista troca a janela para o dele. Valem também para o terminal ao vivo, com
  o interativo desligado.

### Corrigido

- Mensagem mandada pelo escritório não vai mais para a conversa errada: se o agente trocar de conversa (`/clear`,
  `/resume` ou outro thread no Codex) antes de buscá-la, ela falha com o motivo em vez de entrar na conversa nova.
- As tarefas antigas e seus estados são preservados ao recuperar sessões com histórico longo que ganharam novas tarefas.
- O detalhe da atividade não mostra mais o segredo de webhooks (Slack, Discord e Telegram) nem de tokens `npm_` e
  `hf_` colados num comando.
- Mensagens ao Codex no Docker agora são entregues uma por vez por sessão e confirmadas individualmente, reduzindo
  falhas prematuras e reenvios duplicados.
- Listas de tarefas malformadas do Claude Code não interrompem a leitura; o escritório preserva as demais atividades
  do mesmo lote, inclusive nos subagentes.
- Uma imagem do Codex gravada no Windows (disco `C:` ou pasta de rede `\\servidor\...`) aparecia com o caminho
  errado na atividade e no terminal (`/C:/...`, ou a pasta sem o servidor). Agora o caminho é o do arquivo de origem.
- Salvar um personagem ou voltar ao sorteio não fecha mais outra edição aberta enquanto a resposta chega, nem mostra
  nela um erro da edição anterior.
- Uma linha enorme numa conversa, ou uma linha que nunca fechava, ficava inteira na memória e a leitura
  ia ficando mais lenta. Uma linha acima de 8 MB agora é ignorada, e o Habblaud segue na linha seguinte.
- Sessões do Codex revertidas passam a mostrar o turno atual no escritório e no terminal, mesmo quando o arquivo da
  conversa anterior continua no disco.
- No timelapse, a linha do tempo do agente deixa de mostrar o que aconteceu depois do momento reproduzido quando se
  volta no tempo. Uma resposta de histórico que ainda estava a caminho também não entra durante o replay.
- No timelapse, os tempos dos painéis acompanham a reprodução e ficam parados ao pausar, junto com o escritório e o
  selo do replay.
- O feed pausado guarda só os 50 eventos mais recentes e libera os dados de sessões antigas, mantendo a contagem de
  novidades.
- No timelapse, as setas no controle de velocidade passam a trocar a velocidade, em vez de mover a câmera do escritório.
- O escritório evita conexões ao vivo duplicadas e libera os recursos de rede e fontes ao ser fechado.
- `usage:install`, `hooks:install`, `mod:install` e `codex:install` param quando o arquivo de configuração muda
  no meio da instalação, em vez de apagar essa edição (ela também sumia do backup). Rode o comando de novo; o
  backup passa a ser o arquivo que foi substituído.

## [0.8.0] - 2026-10-09

Para atualizar: `git pull` e `npm run docker:up`. Renomear salas e editar o personagem funcionam só pelo próprio
computador (a mesma trava do terminal). Os nomes das salas ficam em `rooms.json` e os personagens em `names.json`, na
pasta de dados do Habblaud; voltar para a 0.7 faz os personagens escolhidos sumirem na primeira gravação.

### Adicionado

- A lista lateral e a dica do personagem mostram o título da sessão (nos subagentes, a tarefa) embaixo do nome. Na
  lista, o agente principal parado há 1 minuto ou mais mostra **ocioso 12 min** no lugar de "Principal"; na dica, o
  estado vem com há quanto tempo ele está assim (**há 12 min**).
- **Janelas móveis:** o terminal e a gaveta do agente se soltam do lugar arrastando pela barra, mudam de tamanho por
  qualquer borda ou quina e voltam ao lugar com um duplo clique na barra. O terminal ganha o botão **Expandir na tela
  toda**. Posição e tamanho ficam guardados no navegador; em tela estreita tudo continua fixo. Solta, a gaveta deixa de
  reservar a lateral do escritório.
- **Reordenar a lista lateral:** arrastar a linha de um agente principal muda a ordem dos agentes da sala, e arrastar
  o cabeçalho de uma sala muda a ordem das salas (no prédio elas ficam onde estão). A ordem fica guardada no
  navegador; a dos agentes vai pela sessão do Claude Code e sobrevive a retomar a sessão.
- **Renomear sala:** botão direito numa sala (na lista lateral ou no escritório) abre um campo para dar outro nome a
  ela; vazio volta ao nome da pasta. O nome fica no servidor (`rooms.json`, na pasta de dados do Habblaud), por pasta:
  vale em qualquer navegador e sobrevive a reinícios. Na gaveta da sala, um lápis ao lado do nome abre o mesmo campo.
  Só pelo próprio computador; as salas de demonstração não mudam.
- **Editar o personagem de um projeto.** Nos detalhes do agente principal, o lápis ao lado do nome abre um editor
  com o nome, **Sortear** e as peças (pele, cabelo, barba, olhos, roupa, sapatos e acessório), com prévia. A escolha
  vale para o projeto: a próxima sessão na mesma sala chega com o mesmo personagem, e **Voltar ao sorteio** desfaz.
  Só funciona pelo próprio computador, como o terminal.

### Alterado

- A linha do tempo do agente mostra os 15 itens mais recentes, com **Mostrar mais** (mais 15 a cada clique, até
  os 200 guardados) e **Mostrar menos** (volta aos 15). Antes eram 80 de uma vez.

### Corrigido

- No Windows, as mensagens ao Codex procuravam `codex` no PATH e achavam o script que o npm instala ao lado do
  executável: o Habblaud dizia que as mensagens estavam ligadas, mas cada entrega falhava, porque o script não roda
  sem shell. Agora a busca é pelo `codex.exe`. Com o Codex instalado só pelo npm, aponte `HABBLAUD_CODEX_BIN` para um
  `codex.exe`.
- No Windows, o comando de statusline que já existia antes do `npm run usage:install` (o Habblaud o guarda e
  continua rodando) era executado pelo `cmd.exe`, e o que funcionava no Claude Code (aspas simples, variáveis, pipes)
  quebrava. Agora ele roda no Git Bash, como no Claude Code: o de `CLAUDE_CODE_GIT_BASH_PATH` ou o da instalação do
  Git. Sem o Git Bash, continua no `cmd.exe`.
- No Windows, os instaladores (`usage:install`, `hooks:install`, `codex:install` e `mod:install`) mostravam os
  caminhos da pasta do usuário por inteiro (`C:\Users\...`) em vez de `~/...`.
- A suíte de testes (`npm test`) passa no Windows: os testes que supunham caminhos, shell ou permissões do Linux e do
  macOS agora valem nos três sistemas, e os poucos que dependem de algo que o Windows não tem são pulados nele.

## [0.7.0] - 2026-10-09

Para atualizar: `git pull` e `npm run docker:up` (o Codex aparece sozinho, se houver uma pasta `~/.codex`). Para ver o
Codex ao vivo e aprovar pelo escritório: `npm run codex:install` e aprove os hooks do Habblaud em `/hooks` no Codex
(reinicie o Codex antes, se ele estava aberto). Com o Habblaud no Docker, para mandar mensagens ao Codex deixe
`npm run codex:bridge` rodando no Mac.

### Adicionado

- **Codex no escritório.** As sessões do Codex da OpenAI (a CLI `codex` e o app) entram no escritório como as do
  Claude Code: cada projeto é uma sala (a mesma do Claude Code, quando os dois estão no mesmo projeto), cada sessão um
  personagem com o selo **CODEX**, com atividade, subagentes, terminal, histórico, uso de 5 horas e semanal (com a
  idade dos números e "sem cota" quando acabam os créditos) e o Meu dia (só tokens: o Codex não informa custo). Sem
  instalar nada, o Habblaud lê os arquivos do Codex (`~/.codex`, `CODEX_HOME` ou `~/.codex*`; `HABBLAUD_CODEX_DIRS`
  escolhe as pastas e `HABBLAUD_CODEX=0` desliga). Uma sessão entra com a primeira mensagem, que é quando o Codex diz
  a pasta do projeto (uma CLI aberta e ainda sem conversa não aparece). No Docker, só `sessions/`,
  `archived_sessions/` e `thread-writer-locks/` são montadas, somente leitura.
- **Codex ao vivo e aprovar pelo escritório:** `npm run codex:install` acrescenta os hooks do Habblaud no
  `~/.codex/hooks.json` (com backup; os hooks de outros apps ficam no mesmo lugar) e, depois de aprová-los em `/hooks`
  no Codex, a atividade é a de agora (e não só quando cada passo termina) e os pedidos de aprovação esperam a sua resposta no
  escritório por até 25 s (`-- --espera <s>`) antes de irem ao terminal. `codex:status` confere e `codex:uninstall`
  tira.
- **Mensagens ao Codex** pela mesma caixa **Mandar mensagem**, via `codex queue` (entram quando a sessão termina o que
  está fazendo). No Docker, deixe `npm run codex:bridge` rodando no Mac.

### Alterado

- Uma pasta do Codex nunca vira conta do Claude Code, nem listada em `HABBLAUD_CLAUDE_DIRS` ou `CLAUDE_CONFIG_DIR`; o
  servidor e o `docker:up` avisam.
- Com quatro contas ou mais, os cartões de uso do topo ficam mais estreitos e os botões de zoom somem até 1700 px de
  largura, para não invadir os botões da direita.

## [0.6.0] - 2026-10-09

Para atualizar: `git pull`, `npm run docker:up` e `npm run mod:install` (traz o plugin de permissões novo e o de
mensagens); nas sessões já abertas, `/reload-plugins`.

### Adicionado

- **Responder as perguntas do agente pelo escritório.** Quando o agente faz uma pergunta (`AskUserQuestion`), o cartão
  de perguntas mostra cada uma com as opções e as descrições: escolha uma (ou várias, quando a pergunta deixa),
  escreva a sua em "Outro" ou recuse. Como nas permissões, o diálogo continua no terminal e vale o que você responder
  primeiro; a tecla `P` e o contador "precisam de você" também levam às perguntas. Precisa do plugin
  `habblaud-permissoes` desta versão.
- **Mandar mensagens aos agentes pelo escritório.** Os detalhes de cada agente principal ganham a seção "Mandar
  mensagem": o texto entra na sessão como se você tivesse digitado no terminal dela (com o agente ocupado, entra
  quando ele terminar o turno), e a caixa mostra se a mensagem está na fila, foi entregue ou não. Vem de um plugin
  novo, `habblaud-mensagens` (Claude Code 2.1.287+), instalado pelo `npm run mod:install` (`-- --sem-mensagens` deixa
  de fora); o `npm run docker:up` não o instala sozinho, só avisa. Segue a trava do terminal (só acesso local) e
  `HABBLAUD_MENSAGENS=0` desliga. Leia o aviso em "Privacidade e segurança" no README: qualquer programa desta máquina
  consegue mandar mensagem às sessões que têm o plugin.

### Alterado

- **O terminal (tecla `T`) aceita digitação.** Deixou de ser "somente leitura": nos agentes principais, o rodapé
  virou a caixa de mensagem (`Enter` manda, `Shift+Enter` quebra a linha). Subagentes e sessões do histórico continuam
  só para ler.
- `npm run mod:install`, `mod:status` e `mod:uninstall` cuidam também do plugin `habblaud-mensagens`, e o
  `mod:status` diz se o Habblaud está com as mensagens ligadas.

## [0.5.0] - 2026-10-09

### Adicionado

- O cartão "Precisa de você" mostra as perguntas do `AskUserQuestion` completas, com as opções e as descrições
  (até 4 perguntas, com 6 opções cada). É só para ler: a resposta continua sendo dada no Claude Code.
- Verificação automática no GitHub (Actions): a cada push na `main` e a cada pull request, o projeto roda
  `typecheck`, testes e build no Node 22.12, a versão mínima que o `package.json` declara.

### Corrigido

- Quando um arquivo de transcript era apagado e outro, maior, era criado no lugar, o Habblaud podia não perceber a
  troca: alguns sistemas de arquivos reaproveitam o número (inode) do arquivo apagado, e só o inode era comparado.
  Agora também contam o momento de criação do arquivo (quando o sistema o informa) e o começo dele, e a leitura
  recomeça do início do arquivo novo.
- No Windows, com o Node 23 até o 24.19, o hook do plugin `habblaud-permissoes` caía ao sair (código 0xC0000409,
  um bug do Node: nodejs/node#56645) logo depois de receber a resposta do escritório. A decisão chegava antes da
  queda, mas sem decisão (como em "Responder no terminal") a sessão podia registrar um erro do hook. Agora o hook
  sai sem cair.
- O `npm install` alterava o `package-lock.json` (o do repositório estava desatualizado em relação ao
  `package.json`), e por isso o `git pull` da versão seguinte parava com "Your local changes … would be
  overwritten". Agora o arquivo fica igual. Quem já tem a alteração roda uma vez `git checkout -- package-lock.json`
  antes do `git pull`.
- No Windows, o mod não gravava o uso de 5 horas e semanal quando o `HOME` não estava definido (o normal fora do Git
  Bash): agora usa o `USERPROFILE`. E um `CLAUDE_CONFIG_DIR` com `\` (ex.: `C:\Users\voce\.claude-conta2`) virava um
  nome de arquivo inválido; agora dá a mesma conta, inclusive com o Habblaud no Docker.

## [0.4.0] - 2026-10-08

### Alterado

- **O CodeTown agora se chama Habblaud.** O nome muda em toda parte: interface, logotipo, placa da recepção, totem da
  entrada, prévia de link, repositório (`github.com/marmottajr/habblaud`), marketplace e plugins do Claude Code
  (`habblaud` e `habblaud-permissoes`, com o comando `/habblaud`), variáveis de ambiente (`HABBLAUD_*`), pasta de
  estado (`~/.habblaud`) e Docker (container e imagem `habblaud`, volume `habblaud-data`).
- Para quem vem do CodeTown: rode `npm run mod:install` uma vez (troca o marketplace e os plugins antigos pelos novos
  em cada conta) e `npm run docker:up` (tira o container antigo e copia os nomes, a linha do tempo e as estatísticas
  do volume `codetown_codetown-data` para o novo, sem apagar o antigo). A pasta `~/.codetown` e as preferências e
  moedinhas guardadas no navegador passam para os nomes novos sozinhas. As variáveis `CODETOWN_*` não valem mais:
  renomeie para `HABBLAUD_*` no `.env` (o servidor e o `docker:up` avisam). Detalhes no README, em
  "Vindo do CodeTown".

## [0.3.2] - 2026-10-08

### Corrigido

- Quando um terminal fechava e a sala dele era desmontada, ficava um jardim no meio do prédio, entre salas. Agora a
  sala mais distante se muda para a vaga: é montada lá, ainda apagada; o primeiro a chegar acende a luz e cada um
  volta para a mesma mesa. O endereço antigo apaga e é desmontado, e o prédio encolhe. Uma sala que abre ocupa a
  primeira vaga livre, e a carga inicial já vem sem buracos.
- Quem estava a caminho de algo que deixou de existir, como o bebedouro de uma coluna do corredor que sumiu quando o
  prédio encolheu, era teletransportado. Agora muda de plano e segue andando.

## [0.3.1] - 2026-10-08

### Corrigido

- Quem cochilava na mesa (ocioso há mais de 10 minutos) e levantava para uma roda, uma festa ou um passeio saía
  andando com o "zzz" na cabeça. Agora o "zzz" só aparece enquanto o personagem dorme.

## [0.3.0] - 2026-10-08

### Adicionado

- **Mod do Habblaud para o Claude Code** (2.1.287 ou mais novo): `npm run mod:install` instala, em cada conta, o
  marketplace desta pasta com o mod `habblaud` (uso de 5 horas e semanal ao vivo, uma linha no terminal quando outra
  sessão precisa de você e o comando `/habblaud`) e o plugin `habblaud-permissoes` (responder permissões pelo
  escritório; `-- --sem-permissoes` deixa de fora). `npm run mod:status` mostra o que cada conta tem e
  `npm run mod:uninstall` tira tudo. O `npm run docker:up` atualiza o mod de quem já instalou.

### Mudado

- O tap de statusline (`npm run usage:install`) e o hook de permissão (`npm run hooks:install`) viram o jeito antigo,
  para o Claude Code anterior ao 2.1.287. O `npm run mod:install` tira os dois da conta (com backup), porque o mod faz
  o mesmo. A interface e o README passam a ensinar o `npm run mod:install`.
- O script do hook de permissão mudou para `mod/habblaud-permissoes/hooks/permission-hook.mjs`. O caminho antigo
  (`scripts/permission-hook.mjs`) virou um atalho, então quem instalou o hook antes continua funcionando.
- Em Contas e uso, a origem dos números diz quando vêm do mod ("ao vivo (mod do Habblaud)").
- O leitor do uso ao vivo ignora um arquivo lido pela metade e fica com o último número bom, em vez de esconder a
  conta por um ciclo.

## [0.2.0] - 2026-10-08

Primeira versão publicada.

### Adicionado

- **Versão e atualizações:** a versão em uso aparece na barra superior e em Configurações › Sobre. A cada 6 horas o
  Habblaud confere as releases no GitHub; quando sai uma versão nova, aparece o selo **Nova versão**, com um aviso e o
  link do que mudou. `HABBLAUD_UPDATE_CHECK=0` desliga a consulta.
- **Meu dia** (tecla M): para onde foi o tempo dos agentes, quanto tempo esperaram você, tokens e custo, com 30 dias
  de histórico.
- **GitHub no escritório:** PR aberto ou mergeado e release publicada viram festa na sala; CI vermelho liga o alarme,
  até um CI verde.
- **Responder pelo escritório** (tecla P): com o hook instalado (`npm run hooks:install`), aprovar, recusar ou
  "sempre permitir" pedidos de permissão sem ir ao terminal. Só com acesso local.
- **Timelapse do dia** (tecla L): o escritório reproduz o dia em alta velocidade.
- **Terminal somente leitura** (tecla T): a conversa de cada agente, ao vivo, no estilo do Claude Code, com busca,
  filtro, botão de copiar e histórico das sessões dos últimos 7 dias. Só com acesso local.
- **Dia e noite** pela hora local e **sons** sintetizados no navegador (desligados por padrão).
- **Vida social:** quem está à toa se junta em rodas (TV, videogame, pingue-pongue, papo na copa, jokenpô valendo
  moedinhas), com personalidades, amizades e rivalidades.
- **Esperando o shell:** o agente que espera um comando longo fica na mesa com a ampulheta, e a espera vira uma gag.
- Forks de sessão aparecem no escritório.
- A página aberta se recarrega sozinha quando o servidor passa a servir outra versão.
- O container usa o fuso horário do computador.
- **O escritório:** cada projeto aberto no Claude Code vira uma sala e cada sessão, um personagem com nome próprio.
  Subagentes chegam, trabalham e entregam ao principal. Mostra as duas contas, com o uso de 5 horas e semanal de
  cada uma (tap de statusline), além de feed de atividade, avisos e modo demonstração. Roda no Node ou no Docker local.

[Não lançado]: https://github.com/lexoperandi/disserohub/compare/v1.0.3.11...HEAD
[1.0.3.11]: https://github.com/brunoflma/disserohub/releases/tag/v1.0.3.11
[1.0.3.10]: https://github.com/brunoflma/disserohub/releases/tag/v1.0.3.10
[0.5.0]: https://github.com/marmottajr/habblaud/releases/tag/v0.5.0
[0.4.0]: https://github.com/marmottajr/habblaud/releases/tag/v0.4.0
[0.3.2]: https://github.com/marmottajr/habblaud/releases/tag/v0.3.2
[0.3.1]: https://github.com/marmottajr/habblaud/releases/tag/v0.3.1
[0.3.0]: https://github.com/marmottajr/habblaud/releases/tag/v0.3.0
[0.2.0]: https://github.com/marmottajr/habblaud/releases/tag/v0.2.0
