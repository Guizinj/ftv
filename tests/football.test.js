const test=require('node:test');
const assert=require('node:assert/strict');
const E=require('../assets/js/engine.js'),F=require('../assets/js/football-engine.js');
const roundTrip=t=>E.validateStore(JSON.parse(JSON.stringify({version:E.VERSION,tournaments:[t]}))).tournaments[0];
function pickup(count=14,settings={}){const t=F.create({name:'Pelada de sábado',kind:'pickup',sport:'futsal',settings:{teamCount:2,teamSize:5,...settings}});for(let i=0;i<count;i++)F.addPlayer(t,`Jogador ${i+1}`,i%5+1,i<2);return t;}
function clubs(count=4,format='knockout',settings={}){const t=F.create({name:'Copa dos amigos',sport:'football',format,settings});for(let i=0;i<count;i++)F.addTeam(t,`Time ${i+1}`);return t;}
function scoreAll(t){for(const m of E.orderedMatches(t))if(F.ready(t,m))F.recordScore(t,m.id,[2,1]);}

test('pelada calcula a quantidade pelos nomes, recalcula nas mudanças e bloqueia menos de dois times',()=>{
  const t=pickup(0);assert.equal(t.settings.teamCount,'auto');assert.equal(F.getTeamCount(t),0);
  for(let i=0;i<9;i++)F.addPlayer(t,`Nome ${i+1}`);
  assert.equal(F.getTeamCount(t),1);assert.throws(()=>F.drawTeams(t),/Faltam 1/);
  F.addPlayer(t,'Nome 10');assert.equal(F.getTeamCount(t),2);F.drawTeams(t);assert.equal(t.teams.length,2);
  for(let i=10;i<18;i++)F.addPlayer(t,`Nome ${i+1}`);
  assert.equal(t.teams.length,0);assert.equal(F.getTeamCount(t),3);F.drawTeams(t);assert.equal(t.teams.length,3);assert.equal(t.reserveIds.length,3);assert.deepEqual(roundTrip(t),t);
  F.configure(t,{settings:{teamSize:6}});assert.equal(F.getTeamCount(t),3);F.drawTeams(t);assert.equal(t.reserveIds.length,0);
  F.removePlayer(t,t.players.at(-1).id);assert.equal(F.getTeamCount(t),2);F.drawTeams(t);assert.equal(t.teams.length,2);assert.equal(t.reserveIds.length,5);assert.deepEqual(roundTrip(t),t);
});
test('montagem manual também usa a quantidade automática; campeonatos continuam configuráveis',()=>{
  const t=pickup(18),ids=t.players.map(p=>p.id);
  assert.throws(()=>F.applyTeams(t,[ids.slice(0,5),ids.slice(5,10)]),/quantidade/);
  F.applyTeams(t,[ids.slice(0,5),ids.slice(5,10),ids.slice(10,15)]);assert.equal(t.teams.length,3);assert.equal(t.reserveIds.length,3);assert.deepEqual(roundTrip(t),t);
  const tournament=F.create({name:'Copa com jogadores',sport:'futsal',settings:{rosterMode:'players',teamCount:2,teamSize:5}});
  for(let i=0;i<18;i++)F.addPlayer(tournament,`Atleta ${i+1}`);
  F.drawTeams(tournament);assert.equal(tournament.teams.length,2);assert.equal(tournament.reserveIds.length,8);assert.deepEqual(roundTrip(tournament),tournament);
});
test('peladas antigas mantêm times e resultados, e o novo sorteio passa a usar todos os nomes',()=>{
  const drawn=pickup(12);F.drawTeams(drawn);drawn.settings.teamCount=2;
  for(let i=12;i<18;i++){const id=E.uid();drawn.players.push({id,name:`Legado ${i+1}`,level:3,goalkeeper:false});drawn.reserveIds.push(id);}
  assert.equal(F.getTeamCount(drawn),2);assert.deepEqual(roundTrip(drawn),drawn);
  const active=E.clone(drawn);F.start(active);F.recordScore(active,active.matches[0].id,[2,1]);assert.deepEqual(roundTrip(active),active);assert.equal(active.teams.length,2);
  F.drawTeams(drawn);assert.equal(drawn.settings.teamCount,'auto');assert.equal(drawn.teams.length,3);assert.equal(drawn.reserveIds.length,3);assert.deepEqual(roundTrip(drawn),drawn);
});
test('cálculo automático funciona em toda a faixa de jogadores e gera nomes de times únicos',()=>{
  const t=pickup(66,{teamSize:2});F.drawTeams(t);assert.equal(t.teams.length,33);assert.equal(new Set(t.teams.map(team=>team.name)).size,33);assert.ok(t.teams.every(team=>/^Time (?:[A-Z]|\d+)$/.test(team.name)));assert.deepEqual(roundTrip(t),t);
});

test('modalidades têm tamanhos sugeridos editáveis e não criam jogadores ou times fictícios',()=>{
  for(const [sport,size] of Object.entries(F.SIZES)){const t=F.create({name:'Jogo novo',sport,kind:'pickup'});assert.equal(t.settings.teamSize,size);assert.equal(t.teams.length,0);assert.equal(t.players.length,0);assert.deepEqual(roundTrip(t),t);}
  assert.equal(pickup(4,{teamSize:2}).settings.teamSize,2);
  assert.throws(()=>F.create({name:'Teste',sport:'basketball'}));
});
test('sorteios livres e configurações legadas completam peladas sem repetir jogadores e goleiros',()=>{
  for(const formation of ['balanced','random'])for(let run=0;run<40;run++){
    const t=pickup(23,{teamCount:4,teamSize:5});t.settings.formation=formation;t.players[2].goalkeeper=true;t.players[3].goalkeeper=true;
    F.drawTeams(t);assert.ok(t.teams.every(team=>team.playerIds.length===5));
    assert.ok(t.teams.every(team=>team.playerIds.filter(id=>t.players.find(p=>p.id===id).goalkeeper).length===1));
    assert.equal(t.reserveIds.length,3);assert.equal(new Set([...t.teams.flatMap(team=>team.playerIds),...t.reserveIds]).size,23);
    assert.deepEqual(roundTrip(t),t);
  }
});
test('equilíbrio usa os níveis informados; goleiros insuficientes não impedem o sorteio',()=>{
  for(let i=0;i<20;i++){const t=F.create({name:'Campeonato com jogadores',sport:'futsal',settings:{rosterMode:'players',teamCount:2}});for(let j=0;j<10;j++)F.addPlayer(t,`Atleta ${j+1}`,j<5?5:1);F.drawTeams(t);const levels=t.teams.map(team=>team.playerIds.reduce((n,id)=>n+t.players.find(p=>p.id===id).level,0));assert.ok(Math.abs(levels[0]-levels[1])<=4);}
  const t=pickup(10);t.players[1].goalkeeper=false;F.drawTeams(t);assert.equal(t.teams.flatMap(team=>team.playerIds).length,10);
  const missing=pickup(9);assert.throws(()=>F.drawTeams(missing),/Faltam 1/);assert.equal(missing.teams.length,0);
});

test('peladas não cadastram níveis e ignoram os níveis de dados antigos no sorteio',()=>{
  const t=pickup(12,{formation:'balanced'});assert.equal(t.settings.formation,'random');assert.ok(t.players.every(p=>!Object.hasOwn(p,'level')));
  F.updatePlayer(t,t.players[0].id,undefined,true);assert.ok(t.players.every(p=>!Object.hasOwn(p,'level')));assert.deepEqual(roundTrip(t),t);
  const legacy=E.clone(t);legacy.settings.formation='balanced';legacy.players.forEach((p,i)=>{p.level=i%5+1;});assert.deepEqual(roundTrip(legacy),legacy);
  const reversed=E.clone(legacy);reversed.players.forEach(p=>{p.level=6-p.level;});
  const shuffle=E.shuffle;E.shuffle=items=>[...items];
  try{F.drawTeams(legacy);F.drawTeams(reversed);}finally{E.shuffle=shuffle;}
  assert.deepEqual(legacy.teams.map(team=>team.playerIds),reversed.teams.map(team=>team.playerIds));assert.deepEqual(legacy.reserveIds,reversed.reserveIds);
  assert.equal(legacy.settings.formation,'random');assert.equal(legacy.drawHistory.at(-1).method,'random');assert.deepEqual(roundTrip(legacy),legacy);
});
test('montagem manual respeita vagas, nomes, jogadores únicos e reservas explícitos',()=>{
  const t=pickup(12),ids=t.players.map(p=>p.id),groups=[ids.slice(0,5),ids.slice(5,10)];
  F.applyTeams(t,groups,['Azul','Vermelho']);assert.deepEqual(t.reserveIds,ids.slice(10));assert.equal(t.settings.formation,'manual');
  assert.deepEqual(roundTrip(t),t);const before=E.clone(t);
  assert.throws(()=>F.applyTeams(t,[groups[0],groups[0]]),/único/);assert.deepEqual(t,before);
  assert.throws(()=>F.applyTeams(t,groups,['Azul','Azul']),/diferentes/);
  F.renameTeam(t,t.teams[0].id,'Amigos FC');assert.equal(t.teams[0].name,'Amigos FC');
});
test('pelada registra empates, novos jogos, histórico e encerramento sem montar eliminatórias',()=>{
  const t=pickup(18,{teamCount:3});F.drawTeams(t);F.start(t);assert.equal(t.matches.length,1);assert.equal(t.matches[0].stage,'pickup');
  F.recordScore(t,t.matches[0].id,[0,0]);const m=F.addGame(t,t.teams[1].id,t.teams[2].id);F.recordScore(t,m.id,[4,2]);
  const pending=F.addGame(t,t.teams[0].id,t.teams[2].id);assert.throws(()=>F.finishPickup(t),/pendentes/);F.removeGame(t,pending.id);
  assert.equal(F.stats(t).reduce((n,r)=>n+r.draws,0),2);assert.equal(F.stats(t).reduce((n,r)=>n+r.goalsFor,0),6);
  F.finishPickup(t);assert.equal(t.status,'finished');assert.deepEqual(roundTrip(t),t);
  F.recordScore(t,t.matches[0].id,[1,0]);assert.equal(t.status,'finished');assert.deepEqual(roundTrip(t),t);
  assert.throws(()=>F.addGame(t,t.teams[0].id,t.teams[1].id),/Inicie/);
});
test('times prontos permitem campeonato só com nomes, folgas, final e terceiro lugar opcional',()=>{
  for(let n=2;n<=17;n++){const t=clubs(n);F.start(t);scoreAll(t);assert.equal(t.status,'finished');assert.ok(F.podium(t).first);assert.equal(t.matches.filter(m=>!m.bye).length,n-1+Number(n>=4));assert.equal(!!F.podium(t).third,n>=4);assert.deepEqual(roundTrip(t),t);}
  const t=clubs(4,'knockout',{thirdPlace:false});F.start(t);scoreAll(t);assert.equal(t.matches.length,3);assert.equal(F.podium(t).third,null);
});
test('empate no mata-mata exige vencedor nos pênaltis, que não somam gols às estatísticas',()=>{
  const t=clubs(2);F.start(t);const m=t.matches[0];assert.throws(()=>F.recordScore(t,m.id,[1,1]),/pênaltis/);
  assert.throws(()=>F.recordScore(t,m.id,[1,1],[4,4]),/pênaltis/);F.recordScore(t,m.id,[1,1],[4,5]);
  assert.equal(m.winner,m.teamB);assert.equal(F.stats(t).reduce((n,r)=>n+r.goalsFor,0),2);assert.deepEqual(roundTrip(t),t);
  assert.throws(()=>F.validateScore(m,[2,1],[4,5]),/somente/);assert.throws(()=>F.validateScore(m,[-1,0]));
});
test('grupos completos, equilibrados, classificação por pontos e cruzamento por colocação',()=>{
  const t=clubs(8,'groups',{groupCount:2,qualifiers:2});assert.throws(()=>F.start(t),/grupos/);
  const ids=t.teams.map(team=>team.id);F.setGroups(t,[ids.slice(0,4),ids.slice(4)]);assert.deepEqual(roundTrip(t),t);F.start(t);
  assert.equal(t.matches.length,12);for(const m of t.matches){const g=t.groups.find(g=>g.id===m.groupId);F.recordScore(t,m.id,g.teamIds.indexOf(m.teamA)<g.teamIds.indexOf(m.teamB)?[2,1]:[1,2]);}
  const ranks=t.groups.map(g=>F.standings(t,g.id));F.generateKnockout(t);assert.equal(t.matches.length,16);
  const semi=t.matches.find(m=>m.stage==='knockout' && m.round===0);assert.deepEqual([semi.teamA,semi.teamB],[ranks[0][0].teamId,ranks[1][1].teamId]);
  scoreAll(t);assert.equal(t.status,'finished');assert.deepEqual(roundTrip(t),t);
});
test('empate completo exige ordem manual; sorteio livre confirmado persiste nos backups',()=>{
  const t=clubs(4,'groups',{groupCount:1,qualifiers:2,crossing:'random'});F.drawGroups(t);F.start(t);
  for(const m of t.matches)F.recordScore(t,m.id,[0,0]);assert.ok(F.unresolvedTies(t,t.groups[0].id));assert.throws(()=>F.generateKnockout(t),/empates/);
  const ids=t.groups[0].teamIds;F.setTieBreak(t,t.groups[0].id,[...ids].reverse());assert.equal(F.standings(t,t.groups[0].id)[0].teamId,ids.at(-1));
  F.generateKnockout(t);assert.equal(t.matches.length,7);assert.equal(t.drawHistory.at(-1).method,'random');assert.deepEqual(roundTrip(t),t);
});
test('correções invalidam fases dependentes e mantêm placares não afetados',()=>{
  const t=clubs(4);F.start(t);scoreAll(t);const semi=t.matches[0],third=t.matches.find(m=>m.stage==='third');assert.equal(F.correctionImpact(t,semi),2);
  F.recordScore(t,semi.id,[0,2]);assert.equal(F.finalMatch(t).resolved,false);assert.equal(third.resolved,false);assert.equal(t.matches[1].resolved,true);assert.deepEqual(roundTrip(t),t);
  const g=clubs(4,'groups',{groupCount:1});F.drawGroups(g);F.start(g);for(const m of g.matches)F.recordScore(g,m.id,[0,0]);F.setTieBreak(g,g.groups[0].id,g.groups[0].teamIds);F.generateKnockout(g);scoreAll(g);
  const saved=E.clone(g);F.recordScore(g,g.matches[0].id,[0,0]);assert.deepEqual(g,saved);
  F.recordScore(g,g.matches[0].id,[1,0]);assert.equal(g.bracketGenerated,false);assert.equal(g.matches.length,6);assert.deepEqual(roundTrip(g),g);
});
test('editar configurações e participantes desfaz a preparação afetada e fica bloqueado ao começar',()=>{
  const t=pickup(14);F.drawTeams(t);const teams=E.clone(t.teams);F.configure(t,{name:'Novo nome'});assert.deepEqual(t.teams,teams);
  F.configure(t,{settings:{teamSize:6}});assert.equal(t.teams.length,0);F.drawTeams(t);F.start(t);
  assert.throws(()=>F.configure(t,{settings:{teamSize:5}}),/definidas/);assert.throws(()=>F.addPlayer(t,'Outro'),/definidos/);
});
test('backup misto lê versões 1 e 2 e rejeita corrupção no futebol sem alterar dados de origem',()=>{
  const old=require('./fixtures/legacy-v1.json'),migrated=E.validateStore(old),t=pickup(12);F.drawTeams(t);F.start(t);F.recordScore(t,t.matches[0].id,[3,3]);
  const v2=E.clone(migrated);v2.version=2;assert.deepEqual(E.validateStore(v2).tournaments,migrated.tournaments);
  const store={version:E.VERSION,tournaments:[...migrated.tournaments,t]},before=E.clone(store);assert.deepEqual(E.validateStore(store),before);assert.deepEqual(store,before);
  const repeated=E.clone(store);repeated.tournaments.at(-1).reserveIds.push(t.teams[0].playerIds[0]);assert.throws(()=>E.validateStore(repeated),/Reserva/);
  const invalid=E.clone(store);invalid.tournaments.at(-1).matches[0].winner=t.teams[0].id;assert.throws(()=>E.validateStore(invalid),/Vencedor/);
  const sport=E.clone(store);sport.tournaments.at(-1).sport='invalid';assert.throws(()=>E.validateStore(sport),/Escolha/);
  const missing=E.clone(store);delete missing.tournaments.at(-1).settings.winPoints;assert.throws(()=>E.validateStore(missing),/pontos/);
});
