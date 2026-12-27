# Feras Futevôlei

Aplicação em **HTML, CSS e JavaScript puro**, sem frameworks, instalação de pacotes, login ou banco de dados. Projetada primeiro para celular, com adaptação para notebook.

## Abrir e editar

Abra `index.html` no navegador ou use a extensão Live Server do seu editor. Com Node instalado, também pode executar `node server.js` nesta pasta e abrir `http://127.0.0.1:4173`.

- `index.html`: estrutura da página e ícones SVG.
- `assets/css/styles.css`: visual e regras para diferentes tamanhos de tela.
- `assets/js/engine.js`: regras do sorteio, classificação, placares e chaveamento.
- `assets/js/football-engine.js`: times, reservas, gols, pênaltis e campeonatos de futebol.
- `assets/js/football-ui.js`: telas de futebol, society, futsal e peladas.
- `assets/js/app.js`: telas, formulários e salvamento no localStorage.

O campeonato que aparece no primeiro acesso é uma **demonstração identificada**, com nomes e resultados fictícios. Você pode explorá-lo, excluí-lo ou criar o seu próprio campeonato.

## Funcionalidades

### Futebol, society e futsal

Use **Criar → Campeonato de futebol** ou **Sortear times / Pelada rápida** na tela inicial. A modalidade é escolhida na configuração; as sugestões de 11, 7 e 5 jogadores por time incluem o goleiro e podem ser alteradas.

- **Pelada rápida:** escolha quantos jogadores vão em cada time e cadastre os nomes. A quantidade de times completos é calculada automaticamente e atualizada conforme a lista muda; quem sobrar fica como reserva. Exemplo: 18 nomes, com 5 por time, formam 3 times e 3 reservas. Quando houver pelo menos dois times completos, sorteie ou monte manualmente. O resultado pode ser conferido e refeito antes da confirmação. Também é possível parar aqui e usar só a lista dos times. Peladas antigas já sorteadas mantêm seus times; ao refazer o sorteio, passam ao cálculo automático.
- **Formação nas peladas:** sorteio livre ou montagem manual, sem níveis de jogadores. Marque os goleiros para distribuí-los entre os times. Se faltarem goleiros, o sorteio continua; não há criação de jogadores fictícios. Níveis de backups antigos não influenciam novos sorteios de peladas.
- **Formação nos campeonatos com jogadores:** além do sorteio livre e da montagem manual, há sorteio equilibrado pelos níveis de 1 a 5 informados por você. O equilíbrio usa os níveis disponíveis e não garante totais idênticos.
- **Reservas:** quem excede as vagas aparece em uma lista separada. A montagem manual permite trocar um reserva por um jogador, mudar os parceiros e nomear os times antes do início. Cada jogador aparece uma única vez.
- **Jogos da pelada:** ao começar, o primeiro jogo fica pronto. Use **Novo jogo** para escolher os próximos adversários, inclusive repetir um confronto. Registre gols e empates. Remova jogos pendentes que não vão acontecer e use **Encerrar pelada** ao terminar. O histórico e as estatísticas continuam salvos.
- **Prioridade de chegada (opcional):** ative **Priorizar ordem de chegada** ao criar ou configurar a pelada. Registre quem já chegou no cadastro individual, pela lista (marcando que todos chegaram na ordem informada), ou pelo botão **Chegou**. A presença não é presumida para os nomes já cadastrados. **Ajustar ordem de chegada** permite corrigir a ordem antes de começar; alterações desfazem os times preparados, com aviso.
- **Primeiro jogo:** só os presentes entram na formação. Os primeiros que completam dois times disputam o primeiro jogo; o sorteio escolhe os parceiros dentro desse grupo. Os próximos presentes formam os times seguintes por blocos, sem furar a fila. Goleiros só são distribuídos entre os jogadores que têm a vez. A montagem manual também respeita essa prioridade.
- **Fila da pelada:** com prioridade ativada, **Novo jogo** chama os dois primeiros times da fila e os coloca no fim ao agendar a partida. Remover um jogo pendente devolve seus times ao início; corrigir placares não roda a fila outra vez. A fila fica visível nas abas Resumo e Jogos e é salva no backup.
- **Chegadas depois do início:** jogadores que já estavam cadastrados podem ser marcados como presentes. Ao completar um novo time, ele entra no fim da fila, preservando os times e resultados anteriores. Os presentes que ainda não completam um time aparecem separadamente dos que não chegaram. Depois do início, a ordem registrada fica preservada.
- **Campeonatos:** cadastre times prontos apenas pelo nome ou forme times com jogadores. Escolha mata-mata direto ou grupos seguidos de eliminatórias. Os grupos podem ser montados ou sorteados, sem repetições ou times sobrando.
- **Resultados:** placar por gols; empates permitidos nos grupos e peladas. Em eliminatórias e na disputa de terceiro, um empate exige um vencedor nos pênaltis. Pênaltis não entram no saldo de gols.
- **Classificação:** pontos, saldo de gols e gols pró, nessa ordem; empate restante resolvido manualmente. Pontos por vitória e empate podem ser configurados nos campeonatos. Cruzamento por colocação ou sorteio livre; terceiro lugar opcional.
- **Correções:** alterar um resultado dos grupos remove as eliminatórias já geradas, com aviso. Corrigir uma semifinal apaga os resultados dependentes, preservando os demais.

O início bloqueia alterações nos participantes e nas configurações, mas permite registrar chegadas de jogadores já cadastrados quando a prioridade está ativa. As peladas usam partidas acrescentadas por você; não há cronômetro, regra de vencedor permanecer em campo ou sincronização entre aparelhos. A prioridade é desativada por padrão, preservando peladas antigas.

### Futevôlei

- Cadastro individual ou por lista, com marcação manual de jogadores experientes.
- Modelos **Prata**, **Ouro** e **Personalizado**. São configurações iniciais editáveis, sem cadastrar jogadores ou exigir uma quantidade fixa de atletas.
- Sorteio livre, que permite dois experientes juntos, ou entre duas listas de mesmo tamanho. A marcação de experiente identifica a lista A; os demais jogadores ficam na lista B. Cada dupla recebe um jogador de cada lista.
- Montagem manual em **Jogadores e duplas → Montar duplas manualmente**, com opção de separar experientes ativada por padrão. Cada jogador aparece uma única vez. É possível editar duplas sorteadas até começar. Cancelar preserva os dados anteriores.
- Mata-mata direto ou grupos com classificação para a final ou eliminatórias. Grupos sorteados ou montados manualmente, com quantidades equilibradas (diferença máxima de uma dupla), salvos antes do início. Nenhuma dupla fica de fora ou se repete.
- Prévia para confirmar ou refazer os sorteios de duplas, grupos e confrontos entre classificados. A confirmação salva o resultado do sorteio; recarregar não o refaz.
- Regras próprias para grupos, oitavas e anteriores, quartas, semifinais, terceiro lugar e final. Cada fase aceita set único ou melhor de três, pontos dos dois primeiros sets, pontos do terceiro (inicialmente 15), vantagem mínima e teto opcional. No teto, basta um ponto de diferença; antes dele, vale a vantagem configurada. O teto deve comportar as pontuações-alvo da fase.
- Registro do resultado ao terminar o jogo, com validação de placar e avanço automático no mata-mata.
- Critérios de classificação selecionáveis e ordenados: vitórias, saldo de sets, saldo de pontos e pontos marcados. Nenhum critério extra é aplicado. Empates restantes exigem uma ordem manual antes de gerar os confrontos.
- Cruzamento por colocação ou sorteio livre entre classificados, que pode juntar adversários do mesmo grupo.
- Chave com avanços automáticos quando necessário, terceiro lugar opcional e pódio das posições disputadas. Duas posições quando não há disputa de bronze.
- Correção de resultados com aviso e invalidação dos resultados que dependem da alteração. Corrigir grupos depois de gerar o mata-mata remove o mata-mata inteiro para que seja gerado novamente com a classificação correta.
- Histórico, estatísticas por dupla, exportação e restauração de backup JSON.

O fluxo é **configurar → cadastrar jogadores → definir duplas → definir grupos (quando houver) → conferir → começar**. Regras e participantes podem ser ajustados antes do início. Depois, ficam disponíveis o registro e a correção dos resultados.

### Modelos iniciais

| Regra | Prata | Ouro |
|---|---|---|
| Duplas | Sorteio entre duas listas | Sorteio livre |
| Grupos | 2 grupos, 2 vagas por grupo | 1 grupo, 2 vagas |
| Pontuação nos grupos | Set único até 12, vantagem 2, teto 15 | Melhor de três, 18/18/15, vantagem 2, sem teto |
| Eliminatórias | Semifinais e bronze até 15; final até 18; set único, vantagem 2, sem teto | Final em melhor de três, 18/18/15, vantagem 2, sem teto |
| Classificação | Vitórias, saldo de pontos, pontos marcados | Vitórias, saldo de sets, saldo de pontos |

Ambos começam com cruzamento por colocação e desempate restante manual. Na referência de 16 jogadores, o Prata tem 16 jogos. Com 8 jogadores, o Ouro tem sete. É possível alterar as quantidades e as regras; os grupos precisam ter mais duplas que vagas de classificação. Premiação e pagamentos não fazem parte do sistema.

## Dados locais

Os dados ficam na chave `quadra.campeonatos.v1` do localStorage, por navegador e endereço. Celular, notebook, arquivo local e site publicado têm armazenamentos separados. Para transferir dados, exporte em **Backup** e restaure no outro aparelho. A restauração substitui os dados atuais após confirmação.

O conteúdo e os backups usam a versão 3, incluindo todas as modalidades e peladas no mesmo arquivo. O sistema também lê as versões 1 e 2, preservando duplas, grupos, confrontos, critérios e resultados, inclusive terceiros sets históricos com pontuação diferente. A chave de armazenamento e o endereço publicado permanecem os mesmos. Backups novos devem ser abertos nesta versão atualizada do sistema.

Não há sincronização entre aparelhos. Limpar os dados do navegador ou usar navegação privada pode apagar o salvamento. Se o navegador bloquear ou esgotar o armazenamento, a interface avisa e permite exportar os dados da sessão. Mantenha um backup.

## Verificações e publicação estática

Execute `node --test tests/*.test.js` para verificar as regras. Execute `node build.js` para copiar os arquivos da aplicação para `dist/`, sem compilação nem dependências. Essa pasta pode ser hospedada como um site estático. O Node é opcional para usar a aplicação e serve apenas para o servidor local, a cópia de arquivos e os testes.

Execute `node tests/browser-check.js` com Chrome ou Edge instalado para conferir os formulários reais, Prata e Ouro, peladas, times prontos, reservas, montagem manual, empates e pênaltis, correções, pódio, persistência, importação/exportação de backups mistos e telas de 320 a 1536 pixels. As capturas ficam na pasta temporária informada ao terminar.

## Organização da pasta

- `index.html`: entrada do site; pode abrir diretamente no navegador.
- `assets/css/`: estilos.
- `assets/js/`: interface e regras, em JavaScript puro.
- `tests/`: verificações e exemplo de backup antigo para testar compatibilidade.
- `build.js` e `server.js`: ferramentas opcionais para gerar a publicação e visualizar localmente.
- `.openai/`: configuração da hospedagem existente.
- `.git/`: histórico de versões.

`dist/` é gerada por `npm run build`; não precisa ficar guardada no projeto. Arquivos compactados de publicação também podem ser recriados.
