# SQL manual da contratação por link

É possível preparar tudo sem conexão com o Supabase. O SQL cria a estrutura de contratação, assinatura e ativação; a configuração das contas externas fica para depois. Os SQLs 22–24 foram conferidos remotamente na etapa anterior; os SQLs 25 e 26 são atualizações ainda sem confirmação de aplicação remota.

## Gerar o pacote local

Na raiz do repositório, com Node.js instalado:

```sh
npm run sql:contracting
```

Não exige dependências npm, `.env`, senha ou conexão. Gera os seguintes arquivos em `.output/sql-contratacao/`:

| Arquivo                       | Uso                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `00-conferir-contratacao.sql` | Consultas de pré-requisitos e conflitos; somente leitura.                      |
| `01-instalar-contratacao.sql` | SQLs 22, 23, 24, 25 e 26 em uma única transação.                                   |
| `99-conferir-contratacao.sql` | Consultas posteriores de estrutura, RLS, permissões e bucket; somente leitura. |
| `manifest.json`               | Ordem das fontes e SHA-256 para identificar exatamente o pacote gerado.        |
| `LEIA-ME.md`                  | Cópia deste roteiro para acompanhar o pacote.                                  |

A pasta `.output` é gerada e ignorada pelo Git; pode ser removida pelo build. Gere novamente antes da aplicação e guarde uma cópia junto ao registro da instalação. Os arquivos oficiais são `docs/sql/22-contratacao-por-link.sql` `docs/sql/23-ativacao-contratacao.sql` `docs/sql/24-asaas-sandbox.sql` `docs/sql/25-fila-webhooks-asaas.sql` e `docs/sql/26-assinatura-propria.sql`; altere essas fontes e gere novamente, em vez de editar o consolidado. O gerador recusa formatos inesperados de transação.

## Quando houver acesso ao banco

1. Confirme o projeto e ambiente no painel Supabase/Lovable e tenha um backup ou ponto de restauração. Use uma sessão administrativa do SQL Editor, nunca o navegador do cliente.
2. Execute `00-conferir-contratacao.sql` e confira todos os conjuntos de resultados e as mensagens/NOTICE. A consulta não altera dados. Ela identifica dependências básicas; não certifica todo o esquema histórico do aplicativo.
3. Todos os pré-requisitos devem aparecer como `OK`. Se faltar `service_contracts` ou as colunas de assinatura de `clients`, revisar e aplicar o SQL 19. Se faltar `private.tinutri_master(uuid)`, revisar o SQL 15 antes do 19. Estes scripts pressupõem o banco existente do TiNutri; este pacote **não reconstrói um projeto vazio**. Outras tabelas/papéis ausentes exigem recuperar as migrações históricas antes de continuar.
4. Caso já existam contratações, as duas contagens de conflito precisam ser zero. Adesões concorrentes devem ser revisadas na Área Master; duplicidade de documento do provedor exige investigar sua origem. Preserve contratos e histórico. O SQL não resolve conflitos apagando registros.
5. Execute o conteúdo completo de `01-instalar-contratacao.sql`, sem selecionar trechos. Aguarde sucesso antes de continuar. A transação abrange os SQLs 22, 23, 24, 25 e 26: erro desfaz as alterações desse arquivo. Se a sessão ficar em transação abortada, execute `ROLLBACK;`, corrija a causa e execute o arquivo inteiro novamente. Não remova constraints para contornar um erro.
6. Execute `99-conferir-contratacao.sql`. Espere todos os resultados `OK`, incluindo a mensagem do bucket. Resultado ausente, erro ou `REVISAR` precisa ser investigado antes de habilitar a integração. As consultas verificam a instalação básica; não substituem testes funcionais ou auditoria de todas as políticas.
7. Registre data, ambiente, revisão Git, manifesto usado e resultados. Não coloque credenciais, tokens ou dados de clientes nesse registro.

Alternativa: aplique manualmente os arquivos originais **22, depois 23, 24, 25 e por último 26**, cada um completo, em vez do consolidado. Cada fonte tem sua própria transação; se o 23 falhar após o 22, o 22 continuará instalado. Corrija a causa e reaplique o 23. Se reaplicar o 19 ou o 22 depois, reaplique o **23, 24, 25 e depois 26**, pois essas migrações substituem funções anteriores.

## Conectar o aplicativo depois

Configure as variáveis do Supabase no ambiente do servidor conforme `.env.example`, mantendo a chave de serviço exclusivamente no servidor. Não é necessário inserir chaves no SQL. Mantenha `CONTRACT_SIGNATURE_PROVIDER=disabled` e `CONTRACT_ACTIVATION_ENABLED=false` até configurar e homologar cada integração.

O bucket `contract-documents` permanece privado. A instalação não envia contrato, não cria cobrança, não convida usuário e não libera empresas automaticamente. Não execute a RPC de confirmação financeira manualmente com pagamentos fictícios: ela é chamada pelo adaptador sandbox após a conferência na API. A configuração de produção do Asaas continua como etapa final.

Após instalar, validar com a conta Master a criação da minuta e do link, mantendo os provedores desligados. Depois, homologar assinatura em sandbox, entrega de convites e pagamento verificado antes de habilitar produção. O roteiro completo está em `docs/22-contratacao-por-link.md` e `docs/24-ativacao-e-confiabilidade.md`. A evolução com a chave de teste está em `docs/25-asaas-sandbox.md`.

## Validação local do pacote

Em 20/10/2026, a pré-conferência foi executada também em banco vazio para validar o diagnóstico de dependências ausentes. O consolidado foi aplicado duas vezes em um PostgreSQL local isolado (PGlite), com os pré-requisitos do aplicativo simulados. As consultas posteriores aprovaram tabelas com RLS, colunas, índices únicos, permissões das RPCs e bucket privado. Isso não confirma instalação ou homologação no Supabase remoto.

Em 21/10/2026, o consolidado 22–25 também foi aplicado duas vezes localmente, com 28 verificações posteriores aprovadas. Em 26/10/2026, a API remota passou a anunciar a tabela e as RPCs do SQL 25; no mesmo dia, após aplicação manual do SQL 26 no projeto `ylkiyncsqubuxrtwyxwv`, a conferência pela API aprovou 37/37 itens (tabelas e RPCs da assinatura própria presentes). A conferência 99 completa no SQL Editor ainda deve ser registrada.

## Continuidade no Claude Code

Leia `CLAUDE.md` e `docs/23-continuar-no-claude-code.md`. Informe ao próximo agente qual banco recebeu os scripts e anexe o manifesto e o resultado das conferências. Sem esse registro, deve assumir que o SQL remoto ainda está pendente. A ausência de conta Asaas ou de assinatura não impede gerar e revisar este pacote local.

## Atualização incremental da fila

Para o banco que já recebeu 22–24, executar somente `25-fila-webhooks-asaas.sql` e depois a conferência 99 atualizada. Não exige novas variáveis. Leia `docs/27-fila-e-estornos-asaas.md` para recuperação de pendências e validação posterior à publicação.

## Atualização incremental da assinatura própria

Depois dos SQLs anteriores, executar integralmente `26-assinatura-propria.sql`, seguido da conferência 99 atualizada. A migração é reaplicável, preserva método dos contratos anteriores e adiciona as provas próprias, desafios e outbox privados. A função de publicação recebe um argumento adicional opcional. Reaplicar 26 por último se uma migração antiga recriar funções.

Esta integração exige novas variáveis de servidor e configuração Gmail. O roteiro atual está em `docs/29-assinatura-propria-implementacao.md`; nenhum código é enviado sem essa configuração. Não preencher tabelas de aceites/recibos manualmente para simular assinatura.

## Desempenho do resumo da Área Master (SQL 27)

Independente do pacote de contratação. Em 26/10/2026, `public.master_summary` levava ~510 ms por chamada no projeto `ylkiyncsqubuxrtwyxwv`: a validação do fuso consultava `pg_catalog.pg_timezone_names`, que custou 522 ms isoladamente; a validação por `AT TIME ZONE` custou ~2 ms. Executar integralmente `27-master-summary-fuso.sql` no SQL Editor. Ele só substitui essa função, mantém as permissões e continua recusando fuso inválido ou vazio com "Período inválido.". O `15-area-master.sql` já traz a mesma correção; se o 15 for reaplicado, o 27 é desnecessário.

Validado localmente em PGlite (aplicado duas vezes, fuso válido, inválido e nulo). Após a aplicação remota, conferir com `select prosrc ~ 'perform pg_catalog\.now\(\) at time zone p_zone' from pg_proc where proname='master_summary';`, que deve retornar `true`. (Não procurar só por `pg_timezone_names`: o comentário da função nova cita esse nome.)

## Regras RLS e índices (SQL 28)

Também independente do pacote de contratação. O advisor de desempenho do Supabase apontou 50 regras RLS que recalculam `auth.uid()` para cada linha e 17 chaves estrangeiras sem índice. `28-rls-e-indices.sql` troca `auth.uid()` por `(select auth.uid())` e calcula uma vez por consulta as funções que dependem só do usuário (`is_admin_master`, `tinutri_master`, `has_permission`, `has_role`). Também cria os índices `*_fk_idx`. A lógica de acesso não muda. O arquivo termina com uma conferência que aborta a transação se sobrar alguma regra com `auth.uid()` por linha.

As expressões foram geradas em 26/10/2026 a partir das regras do projeto `ylkiyncsqubuxrtwyxwv`. Se alguma das regras listadas mudar antes da aplicação, gerar o arquivo novamente, para não restaurar uma versão antiga.

Validação local em 26/10/2026 (PGlite): uma réplica com as colunas reais das tabelas, as 50 regras originais (texto idêntico ao remoto, conferido por hash) e funções `private` simuladas. Comparou 285 cenários de leitura e escrita para Master, operador, gerente, nutricionista e usuário anônimo, em duas empresas, antes e depois do SQL 28: sem diferenças. O arquivo foi aplicado duas vezes. Depois da aplicação remota, os avisos `auth_rls_initplan` e `unindexed_foreign_keys` do advisor devem zerar. Aplicar fora do horário de uso: `alter policy` e `create index` bloqueiam rapidamente as tabelas envolvidas.

## Aplicação registrada dos SQLs 27 e 28

Em 26/10/2026, no projeto `ylkiyncsqubuxrtwyxwv`, os SQLs foram aplicados pela conexão Supabase do Claude Code, com autorização do usuário, como migrações `master_summary_fuso` e `rls_initplan_e_indices_fk` (sem `begin`/`commit`, porque a ferramenta de migração já usa transação). Antes da aplicação do 28, o hash das 50 regras conferia com o usado para gerar o arquivo. Conferência posterior: o `master_summary` contém a validação nova e mantém as permissões, nenhuma regra do schema `public` chama `auth.uid()` por linha (50 reescritas, de 53 regras no total) e os 17 índices `*_fk_idx` estão válidos. Os avisos `auth_rls_initplan` e `unindexed_foreign_keys` do advisor zeraram. O `master_summary` com sessão Master simulada levou 24 ms (antes, ~510 ms). `npm run supabase:contracting:check` continuou 37/37. Os índices novos aparecem como "não usados" no advisor até receberem consultas, o que é esperado.

## Asaas de produção (SQL 29)

Aplicar `29-asaas-producao.sql` depois de 24 e 25, quando for homologar a cobrança de produção. Ele permite o ambiente `production` nas cobranças e na fila de notificações, confere o domínio da fatura pelo ambiente e cria `invalidate_contract_payment` para estornos de produção. Não cria cobranças nem ativa empresas. O sandbox continua funcionando sem ele. Se o 24 ou o 25 forem reaplicados, reaplicar o 29 por último. Detalhes em `docs/30-asaas-producao-e-ativacao.md`.

Aplicado em 26/10/2026 no projeto `ylkiyncsqubuxrtwyxwv` pela conexão Supabase do Claude Code, com autorização do usuário, como migração `asaas_producao` (sem `begin`/`commit`). Antes: nenhuma cobrança ou notificação gravada e funções idênticas às dos SQLs 24/25. Depois: restrições de ambiente aceitam `sandbox` e `production`, `result_code` aceita `confirmed`, existe só a versão de 6 argumentos de `enqueue_contract_webhook`, os corpos das 5 funções conferem por hash com o arquivo e somente `service_role` as executa. `supabase:contracting:check` seguiu 37/37 e o webhook publicado recusa token ausente ou errado (401). Produção do Asaas continua desligada nas variáveis.

## Conferência 99 registrada

Em 26/10/2026, com os SQLs 22–29 aplicados no projeto `ylkiyncsqubuxrtwyxwv`, a conferência 99 foi executada pela conexão Supabase em uma consulta somente leitura: **42/42 OK** (12 tabelas com RLS, 3 colunas, 24 rotinas exclusivas de servidor, 2 índices únicos e o bucket privado `contract-documents`). O arquivo `99-conferir-contratacao.sql` passou a aceitar a fila de 5 ou 6 argumentos e confere `invalidate_contract_payment` (SQL 29).

## Rastreabilidade pelo QR (SQL 30)

`30-rastreabilidade-qr.sql` cria `label_lookup(token)` e `register_label_check(token)` sem apagar nem alterar funções existentes. A consulta pública do QR passa a trazer os **alérgenos**: no projeto remoto, `get_label_by_token` ainda está na versão anterior à migração `20261006140000_label_lookup_allergens`, que nunca foi aplicada. Ela também traz a **linha do tempo** da etiqueta: visitantes veem só os marcos, sem nomes; a equipe da empresa vê todos os eventos e quem os registrou. Quando alguém da equipe, logado, lê o QR de uma etiqueta ativa, a conferência é registrada no máximo uma vez a cada 10 minutos por pessoa. A página continua funcionando com a consulta antiga enquanto o SQL 30 não for aplicado. Testes: `npm run test:traceability` (PGlite).

Aplicado em 26/10/2026 no projeto `ylkiyncsqubuxrtwyxwv` pela conexão Supabase, com autorização do usuário, como migração `rastreabilidade_qr`. A tentativa anterior de aplicar a migração antiga dos alérgenos (com `DROP FUNCTION`) foi bloqueada pela proteção automática e substituída por este SQL, que não apaga nada. Conferência: os corpos das duas funções conferem por hash com o arquivo; `label_lookup` executa para `anon` e `authenticated`; `register_label_check` só para `authenticated` (anônimo recebe 401); a consulta anônima de uma etiqueta real devolve alérgenos e só o marco de emissão, sem nomes; a página do QR mostra a linha do tempo.

## Painel da carteira e papel da nutricionista (SQL 31)

`31-painel-da-carteira.sql` cria `portfolio_health(dias)`, com indicadores por empresa acessível: vencidos sem baixa, vencendo em 3 dias, emitidas, baixas, descartes e motivo principal, baixas depois do vencimento, conferências pelo QR, última emissão, recebidos sem lote e os produtos que mais vencem. Só a nutricionista (carteira) e o Master consultam. O mesmo SQL cria a permissão `emitir`: ligada para todos os perfis, exceto a nutricionista, que também passa a vir sem `descartar` por padrão; o Master pode liberar caso a caso. A política de inserção de etiquetas passa a exigir `emitir`. `default_permission` ganha `search_path` fixo, resolvendo o aviso do advisor. As regras do semáforo ficam em `src/lib/portfolio.ts`. Testes: `npm run test:portfolio`.

Aplicado em 26/10/2026 no projeto `ylkiyncsqubuxrtwyxwv` pela conexão Supabase, com autorização do usuário, como migração `painel_da_carteira`. Conferência: `emitir`/`descartar` padrão true para os perfis 1, 2, 3 e 5 e false para a nutricionista (4); restrição, `my_permissions`, `set_member_permission` e a política de emissão incluem `emitir`; os dois usuários existentes continuam com emissão liberada; `portfolio_health` só para `authenticated` (a função recusa quem não é nutricionista ou Master); o aviso `function_search_path_mutable` do advisor zerou. Com a sessão do Master simulada, os indicadores conferiram com os dados reais: "Novo boi joao dias" com 5 vencidos sem baixa e 24 emissões sem conferência, e "Vortex" sem emissões.

## Mover etiqueta pelo QR (SQL 32)

`32-mover-etiqueta.sql` cria `update_label_location`, `move_label` e `finish_label_move` e amplia `label_lookup` com origem/substituição e as opções de conservação. Regra definida pela consultoria em 26/10/2026 (regra A): nova validade = menor entre (agora + prazo do produto na nova conservação) e a validade atual; nunca aumenta; prazo 0 = não permitido. A mudança gera uma etiqueta nova ligada à original (`source_label_id`), aguardando impressão; a original só é encerrada como `cancelada`/`substituida` quando a impressão da nova é confirmada. Mudar a conservação exige `emitir`; mudar o local exige só acesso à empresa. Testes: `npm run test:traceability` (inclui `label-move-sql.test.mjs`).

Aplicado em 26/10/2026 no projeto `ylkiyncsqubuxrtwyxwv` pela conexão Supabase, com autorização do usuário (migrações `mover_etiqueta` e `mover_etiqueta_comentario`; a segunda só restaurou um comentário interno de `move_label` omitido na primeira). Os corpos das nove funções conferem por hash com o arquivo. As três RPCs de escrita só aceitam `authenticated`; as funções `private` não são executáveis pelo navegador. Com a sessão do Master simulada, uma etiqueta real já vencida retornou todas as conservações como não permitidas, como a regra exige.

## Dados da TiNutri para os contratos (SQL 33)

`33-dados-da-tinutri.sql` cria `tinutri_profile`, uma única linha com razão social, CNPJ, endereço, contatos, representante (nome e e-mail da conta Master que assina) e os padrões de suporte e prazo de exportação. Só o Master lê e grava; não há exclusão. A Área Master ganha **Configurações → Empresa**: o gerador de contrato e o link de contratação passam a vir preenchidos com esses dados, ainda editáveis caso a caso. Contratos já gerados não mudam, porque os dados entram no texto da minuta. Sem o SQL 33, a tela avisa que falta a instalação e o gerador continua funcionando em branco. Testes: `npm run test:settings` (PGlite).

Aplicado em 29/10/2026 no projeto `ylkiyncsqubuxrtwyxwv` pelo usuário, no SQL Editor (a conexão Supabase do Claude Code estava em outra conta). Conferência pela API: a chave de servidor lê a tabela (vazia) e a chave pública recebe 401 ao ler e ao gravar.

## Valores da mensalidade editáveis (SQL 34)

`34-valores-da-mensalidade.sql` tira os preços do código. Cria `billing_prices` (preço mensal equivalente de mensal, trimestral e anual, começando em R$ 59,90 / 54,90 / 49,90) e `clients.custom_monthly_cents` (valor mensal negociado, opcional, por empresa). Também redefine `private.tinutri_contract_guard` (SQL 19), que passa a gravar no `plan_snapshot` o valor negociado da empresa ou, sem ele, o da tabela. Qualquer usuário autenticado lê a tabela; só o Master altera preços e o valor negociado (gatilho `tinutri_custom_price_guard`). Decisão de 09/11/2026: um aumento vale só para contratos gerados depois dele. Contratos e ofertas já gerados mantêm o valor assinado até a renovação. Reaplicar o arquivo não sobrescreve os preços já editados. A Área Master ganha **Assinaturas → Planos e valores → Alterar valores** e o campo **Valor mensal negociado** em *Gerenciar assinatura*; as duas alterações ficam no histórico de atividades. Sem o SQL 34, a lista de assinaturas avisa que falta a instalação. Testes: `npm run test:billing` (PGlite).

Aplicado pelo usuário no projeto `ylkiyncsqubuxrtwyxwv`; conferido pela API em 09/11/2026: `billing_prices` com mensal 5990, trimestral 5490 e anual 4990; `clients.custom_monthly_cents` presente; a chave pública recebe 42501 ao ler a tabela.

## Impressora junto do plano: comodato ou venda (SQL 35)

`35-impressoras.sql` (depois do 34) é a Fase 1 da venda da impressora junto do plano. Cria o catálogo `equipment_models` (preço de venda, adicional mensal de comodato por unidade, valor de reposição; sem exclusão, um modelo sai de linha ao ser desativado) e, em `clients`, a modalidade (`nenhum`, `comodato`, `venda`), o modelo, a quantidade, o valor negociado opcional (mensal no comodato, por unidade na venda) e a permanência mínima do comodato (padrão 12 meses). Redefine de novo `private.tinutri_contract_guard`, que passa a gravar também `service_contracts.equipment_snapshot`; contratos já gerados não mudam. Só o Master altera o catálogo e a impressora da empresa; qualquer usuário autenticado lê o catálogo.

Decisões de 09/11/2026: comodato como adicional mensal, 12 meses de permanência mínima por padrão, catálogo com vários modelos. O contrato (modelo 1.2) ganha a linha "Equipamento" no quadro resumo e o Anexo I (comodato ou compra e venda); as cláusulas são texto inicial para revisão jurídica, como o restante do modelo. Na Fase 1 o aparelho é cobrado **à parte e manualmente**: a cobrança online e a ativação continuam cobrando e conferindo só o valor do sistema. Fase 2: cobrança do aparelho no Asaas. Fase 3: controle de aparelhos por número de série. Venda exige NF-e de produto e comodato, nota de remessa; confirmar com o contador. Testes: `npm run test:billing` (PGlite).

Aplicado pelo usuário no projeto `ylkiyncsqubuxrtwyxwv`; conferido pela API em 09/11/2026: `equipment_models` existe (vazia), as colunas `equipment_*` de `clients` estão presentes (empresas em `nenhum`) e o contrato existente recebeu `equipment_snapshot` `{"mode":"nenhum"}`. O corpo de `tinutri_contract_guard` não foi conferido por hash.

## Foto do usuário no avatar (SQL 36)

`36-foto-do-usuario.sql` cria o bucket privado `avatars` (até 512 KB, JPEG ou WebP) e as políticas de `storage.objects`: cada pessoa só envia, vê, troca e remove o próprio arquivo `<id do usuário>/avatar`. Não cria coluna. O app recorta a foto em quadrado de 256 px antes de enviar e a mostra por link temporário (1 h). Clicar no avatar do topo (painel e Área Master) abre **Adicionar foto / Trocar foto / Remover foto**; no menu do celular a foto só aparece. Sem o SQL 36, o avatar continua com a inicial e o envio informa erro. Testes: `npm run test:avatar` (PGlite).

Aplicado no projeto `ylkiyncsqubuxrtwyxwv`; conferido pela API em 27/11/2026: o bucket `avatars` existe, privado, com limite de 524288 bytes e só `image/jpeg` e `image/webp`; com a chave pública a listagem volta vazia e o envio é recusado pela RLS (403). As políticas com sessão de usuário real não foram conferidas pela API.

## Mural de recados (SQL 37)

`37-mural.sql` cria `board_posts` (recado: autor, título, texto, importante, destino, perfis, validade, encerramento), `board_post_clients` (empresas de cada recado) e `board_reads` (confirmação de leitura). A escrita passa só pelas funções `board_publish`, `board_update`, `board_close` (encerrar ou apagar) e `board_mark_read`; `board_stats` dá a quem escreveu (ou ao Master) quantas pessoas recebem e quantas leram; `claim_board_pushes` (só `service_role`) entrega à função de notificação os recados novos com os destinatários, uma vez.

Regras: a nutricionista publica só para empresas da carteira (`nutritionist_clients`); o Master publica para empresas escolhidas, todos os clientes, as nutricionistas ou todos. Recado para empresa chega a admin da empresa, gerente e operador, ou só aos dois primeiros (`client_roles = 'gestores'`). Encerrado ou vencido sai do mural de quem recebe e continua no histórico de quem escreveu. A tela fica em **Mural** no app (menu lateral; no celular, dentro de Menu, com selo de não lidos), e os recados importantes não lidos aparecem no Início. Testes: `npm run test:board` (PGlite).

Aplicado pelo usuário no projeto `ylkiyncsqubuxrtwyxwv`; conferido em 28/11/2026: as três tabelas existem; a chave pública recebe 401 nas tabelas e em `board_publish` e `claim_board_pushes`. Pela tela, como Master: recado importante para a Gran D Ouro publicado ("0 de 0 pessoas", a empresa ainda não tem usuários), editado (destino travado), encerrado e apagado; o banco ficou sem linhas. Não conferido com usuário de empresa nem com nutricionista reais (ainda não existem).

Pendente: publicar de novo a função `send-alert-push` para o aviso no celular (ela passa a chamar `claim_board_pushes`).
