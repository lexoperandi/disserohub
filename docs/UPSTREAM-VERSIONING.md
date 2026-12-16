# Numeração alinhada ao Habblaud

A partir da 1.0.3, o número de uma release do DisseroHub acompanha o número da release oficial **revisada**. Por exemplo, Habblaud 1.0.3 → DisseroHub 1.0.3. Correções próprias usam um quarto número: **1.0.3.1**, **1.0.3.2**, e assim por diante. A publicação e a instalação continuam pelo repositório `lexoperandi/disserohub`.

## Referência e base técnica

| Identificação | Onde fica | Significado nesta versão |
| --- | --- | --- |
| Versão pública do DisseroHub | `distributionVersion(package.json)` | 1.0.11 |
| Revisão própria | `disserohub.revision` | 0 |
| Base compatível com npm/plugins | `package.json.version` e manifests locais | 1.0.11 |
| Referência oficial revisada | `disserohub.upstreamReferenceVersion` e `UPSTREAM_REFERENCE_VERSION` | Habblaud 1.0.11 foi comparado e classificado |
| Base técnica integrada | `disserohub.upstreamVersion` e `UPSTREAM_BASE_VERSION` | Habblaud 0.11.0, com backports e customizações registrados |

A referência revisada não declara uma mesclagem integral do motor. A base técnica só muda quando uma integração correspondente for concluída e validada. Essas informações ficam nos metadados e na documentação técnica; a seção Sobre apresenta a versão do Dissero e suas atualizações.

O quarto número identifica somente correções do DisseroHub. Tags, releases, `/api/health` e a interface usam a versão pública. Os manifests npm/plugins preservam três números por compatibilidade com suas ferramentas. Cada nova referência oficial começa com revisão zero e é mais recente que as revisões próprias da referência anterior. Nunca reutilizar ou mover uma tag já publicada.

O verificador passa a aceitar quatro números na 1.0.3.1. A migração de instalações antigas para essa primeira revisão requer o procedimento administrado/manual; o verificador antigo não identifica a tag de quatro números. A partir dela, as revisões seguintes são reconhecidas normalmente.

A partir da 1.0.8.1, o instalador nativo aceita tanto uma versão de referência com três números quanto uma revisão com quatro. Instalações que ainda apontam para o antigo proprietário do repositório precisam de migração administrada para o canal `lexoperandi/disserohub`. O instalador recusa redirecionamentos ao validar a release.

## Procedimento por release oficial

1. Consultar a release estável no repositório canônico `marmottajr/habblaud` e fixar seu commit.
2. Comparar com a referência anterior. Classificar cada mudança como incorporada, já atendida, não aplicável ou pendente. Avaliar conflitos com o código local antes de aplicar alterações.
3. Manter os recursos deliberadamente excluídos separados; a numeração não autoriza habilitar World, serviços externos ou integração automática do plugin jurídico.
4. Alinhar `package.json.version` e os dois campos da referência revisada; zerar `disserohub.revision` ao passar para uma referência oficial nova. Para uma correção própria na mesma referência, incrementar somente a revisão. Preservar a base efetiva quando houver apenas revisão ou backport seletivo.
5. Executar `node scripts/version-sync.mjs`; registrar a decisão no CHANGELOG; validar testes, tipos e build. Publicar somente após CI aprovada no commit exato, com a main limpa e igual à origin/main.

O publicador recusa versões que não correspondam à referência registrada ou metadados que contradigam a base técnica. Tags e releases publicadas são preservadas, inclusive a antiga v0.11.3. Commits locais adicionais não alteram automaticamente o número, nem permitem reutilizar uma tag existente. Não antecipar o número de uma versão oficial ainda não revisada.

## Revisão da versão 1.0.11

Comparamos [1.0.10 com 1.0.11](https://github.com/marmottajr/habblaud/compare/v1.0.10...v1.0.11), de `07c9fb1015b68a54d84cc5466ea25ff4c81b1b2e` a `34135a95b318dcf2e60c590e9de7e911be4b0ecb`. A [release de referência](https://github.com/marmottajr/habblaud/releases/tag/v1.0.11) foi incorporada seletivamente. A base técnica permanece em 0.11.0.

- [#308](https://github.com/marmottajr/habblaud/pull/308) de @roblesleo. Incorporamos o contexto atual do Claude Code, a leitura opcional da janela por sessão, o controle de exibição e a demonstração. O limite só aparece quando informado pelo Claude Code. Adaptamos a renovação e a limpeza dos registros para preservar sessões ativas e arquivos alheios.
- [#307](https://github.com/marmottajr/habblaud/pull/307) de @saulotarsobc. Adaptamos a identificação do perfil do Codex aos leitores locais de sessões e hooks. A busca considera o perfil e o personagem. O nome do perfil principal pode vir de uma declaração explícita nas instruções do turno.
- Mantivemos os provedores já suportados, a organização das salas, o núcleo jurídico e o canal de distribuição do DisseroHub. As referências a outros provedores nos testes do upstream não se aplicam. Os manifestos locais e a documentação seguem a versão do fork.

## Revisão das versões 1.0.9 e 1.0.10

A comparação parte da referência 1.0.8 (`3c59c8d437f9d743bd3b6ebfe2e8253cbaedb587`). A base técnica continua em 0.11.0.

- [1.0.9](https://github.com/marmottajr/habblaud/releases/tag/v1.0.9) · `c6b5362d50968f04fa78f191ab871358b9f40660`. Adaptamos as divisórias de vidro de @edu-lara (#295) para três duplas, mantendo seis mesas e o núcleo jurídico. A planta aberta continua como padrão. Os modos de núcleo compacto e a troca de idioma do upstream não se aplicam à interface local.
- [1.0.10](https://github.com/marmottajr/habblaud/releases/tag/v1.0.10) · `07c9fb1015b68a54d84cc5466ea25ff4c81b1b2e`. Incorporamos a identificação de pastas equivalentes, os caminhos de execução no WSL e a associação do Codex à sessão que o iniciou (contribuições de @gabrielphdc, #302 e #303). O vínculo altera a sala exibida e preserva a pasta de execução.
- A consulta periódica de cotas via `codex app-server` (#304) ficou de fora para evitar processos adicionais por conta. O cartão continua dependente dos registros de uso gravados em disco. Atualizações de dependências, imagem Docker e testes exclusivos da consulta periódica ficaram fora desta revisão.

## Revisão das versões 1.0.4 a 1.0.8

A comparação parte de `faa1a012b5fbf632c66dc6801c5383e53a542406` (1.0.3). As cinco tags oficiais foram conferidas no remoto `upstream`, separado das tags do DisseroHub. Os links apontam para as notas oficiais. Os commits abaixo são os alvos das tags.

| Habblaud | Commit | Decisão para o DisseroHub |
| --- | --- | --- |
| [1.0.4](https://github.com/marmottajr/habblaud/releases/tag/v1.0.4) | `91a039f82595535d44c58ec275dfae197bfec897` | Incorporadas as correções de Host e Origin, revogação de sessões, aviso do verificador e comandos do Codex no Windows. O teste da conexão com o World não se aplica. |
| [1.0.5](https://github.com/marmottajr/habblaud/releases/tag/v1.0.5) | `5ea66edf8ae1eb6f65ba3f555723188e62981a37` | Incorporadas as melhorias selecionadas abaixo. Os demais grupos foram avaliados separadamente por afetarem os contratos do escritório. |
| [1.0.6](https://github.com/marmottajr/habblaud/releases/tag/v1.0.6) | `70a421642a03dbe9711324ab317d13847d3bb8fa` | O fork já mantém sua política de segurança. A descoberta automática de pastas do Grok Build ampliaria as fontes de dados locais e ficou fora. |
| [1.0.7](https://github.com/marmottajr/habblaud/releases/tag/v1.0.7) | `17d4cf151140957532d3104ac153701c1bd47802` | Incorporada a atualização do papel do subagente do Codex quando os metadados chegam depois do hook (#286). |
| [1.0.8](https://github.com/marmottajr/habblaud/releases/tag/v1.0.8) | `3c59c8d437f9d743bd3b6ebfe2e8253cbaedb587` | Incorporado o fechamento do aviso de escritório vazio (#279). Trânsito, chegada de carro e sons da rua (#280) ficaram fora por alterarem circulação, reprodução e renderização do escritório jurídico. |

### Seleção da 1.0.5

#### Melhorias incorporadas

- As favoritas do Histórico e dos detalhes usam identificadores da conta e da sessão. O navegador não salva cópias dos títulos ou das pastas. A lista é limitada às sessões que o servidor ainda retorna. A seção Controles da Ajuda usa a largura disponível e as categorias de som voltam a ter texto centralizado.
- Nome e aparência sobrevivem à reabertura da conversa e à troca de pasta pela mesma sessão. A leitura de registros antigos em `names.json` continua válida. Servidores de desenvolvimento e comandos de longa duração em segundo plano deixam de gerar espera indevida. O processo continua listado e o Dissero mantém a regra local de presença enquanto há shells.
- Os caches de imagens das entregas e de sprites passam a substituir ou liberar entradas de forma incremental. O mascaramento de padrões sensíveis precede o corte dos textos de atividade, tarefas, títulos, mensagens e resumos de aprovação.
- O instalador do Codex trata caminhos e duplicatas no Windows. A prova da chave local usa o mesmo verificador para eventos, registro e espera do hook. O Docker monta somente o arquivo da chave em modo de leitura quando há contas do Codex. A configuração `HABBLAUD_CODEX=0` no arquivo de ambiente também impede essas montagens. O canal de [perguntas diretas](DIRECT-QUESTIONS.md) continua independente.
#### Recursos existentes no DisseroHub

Há fluxos próprios para projetos persistentes, tarefas, respostas diretas, acesso remoto, inicialização no Windows e atualização administrada. Permanecem os contratos e a apresentação do Dissero.

#### Recursos excluídos desta integração

World, cidade dos projetos, novas fontes externas, Web Push, ditado, personalização da marca, instalação automática de integrações e explicações por modelo alterariam a experiência ou os dados acessados. O plugin jurídico hospedado permanece separado.

#### Pendências

A próxima avaliação deve considerar o serviço Linux, descoberta cruzada no WSL, canal paralelo do Codex, retomada de subagentes do Claude, listas de tarefas do app, comandos e anexos, alterações de PTY, limitação de tentativas por origem no login remoto, explicações de risco, novos modos de economia e alterações de layout. As atualizações de ferramentas, imagens de container e CI seguem a manutenção própria do fork.

### Verificação da interface

As verificações locais usam as suítes do projeto e o servidor sintético `node --import tsx server/test/work-center-ui-server.ts`. Passe a URL local impressa para `node scripts/test-session-favorites.mjs <url>` e `node scripts/test-work-center.mjs <url>`. Não execute os roteiros contra uma instalação de uso diário.

## Revisão da referência 1.0.3

- Release: https://github.com/marmottajr/habblaud/releases/tag/v1.0.3
- Commit: `faa1a012b5fbf632c66dc6801c5383e53a542406`.
- Comparação com 1.0.2: a mudança funcional está em `client/src/ui/index.ts` e `client/src/ui/world/scene-switch.ts`; ao selecionar um agente com a cidade aberta, a cidade fecha antes de medir os painéis e focar o pedido.
- Classificação: **não aplicável ao DisseroHub atual**, que não inclui a cena World. Não foi incorporado código da cidade.
- Resultado: mantidas as funcionalidades da distribuição 0.11.3 e a sua ressalva de validação do clipboard legado; alteradas identificação, metadados, documentação e verificações de publicação.
