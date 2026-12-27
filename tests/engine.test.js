const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../assets/js/engine.js');
function start(t) { if (t.format === 'groups' && !t.groups.length) E.drawGroups(t); E.startTournament(t); }

function tournament(teams = 4, format = 'knockout', settings = {}) {
  const t = E.createTournament({ name: 'Campeonato de teste', format, settings: { pairingMode: 'balanced', ...settings } });
  for (let i = 0; i < teams * 2; i++) E.addPlayer(t, `Jogador ${i + 1}`, i < teams);
  E.drawTeams(t); return t;
}
function score(t, m, winner = 0, loserPoints = 10) {
  const rules = E.rulesFor(t, m), set = winner ? [loserPoints, rules.points] : [rules.points, loserPoints];
  E.recordScore(t, m.id, Array.from({ length: (rules.bestOf + 1) / 2 }, () => [...set]));
}
function finish(t) {
  let guard = 1000;
  while (t.status !== 'finished' && guard--) {
    const ready = E.orderedMatches(t).find(m => E.matchReady(t, m));
    assert.ok(ready, 'Deve haver uma partida disponível até terminar.'); score(t, ready);
  }
  assert.ok(guard > 0);
}
function finishGroups(t) {
  for (const m of t.matches.filter(m => m.stage === 'group')) {
    const group = t.groups.find(g => g.id === m.groupId);
    score(t, m, group.teamIds.indexOf(m.teamA) < group.teamIds.indexOf(m.teamB) ? 0 : 1);
  }
}

test('sorteios nunca repetem jogadores nem juntam experientes, com potes completos ou incompletos', () => {
  for (let teams = 2; teams <= 32; teams++) for (let attempt = 0; attempt < 8; attempt++) {
    const t = tournament(teams);
    if (attempt % 2) { t.players[0].experienced = false; E.drawTeams(t); }
    const players = t.teams.flatMap(team => team.playerIds);
    assert.equal(players.length, teams * 2); assert.equal(new Set(players).size, teams * 2);
    for (const team of t.teams) assert.ok(team.playerIds.filter(id => t.players.find(p => p.id === id).experienced).length <= 1);
  }
});
test('sorteio bloqueia número ímpar, poucos jogadores e excesso de experientes', () => {
  const t = E.createTournament({ name: 'Sorteio teste', settings: { pairingMode: 'balanced' } });
  E.addPlayer(t, 'Jogador 1'); E.addPlayer(t, 'Jogador 2'); assert.throws(() => E.drawTeams(t), /pelo menos 4/);
  E.addPlayer(t, 'Jogador 3'); E.addPlayer(t, 'Jogador 4'); E.addPlayer(t, 'Jogador 5'); assert.throws(() => E.drawTeams(t), /par/);
  E.addPlayer(t, 'Jogador 6'); t.players.slice(0, 4).forEach(p => { p.experienced = true; }); assert.throws(() => E.drawTeams(t), /experientes/);
});
test('validação de nomes e alterações desfazem o sorteio', () => {
  const t = tournament();
  assert.throws(() => E.addPlayer(t, 'jogador 1'), /já está/);
  E.addPlayer(t, 'Novo jogador'); assert.equal(t.status, 'draft'); assert.equal(t.teams.length, 0);
});

test('montagem manual mantém os parceiros escolhidos e funciona em grupos e mata-mata', () => {
  for (const format of ['groups', 'knockout']) {
    const t = tournament(4, format);
    const pairs = Array.from({ length: 4 }, (_, i) => [t.players[i].id, t.players[i + 4].id]);
    E.setManualTeams(t, pairs);
    assert.equal(t.status, 'drawn'); assert.deepEqual(t.teams.map(team => team.playerIds), pairs);
    assert.doesNotThrow(() => E.validateStore({ version: E.VERSION, tournaments: [t] }));
    start(t);
    if (format === 'groups') { finishGroups(t); E.generateKnockout(t); }
    finish(t);
    assert.deepEqual(t.teams.map(team => team.playerIds), pairs);
    assert.doesNotThrow(() => E.validateStore({ version: E.VERSION, tournaments: [t] }));
  }
});

test('montagem manual rejeita jogadores repetidos, desconhecidos, ausentes ou dois experientes', () => {
  const t = tournament(4), before = E.clone(t);
  const pairs = Array.from({ length: 4 }, (_, i) => [t.players[i].id, t.players[i + 4].id]);
  for (const invalid of [
    [...pairs.slice(0, 3)],
    [['', pairs[0][1]], ...pairs.slice(1)],
    [['nao-cadastrado', pairs[0][1]], ...pairs.slice(1)],
    [[pairs[0][0], pairs[0][0]], ...pairs.slice(1)],
    [pairs[0], [pairs[0][0], pairs[1][1]], ...pairs.slice(2)],
    [[pairs[0][0], pairs[1][0]], [pairs[0][1], pairs[1][1]], ...pairs.slice(2)]
  ]) {
    assert.throws(() => E.setManualTeams(t, invalid));
    assert.deepEqual(t, before, 'Erros não devem apagar as duplas anteriores.');
  }
});

test('montagem manual exige total par e mínimo de jogadores, aceitando duplas sem experientes', () => {
  const t = E.createTournament({ name: 'Duplas manuais' });
  for (const name of ['Jogador A', 'Jogador B']) E.addPlayer(t, name);
  assert.throws(() => E.setManualTeams(t, []), /pelo menos 4/);
  for (const name of ['Jogador C', 'Jogador D', 'Jogador E']) E.addPlayer(t, name);
  assert.throws(() => E.setManualTeams(t, []), /par/);
  E.addPlayer(t, 'Jogador F');
  const pairs = [0, 2, 4].map(i => [t.players[i].id, t.players[i + 1].id]);
  E.setManualTeams(t, pairs); assert.equal(t.teams.length, 3);
});

test('é possível alternar entre sorteio e montagem manual apenas antes do início', () => {
  const t = tournament(), pairs = Array.from({ length: 4 }, (_, i) => [t.players[i].id, t.players[i + 4].id]);
  E.setManualTeams(t, pairs); t.settings.pairingMode = 'balanced'; E.drawTeams(t); E.setManualTeams(t, [...pairs].reverse());
  assert.deepEqual(t.teams.map(team => team.playerIds), [...pairs].reverse());
  start(t); const started = E.clone(t);
  assert.throws(() => E.setManualTeams(t, pairs), /depois/); assert.deepEqual(t, started);
  finish(t); assert.throws(() => E.setManualTeams(t, pairs), /depois/);
});
test('chaves de 2 a 32 duplas terminam, inclusive com folgas e bronze', () => {
  for (let n = 2; n <= 32; n++) {
    const t = tournament(n); start(t); finish(t);
    const podium = E.podium(t); assert.ok(podium.first); assert.ok(podium.second); assert.notEqual(podium.first, podium.second);
    if (n >= 4) { assert.ok(podium.third); assert.equal(new Set(Object.values(podium)).size, 3); }
    else assert.equal(podium.third, null);
    const games = t.matches.filter(m => !m.bye);
    assert.equal(games.length, n - 1 + Number(n >= 4));
    assert.equal(E.stats(t).reduce((sum, row) => sum + row.played, 0), games.length * 2);
    assert.doesNotThrow(() => E.validateStore({ version: E.VERSION, tournaments: [t] }));
  }
});
test('chave com 16 duplas oferece oitavas, quartas, semifinais, final e bronze', () => {
  const t = tournament(16); start(t);
  assert.deepEqual([...new Set(t.matches.map(m => E.roundName(t, m)))], ['Oitavas de final', 'Quartas de final', 'Semifinal', 'Final', 'Disputa de 3º lugar']);
});
test('bronze deve ser concluído para finalizar; pode ser desativado', () => {
  const t = tournament(); start(t);
  t.matches.filter(m => m.stage === 'knockout').forEach(m => score(t, m));
  assert.equal(t.status, 'active'); score(t, t.matches.find(m => m.stage === 'third')); assert.equal(t.status, 'finished');
  const without = tournament(4, 'knockout', { thirdPlace: false }); start(without); finish(without); assert.equal(E.podium(without).third, null);
});
test('grupos têm todos os confrontos uma vez e vagas cruzadas nas semifinais', () => {
  const t = tournament(8, 'groups'); start(t);
  assert.equal(t.groups.length, 2); assert.equal(t.matches.length, 12);
  for (const g of t.groups) {
    const games = t.matches.filter(m => m.groupId === g.id), pairs = games.map(m => [m.teamA, m.teamB].sort().join(':'));
    assert.equal(new Set(pairs).size, 6);
  }
  assert.throws(() => E.generateKnockout(t), /Conclua/);
  finishGroups(t); const [a, b] = t.groups.map(g => E.standings(t, g.id)); E.generateKnockout(t);
  const semis = t.matches.filter(m => m.stage === 'knockout' && m.round === 0);
  assert.deepEqual([semis[0].teamA, semis[0].teamB], [a[0].teamId, b[1].teamId]);
  assert.deepEqual([semis[1].teamA, semis[1].teamB], [b[0].teamId, a[1].teamId]);
  finish(t); assert.equal(t.status, 'finished');
});
test('grupos ímpares e desiguais geram todos os jogos sem dupla repetida na rodada', () => {
  for (const n of [3, 5, 6, 7, 9]) {
    const t = tournament(n, 'groups'); start(t);
    for (const g of t.groups) {
      const games = t.matches.filter(m => m.groupId === g.id), count = g.teamIds.length;
      assert.equal(games.length, count * (count - 1) / 2);
      for (const r of new Set(games.map(m => m.round))) {
        const participants = games.filter(m => m.round === r).flatMap(m => [m.teamA, m.teamB]);
        assert.equal(new Set(participants).size, participants.length);
      }
    }
    finishGroups(t); E.generateKnockout(t); finish(t);
  }
});
test('configurações de grupo impossíveis são bloqueadas antes do início', () => {
  const t = tournament(4, 'groups', { groupCount: 2, qualifiers: 2 }); assert.throws(() => start(t), /mais duplas/); assert.equal(t.status, 'drawn');
  const one = tournament(4, 'groups', { groupCount: 1, qualifiers: 1 }); assert.throws(() => start(one), /pelo menos duas/);
});
test('placares exigem pontos, vantagem, conclusão exata e número correto de sets', () => {
  const rules = { points: 18, winBy: 2, bestOf: 1 };
  for (const invalid of [[[17, 15]], [[18, 17]], [[20, 16]], [[18, 18]], [[-1, 18]], [[18.5, 10]], [[18, '10']], [[19, 16]]]) assert.throws(() => E.validateScores(invalid, rules));
  assert.equal(E.validateScores([[18, 16]], rules), 0); assert.equal(E.validateScores([[18, 20]], rules), 1);
  assert.equal(E.validateScores([[18, 17]], { ...rules, winBy: 1 }), 0);
  assert.throws(() => E.validateScores([[18, 10]], { ...rules, bestOf: 3 }), /2 set/);
  assert.throws(() => E.validateScores([[18, 10], [18, 10], [10, 18]], { ...rules, bestOf: 3 }), /depois/);
  assert.equal(E.validateScores([[18, 10], [9, 18], [20, 18]], { ...rules, bestOf: 3 }), 0);
});
test('a final usa regras próprias e estatísticas somam pontos de todos os sets', () => {
  const t = tournament(2, 'knockout', { points: 18, bestOf: 3, finalPoints: 21, finalBestOf: 1 }); start(t);
  const final = E.finalMatch(t); assert.deepEqual(E.rulesFor(t, final), { points: 21, bestOf: 1, winBy: 2, thirdSetPoints: 15, cap: null });
  E.recordScore(t, final.id, [[21, 17]]); assert.equal(E.stats(t).find(r => r.teamId === final.winner).pointsFor, 21);
  const three = tournament(2, 'knockout', { finalBestOf: 3 }); start(three);
  E.recordScore(three, E.finalMatch(three).id, [[18, 10], [12, 18], [15, 13]]);
  assert.equal(E.stats(three).find(r => r.teamId === E.finalMatch(three).winner).pointsFor, 45);
});

test('apenas o terceiro set vai até 15, respeitando a vantagem e a pontuação dos dois primeiros', () => {
  for (const points of [18, 21]) {
    const rules = { points, winBy: 2, bestOf: 3 };
    const opening = [[points, 10], [10, points]];
    assert.equal(E.validateScores([...opening, [15, 13]], rules), 0);
    assert.equal(E.validateScores([...opening, [15, 17]], rules), 1);
    assert.throws(() => E.validateScores([...opening, [14, 12]], rules), /set 3.*15 pontos/);
    assert.throws(() => E.validateScores([...opening, [points, 10]], rules), /set 3.*15 pontos/);
    assert.throws(() => E.validateScores([...opening, [15, 14]], rules), /vantagem/);
    assert.equal(E.validateScores([...opening, [15, 14]], { ...rules, winBy: 1 }), 0);
    assert.throws(() => E.validateScores([[15, 10], [10, points], [15, 13]], rules), /set 1/);
    assert.throws(() => E.validateScores([[points, 10], [10, 15], [15, 13]], rules), /set 2/);
    assert.equal(E.validateScores([[points, 10], [points, 12]], rules), 0);
  }
});

test('terceiro set até 15 vale para grupos, eliminatórias, bronze e final', () => {
  const t = tournament(8, 'groups', { bestOf: 3, finalPoints: 21, finalBestOf: 3 });
  start(t); finishGroups(t); E.generateKnockout(t);
  for (const m of E.orderedMatches(t).filter(m => !m.resolved)) {
    const rules = E.rulesFor(t, m);
    E.recordScore(t, m.id, [[rules.points, 10], [10, rules.points], [15, 13]]);
    assert.equal(m.thirdSetPoints, 15);
  }
  const group = t.matches.find(m => m.stage === 'group');
  E.recordScore(t, group.id, [[18, 10], [10, 18], [15, 13]]);
  assert.equal(group.scores[2][0], 15);
  assert.doesNotThrow(() => E.validateStore({ version: E.VERSION, tournaments: [t] }));
});

test('migracao preserva terceiros sets antigos e aceita backup v2', () => {
  const legacy = require('./fixtures/legacy-v1.json');
  const original = E.clone(legacy), migrated = E.validateStore(legacy);
  assert.equal(migrated.version, E.VERSION);
  assert.deepEqual(legacy, original);
  const oldFinal = E.finalMatch(migrated.tournaments.at(-1));
  assert.deepEqual(oldFinal.scores[2], [18, 10]);
  assert.equal(oldFinal.rules.thirdSetPoints, 18);
  assert.deepEqual(E.validateStore(migrated), migrated);
});
test('empate total precisa de decisão explícita; desempate não duplica duplas', () => {
  const t = tournament(3, 'groups'); start(t);
  const ids = t.groups[0].teamIds;
  for (const m of t.matches) { const a = ids.indexOf(m.teamA), b = ids.indexOf(m.teamB); score(t, m, (a + 1) % 3 === b ? 0 : 1); }
  assert.equal(E.unresolvedTies(t, t.groups[0].id).length, 1); assert.throws(() => E.generateKnockout(t), /empate/);
  assert.throws(() => E.setTieBreak(t, t.groups[0].id, [ids[0], ids[0], ids[1]]), /única/);
  E.setTieBreak(t, t.groups[0].id, [...ids].reverse()); E.generateKnockout(t); finish(t);
});
test('correção de semifinal apaga apenas final e bronze dependentes', () => {
  const t = tournament(8); start(t); finish(t);
  const semis = t.matches.filter(m => E.roundName(t, m) === 'Semifinal'), changed = semis[0];
  const siblingScores = JSON.stringify(semis[1].scores), quarters = JSON.stringify(t.matches.filter(m => m.round === 0));
  assert.equal(E.correctionImpact(t, changed), 2);
  score(t, changed, changed.winner === changed.teamA ? 1 : 0);
  assert.equal(t.status, 'active'); assert.equal(JSON.stringify(semis[1].scores), siblingScores);
  assert.equal(JSON.stringify(t.matches.filter(m => m.round === 0)), quarters);
  assert.equal(E.finalMatch(t).resolved, false); assert.equal(t.matches.find(m => m.stage === 'third').resolved, false);
  finish(t); assert.doesNotThrow(() => E.validateStore({ version: E.VERSION, tournaments: [t] }));
});
test('corrigir grupos remove mata-mata; salvar o mesmo placar não apaga nada', () => {
  const t = tournament(8, 'groups'); start(t); finishGroups(t); E.generateKnockout(t); finish(t);
  const groupMatch = t.matches[0], before = E.clone(t);
  E.recordScore(t, groupMatch.id, groupMatch.scores); assert.deepEqual(t, before);
  score(t, groupMatch, groupMatch.winner === groupMatch.teamA ? 1 : 0);
  assert.equal(t.bracketGenerated, false); assert.equal(t.matches.length, 12); assert.equal(t.status, 'active');
  assert.equal(t.matches.filter(m => m.resolved).length, 12);
});
test('backup valida estados de todas as fases e rejeita corrupção, IDs injetados e referências circulares', () => {
  const t = tournament(8, 'groups');
  for (const action of [() => {}, () => start(t), () => finishGroups(t), () => E.generateKnockout(t), () => finish(t)]) { action(); assert.doesNotThrow(() => E.validateStore({ version: E.VERSION, tournaments: [t] })); }
  const payload = { version: E.VERSION, tournaments: [t] }, bad = E.clone(payload);
  bad.tournaments[0].id = '\"><img src=x onerror=alert(1)>';
  assert.throws(() => E.validateStore(bad), /Identificador/);
  const circular = E.clone(payload); circular.tournaments[0].matches[0].sourceA = { matchId: circular.tournaments[0].matches[0].id, result: 'winner' }; assert.throws(() => E.validateStore(circular), /circular/);
  const invalidScore = E.clone(payload); invalidScore.tournaments[0].matches[0].scores = [[1, 1]]; assert.throws(() => E.validateStore(invalidScore));
  const duplicate = E.clone(payload); duplicate.tournaments[0].teams[1].playerIds = [...duplicate.tournaments[0].teams[0].playerIds]; assert.throws(() => E.validateStore(duplicate), /jogador repetido/);
  assert.throws(() => E.validateStore({ version: 99, tournaments: [] }), /versão/);
});
