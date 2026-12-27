const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../assets/js/engine.js');
const legacy = require('./fixtures/legacy-v1.json');

function make(template = 'silver', count = template === 'gold' ? 8 : 16, settings = {}) {
  const preset = E.getTemplate(template);
  const t = E.createTournament({ name: preset.name || 'Personalizado', template, settings });
  for (let i = 0; i < count; i++) E.addPlayer(t, `Atleta ${i + 1}`, template === 'gold' || i < count / 2);
  return t;
}
function prepare(t) { E.drawTeams(t); if (t.format === 'groups') E.drawGroups(t); E.startTournament(t); }
function result(t, m, winner = 0) {
  const rule = E.rulesFor(t, m), loser = Math.min(10, rule.points - rule.winBy);
  const score = winner === 0 ? [rule.points, loser] : [loser, rule.points];
  E.recordScore(t, m.id, Array.from({length:(rule.bestOf + 1) / 2},()=>[...score]));
}
function finishGroups(t) {
  for (const m of t.matches.filter(m=>m.stage === 'group')) {
    const g = t.groups.find(g=>g.id === m.groupId);
    result(t,m,g.teamIds.indexOf(m.teamA) < g.teamIds.indexOf(m.teamB) ? 0 : 1);
  }
}
function finish(t) {
  for (const m of E.orderedMatches(t)) if (E.matchReady(t,m)) result(t,m);
  assert.equal(t.status,'finished');
}
function roundTrip(t) { return E.validateStore(JSON.parse(JSON.stringify({version:E.VERSION,tournaments:[t]}))).tournaments[0]; }

test('modelos são cópias editáveis, sem nomes fictícios nem quantidade obrigatória', () => {
  const silver = make('silver',12);
  assert.equal(silver.players.length,12); E.drawTeams(silver); E.drawGroups(silver);
  const gold = E.createTournament({name:'Ouro customizado',template:'gold'});
  assert.equal(gold.players.length,0); assert.equal(gold.settings.phaseRules.group.bestOf,3);
  const preset = E.getTemplate('silver'); preset.settings.phaseRules.group.points=9;
  assert.equal(E.getTemplate('silver').settings.phaseRules.group.points,12);
  assert.equal(E.getTemplate('custom').settings.phaseRules.group.points,18);
});

test('Prata gera 16 jogos, duplas entre listas e regras próprias em cada fase', () => {
  const t = make(); prepare(t);
  assert.equal(t.groups.length,2); assert.ok(t.groups.every(g=>g.teamIds.length===4));
  assert.equal(t.matches.length,12);
  for (const team of t.teams) assert.equal(team.playerIds.filter(id=>t.players.find(p=>p.id===id).experienced).length,1);
  assert.equal(t.matches[0].rules.points,12); assert.equal(t.matches[0].rules.cap,15);
  finishGroups(t); const rankings=t.groups.map(g=>E.standings(t,g.id)); E.generateKnockout(t);
  assert.equal(t.matches.length,16);
  const semis=t.matches.filter(m=>m.stage==='knockout'&&E.phaseFor(t,m)==='semi');
  assert.deepEqual([semis[0].teamA,semis[0].teamB],[rankings[0][0].teamId,rankings[1][1].teamId]);
  for(const m of t.matches.filter(m=>m.stage!=='group')){
    assert.equal(m.rules.points,E.phaseFor(t,m)==='final'?18:15); assert.equal(m.rules.bestOf,1); assert.equal(m.rules.cap,null);
  }
  finish(t); assert.ok(E.podium(t).third); assert.deepEqual(roundTrip(t),t);
});

test('teto dos grupos aceita 15 a 14, mas rejeita vantagem insuficiente antes do teto e pontos extras', () => {
  const rule=E.getTemplate('silver').settings.phaseRules.group;
  for(const score of [[12,0],[12,10],[13,11],[14,12],[15,13],[15,14],[14,15]]) assert.doesNotThrow(()=>E.validateScores([score],rule));
  for(const score of [[11,9],[12,11],[13,12],[14,13],[15,10],[16,14],[16,15],[15,15]]) assert.throws(()=>E.validateScores([score],rule));
  assert.doesNotThrow(()=>E.validateScores([[1000,998]],E.getTemplate('silver').settings.phaseRules.semi));
  assert.throws(()=>E.validateRule({...rule,cap:11}));
  assert.throws(()=>E.validateRule({...rule,bestOf:3,thirdSetPoints:16}));
});

test('Ouro permite todos os experientes, gera sete partidas e não cria bronze', () => {
  const t=make('gold'); prepare(t);
  assert.equal(t.groups.length,1); assert.equal(t.matches.length,6);
  for(const team of t.teams) assert.ok(team.playerIds.every(id=>t.players.find(p=>p.id===id).experienced));
  finishGroups(t); E.generateKnockout(t); assert.equal(t.matches.length,7);
  assert.equal(t.matches.filter(m=>m.stage==='knockout').length,1);
  assert.equal(t.matches.filter(m=>m.stage==='third').length,0);
  const final=E.finalMatch(t);
  assert.throws(()=>E.recordScore(t,final.id,[[18,10]]),/2 set/);
  E.recordScore(t,final.id,[[18,10],[12,18],[15,13]]);
  assert.equal(t.status,'finished'); assert.equal(E.podium(t).third,null);
  assert.deepEqual(roundTrip(t),t);
});

test('sorteio entre duas listas exige tamanhos iguais; sorteio livre ignora a experiência', () => {
  const t=make(); t.players[0].experienced=false; const before=E.clone(t);
  assert.throws(()=>E.drawTeams(t),/mesma quantidade/); assert.deepEqual(t,before);
  t.settings.pairingMode='free'; t.players.forEach(p=>{p.experienced=true}); E.drawTeams(t);
  assert.equal(t.teams.length,8); assert.doesNotThrow(()=>roundTrip(t));
});

test('pódio não atribui terceiro lugar por uma passagem sem adversário', () => {
  const t=make('custom',6); t.format='knockout'; t.settings.crossing='random'; prepare(t); finish(t);
  assert.ok(t.matches.find(m=>m.stage==='third').bye);
  assert.equal(E.podium(t).third,null);
  assert.equal(t.drawHistory.at(-1).type,'knockout');
  assert.deepEqual(roundTrip(t),t);
});

test('montagem manual permite ou separa experientes conforme a opção e continua impedindo repetições', () => {
  const t=make('gold'), pairs=Array.from({length:4},(_,i)=>[t.players[i*2].id,t.players[i*2+1].id]);
  assert.throws(()=>E.setManualTeams(t,pairs),/experientes/);
  E.setManualTeams(t,pairs,{separateExperienced:false});
  assert.equal(t.settings.pairingMode,'manual'); assert.equal(t.settings.separateExperienced,false);
  assert.deepEqual(t.teams.map(team=>team.playerIds),pairs); assert.doesNotThrow(()=>roundTrip(t));
  assert.throws(()=>E.setManualTeams(t,[pairs[0],pairs[0],pairs[2],pairs[3]],{separateExperienced:false}),/única dupla/);
});

test('grupos manuais e sorteados são equilibrados, completos e salvos antes do início', () => {
  const t=make('custom',14,{groupCount:2}); E.drawTeams(t);
  assert.deepEqual(E.groupCapacities(t),[4,3]); assert.throws(()=>E.startTournament(t),/grupos/);
  const ids=t.teams.map(team=>team.id); E.setGroups(t,[ids.slice(0,4),ids.slice(4)]);
  assert.equal(t.matches.length,0); assert.deepEqual(roundTrip(t),t);
  const saved=E.clone(t);
  assert.throws(()=>E.setGroups(t,[[ids[0],ids[1],ids[2],ids[3]],[ids[0],ids[5],ids[6]]]),/única/);
  assert.throws(()=>E.setGroups(t,[ids.slice(0,5),ids.slice(5)]),/equilibradas/);
  assert.deepEqual(t,saved);
  E.drawGroups(t); assert.equal(t.groupMethod,'random'); assert.equal(t.drawHistory.at(-1).type,'groups');
  E.startTournament(t); assert.equal(t.matches.length,9);
  assert.throws(()=>E.drawGroups(t),/antes do início/);
});

test('configurações preservam duplas quando possível e ficam travadas depois do início', () => {
  const t=make(); E.drawTeams(t); E.drawGroups(t); const teams=E.clone(t.teams), groups=E.clone(t.groups);
  const data=()=>({name:t.name,date:t.date,location:t.location,format:t.format,template:t.template,settings:E.clone(t.settings)});
  const edited=data(); edited.settings.phaseRules.final.points=21; E.configureTournament(t,edited);
  assert.deepEqual(t.teams,teams); assert.deepEqual(t.groups,groups);
  const other=data(); other.settings.groupCount=1; E.configureTournament(t,other);
  assert.deepEqual(t.teams,teams); assert.equal(t.groups.length,0);
  const free=data(); free.settings.pairingMode='free'; E.configureTournament(t,free); assert.equal(t.teams.length,0);
  E.drawTeams(t); E.drawGroups(t); E.startTournament(t);
  assert.throws(()=>E.configureTournament(t,data()),/quando o campeonato começa/);
});

test('ordem dos critérios muda a classificação e nenhum critério escondido resolve os empates', () => {
  const t=make('gold'); E.drawTeams(t); E.setGroups(t,[t.teams.map(team=>team.id)]); E.startTournament(t);
  const ids=t.groups[0].teamIds;
  const plans={
    '0-1':[[18,16],[18,16]], '0-2':[[18,16],[18,16]], '0-3':[[18,16],[0,18],[0,15]],
    '1-2':[[18,0],[0,18],[15,0]], '1-3':[[18,0],[0,18],[15,0]], '2-3':[[18,0],[18,0]]
  };
  for(const m of t.matches){const a=ids.indexOf(m.teamA),b=ids.indexOf(m.teamB);const scores=plans[[a,b].sort().join('-')];E.recordScore(t,m.id,a<b?scores:scores.map(s=>[s[1],s[0]]));}
  assert.deepEqual(E.standings(t,t.groups[0].id).slice(0,2).map(r=>r.teamId),[ids[0],ids[1]]);
  t.settings.rankingCriteria=['wins','difference'];
  assert.deepEqual(E.standings(t,t.groups[0].id).slice(0,2).map(r=>r.teamId),[ids[1],ids[0]]);
  t.settings.rankingCriteria=['wins'];
  assert.ok(E.unresolvedTies(t,t.groups[0].id).some(tie=>tie.includes(ids[0])&&tie.includes(ids[1])));
  assert.throws(()=>E.generateKnockout(t),/empate/);
  const order=E.standings(t,t.groups[0].id).map(r=>r.teamId); E.setTieBreak(t,t.groups[0].id,order); E.generateKnockout(t);
  assert.doesNotThrow(()=>roundTrip(t));
});

test('sorteio dos classificados persiste exatamente os confrontos e a lista sorteada', () => {
  const t=make('silver',16,{crossing:'random'}); prepare(t); finishGroups(t); E.generateKnockout(t);
  const selected=t.drawHistory.at(-1).selection;
  const qualified=t.groups.flatMap(g=>E.standings(t,g.id).slice(0,2).map(r=>r.teamId));
  assert.deepEqual([...selected].sort(),[...qualified].sort());
  const first=t.matches.filter(m=>m.stage==='knockout'&&m.round===0);
  assert.deepEqual(first.flatMap(m=>[m.teamA,m.teamB]),[selected[0],selected[3],selected[1],selected[2]]);
  const restored=roundTrip(t); assert.deepEqual(restored.matches,t.matches); assert.deepEqual(restored.drawHistory,t.drawHistory);
  const group=t.matches.find(m=>m.stage==='group'); result(t,group,group.winner===group.teamA?1:0);
  assert.equal(t.bracketGenerated,false); assert.ok(t.matches.every(m=>m.stage==='group'));
});

test('terceiro set e teto são configuráveis por fase e a partida guarda sua regra efetiva', () => {
  const t=make('gold'); t.settings.phaseRules.final={points:21,bestOf:3,thirdSetPoints:11,winBy:2,cap:25};
  prepare(t); finishGroups(t); E.generateKnockout(t); const final=E.finalMatch(t);
  assert.throws(()=>E.recordScore(t,final.id,[[21,10],[10,21],[15,10]]),/set 3.*11 pontos/);
  E.recordScore(t,final.id,[[21,10],[10,21],[11,9]]);
  assert.equal(final.rules.thirdSetPoints,11); assert.equal(final.rules.cap,25);
  assert.deepEqual(roundTrip(t),t);
  assert.doesNotThrow(()=>E.validateScores([[25,24],[10,21],[11,9]],final.rules));
  assert.throws(()=>E.validateScores([[26,24],[10,21],[11,9]],final.rules));
});

test('backup v1 migra sem alterar resultados, duplas, grupos, critérios ou regras históricas', () => {
  const original=E.clone(legacy), migrated=E.validateStore(legacy);
  assert.deepEqual(legacy,original); assert.equal(migrated.version,E.VERSION);
  legacy.tournaments.forEach((old,i)=>{
    const now=migrated.tournaments[i];
    assert.deepEqual(now.teams,old.teams); assert.deepEqual(now.groups,old.groups); assert.equal(now.status,old.status);
    assert.deepEqual(now.settings.rankingCriteria,['wins','difference','pointsFor']); assert.equal(now.settings.pairingMode,'balanced');
    old.matches.forEach((game,j)=>{const next=E.clone(now.matches[j]);delete next.rules;assert.deepEqual(next,game)});
  });
  assert.equal(E.finalMatch(migrated.tournaments.at(-1)).rules.thirdSetPoints,18);
  assert.deepEqual(E.validateStore(migrated),migrated);
  const oldActive=migrated.tournaments.find(t=>t.status==='active'&&t.format==='groups');
  result(oldActive,oldActive.matches.find(m=>!m.resolved)); assert.doesNotThrow(()=>roundTrip(oldActive));
});

test('backup rejeita critérios repetidos, regras incompletas e grupos com duplas ausentes', () => {
  const t=make(); prepare(t); const data={version:2,tournaments:[t]};
  const criteria=E.clone(data); criteria.tournaments[0].settings.rankingCriteria=['wins','wins']; assert.throws(()=>E.validateStore(criteria),/critéri/);
  const rules=E.clone(data); delete rules.tournaments[0].matches[0].rules; assert.throws(()=>E.validateStore(rules));
  const groups=E.clone(data); groups.tournaments[0].groups[0].teamIds.pop(); assert.throws(()=>E.validateStore(groups),/Grupo|grupo/);
  assert.throws(()=>E.validateStore({version:99,tournaments:[]}),/versão/);
});
