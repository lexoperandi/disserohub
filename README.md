# DisseroHub

Ambiente visual de trabalho do **Dissero**, baseado no [Habblaud](https://github.com/marmottajr/habblaud) e adaptado para o escritório jurídico. Mostra a atividade de agentes locais em um escritório virtual, com painéis, projetos e áreas comuns.

Este repositório público contém o motor local, as customizações e as melhorias da interface. O plugin do Dissero hospedado no Cloudflare tem implementação e distribuição independentes. Credenciais, documentos, sessões, nomes de pessoas, certificados e dados de uso de uma instalação não pertencem a este repositório.

## Instalação

Requer Node.js 22.12 ou superior. Selecione uma versão na página de [releases do DisseroHub](https://github.com/lexoperandi/disserohub/releases).

Para uma instalação conduzida por um agente, estão preparados os prompts [sem Docker](docs/onboarding/INSTALAR-SEM-DOCKER.md) e [com Docker](docs/onboarding/INSTALAR-COM-DOCKER.md), com escolha de sistema, preservação de instalações existentes e verificações de serviço, HTTPS e integrações. O [pacote de primeiro uso](docs/onboarding/README.md) mantém a integração com o plugin desativada e a homologação de instalações limpas pendente.

```powershell
git clone https://github.com/lexoperandi/disserohub.git
cd disserohub
git checkout --detach v1.0.3
npm ci
npm run build
npm start
```

O servidor local escuta em `127.0.0.1:4747` por padrão. A configuração de HTTPS e do nome `dissero.localhost` é opcional e depende da instalação. Claude Code, Codex e seus acessos são configurados separadamente; consulte [a documentação do servidor](server/README.md) e os comandos de instalação em `package.json`.

Os identificadores internos `habblaud`, as variáveis `HABBLAUD_*` e o diretório de dados `~/.habblaud` são mantidos por compatibilidade com instalações existentes.

## Ritmo de uso

O ícone de coração com pausa, ao lado de **Meu dia**, abre um modal centralizado com o acompanhamento por dia, semana e mês. **Seu tempo ativo** e **Agentes em atividade** são medidos separadamente; agentes simultâneos contam uma única vez no segundo indicador. O histórico diário identifica cada valor nas linhas **Você** e **Agentes**.

No Windows, o tempo pessoal considera Dissero, Codex, ChatGPT e Claude Desktop em foco e com interação nos últimos dois minutos. Outros sites e terminais não são incluídos automaticamente. Nos demais sistemas, a observação pessoal se limita ao Dissero em foco. Não são capturados textos, teclas, títulos de janela ou URLs. As amostras registram somente intervalos de tempo e ficam neste computador, disponíveis apenas pela conexão local.

Os lembretes usam somente o tempo pessoal. É possível configurar o intervalo de uso contínuo, a duração das pausas e o limite diário, adiar um aviso ou desativar os lembretes e o acompanhamento pessoal. Uma pausa com duração definida encerra automaticamente. Os padrões de 120 minutos, pausa de 15 minutos e limite diário de oito horas são preferências iniciais ajustáveis.

O histórico começa quando o recurso é ativado, conserva até 93 dias e indica períodos sem observação como **sem dados**. Tempo com o servidor desligado não é reconstruído a partir das conversas. O painel distingue falta de cobertura pessoal de atividade real dos agentes e informa quando não consegue salvar os dados recentes.

## Contexto do Claude Code e perfis do Codex

Desde a versão 1.0.11, **Contexto** nos detalhes do agente principal do Claude Code mostra os tokens ocupados pela conversa na última resposta. Esse valor pode cair após uma compactação. **Tokens de entrada** continua somando o uso ao longo da sessão.

Se a linha de status do Claude Code informar o tamanho da janela ao `scripts/statusline-tap.mjs`, os detalhes mostram a porcentagem e o cartão ganha uma barra. Ela fica âmbar acima de 60% e vermelha acima de 85%. Sem o limite, aparecem apenas os tokens. Desative **Configurações → Escritório → Contexto usado** para ocultar esses indicadores.

No Codex, o nome do perfil aparece na lista, nos detalhes e sobre o personagem. A busca aceita os dois nomes e a dica ao passar o mouse mostra o nome do personagem. Sem um perfil identificado, o personagem conserva sua identificação habitual.

## Projetos e novas tarefas

**Adicionar projeto** cadastra uma pasta como sala persistente. O cadastro continua visível após o encerramento dos agentes e nos próximos reinícios. Em cada sala, **Nova tarefa** abre o formulário do Claude Code com a pasta preenchida. A sessão começa somente ao confirmar o pedido.

O início de sessões exige uma instalação local com `HABBLAUD_PTY=1`, terminal e mensagens habilitados, Claude Code disponível e acesso permitido no próprio computador. A interface informa quando essa capacidade está desligada. O botão de retirar projeto remove somente seu cadastro; os arquivos e as sessões em andamento permanecem no computador.

## Salas de projeto

Em **Configurações → Aparência → Salas de projeto**, escolha **Abertas** ou **Com divisórias**. As divisórias formam três espaços com duas mesas cada. O navegador guarda a preferência.

O seletor de pastas agrupa caminhos equivalentes do Windows e do WSL. Quando o Claude Code inicia o Codex em outra pasta, o hook atualizado informa a sessão de origem. Se ela estiver presente, o Codex aparece na sala dela. Quem já usa essa integração pode atualizar o hook com `npm run codex:install`. A leitura de cotas continua baseada nos arquivos de sessão e pode ficar defasada em sessões efêmeras.

## Sessões favoritas

Com o Histórico disponível, use a estrela ao lado da sessão ou nos detalhes do agente ou da sala. A seção **Favoritas** aparece no topo do Histórico e acompanha a busca. O navegador mantém até 100 pares de identificadores de conta e sessão. Os títulos e caminhos vêm da lista autorizada dos últimos sete dias. Quando a sessão sai dessa lista, a estrela não prolonga o acesso à conversa.

A mesma conversa reaberta em outro processo recupera a aparência guardada no computador. Se o escritório estiver vazio, o botão **×** fecha o aviso até que uma sala ou um agente apareça e o escritório volte a ficar vazio.

## Vida no escritório

Durante o expediente, a recepcionista permanece na recepção. Os demais personagens variam os destinos e ficam mais tempo em cada atividade. Visitantes podem ser substituídos depois de saírem e cumprirem um intervalo de retorno. A equipe de apoio também pode visitar espaços livres próximos de agentes trabalhando nas salas.

Esses personagens são locais e ficam fora da contagem, das contas e do histórico de agentes. As visitas usam lugares de apoio e preservam as mesas de trabalho. Os rótulos apresentam somente o nome e a função.

## Atualizações

Em **Configurações → Sobre**, **Verificar agora** consulta versões e **Atualizar para v…** instala a versão estável mais recente. O instalador está disponível no serviço nativo Windows preparado com o launcher de atualização. A ação exige abrir a página no próprio computador e encerrar os terminais criados pelo Dissero. As consultas e instalações usam exclusivamente `lexoperandi/disserohub`.

Se a cota anônima do GitHub se esgotar e o GitHub CLI já estiver instalado e autenticado localmente, o servidor usa essa sessão existente somente para consultar as releases públicas deste repositório. Nenhum token é incluído no aplicativo ou nas requisições anônimas. O CLI é opcional; sem ele, a verificação aguarda a cota normal voltar.

O instalador baixa a tag oficial em uma pasta separada, instala suas dependências, verifica os tipos e compila antes de trocar o serviço. O progresso aparece no painel; a página recarrega quando a versão, o instalador e os arquivos do cliente forem confirmados. Se a inicialização falhar, o serviço retorna à instalação anterior. Os dados e a configuração dos agentes permanecem no diretório existente. Sessões externas do Claude e Codex continuam abertas.

Execuções de desenvolvimento, Docker e instalações sem o launcher mantêm atualização administrada: preserve as alterações locais e os dados, prepare a tag aprovada em uma pasta separada com `npm ci` e `npm run build` e só então troque o serviço. Preserve a instalação anterior até validar a nova versão.

Não instale o pacote oficial do Habblaud sobre uma instalação do Dissero. O código público permite contribuições, mas a distribuição do Dissero utiliza apenas releases deste fork.

## Desenvolvimento e publicação

A base inicial é o Habblaud **v0.11.0**, sob licença MIT. As alterações estão descritas em [CUSTOMIZATIONS.md](CUSTOMIZATIONS.md). O histórico anterior e seus créditos são preservados.

Configure a origem técnica separadamente:

```powershell
git remote add upstream https://github.com/marmottajr/habblaud.git
git fetch upstream --tags
```

Novidades do Habblaud devem ser revisadas, mantendo as customizações. A numeração do DisseroHub acompanha a release oficial revisada: Habblaud 1.0.3 → DisseroHub 1.0.3. A referência de numeração é registrada separadamente da base técnica efetivamente incorporada, que só muda após uma integração do motor. Consulte a [política de versões](docs/UPSTREAM-VERSIONING.md).

```powershell
npm run typecheck
npm test
npm run build
```

A CI executa essas verificações no Linux. A configuração CircleCI mantém Node.js 22.12 e limita o workflow a eventos de pull request e pushes para a `main`; os comandos estão na [verificação CircleCI](docs/ci-circleci.md). Alguns testes originais dependem de permissões e caminhos Unix; execute a suíte completa no Linux ou WSL ao trabalhar no Windows.

Após revisar a release oficial, alinhe `package.json.version`, `disserohub.upstreamReferenceVersion` e `UPSTREAM_REFERENCE_VERSION` em `shared/distribution.ts`. Execute `node scripts/version-sync.mjs` para sincronizar os manifests das integrações locais herdadas do Habblaud. Escreva as notas no `CHANGELOG.md` e publique a partir da `main` limpa e sincronizada:

```powershell
npm run release -- --dry-run
npm run release
```

O publicador exige números alinhados à referência revisada, base técnica coerente, `origin` e `package.json` apontando para este fork e CI bem-sucedida no commit exato. Todas as chamadas de publicação ao GitHub selecionam explicitamente o DisseroHub, inclusive quando o GitHub CLI usa o upstream como padrão de um fork.

## Orientação para manutenção web

A revisão das superfícies web usa [Modern Web Guidance](docs/modern-web-guidance.md)
em modo consultivo, com escopo, compatibilidade e critérios de verificação
próprios. Isso não instala ferramentas nem altera a distribuição do produto.

## Licença

[MIT](LICENSE). Os avisos de licença e os créditos do Habblaud original são preservados.
