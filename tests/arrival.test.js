const test=require('node:test'),assert=require('node:assert/strict');
const E=require('../assets/js/engine.js'),F=require('../assets/js/football-engine.js');
const roundTrip=t=>E.validateStore(JSON.parse(JSON.stringify({version:E.VERSION,tournaments:[t]}))).tournaments[0];
function make(count=18,arrived=count){
  const t=F.create({name:'Pelada por chegada',kind:'pickup',sport:'futsal',settings:{arrivalPriority:true}});
  for(let i=0;i<count;i++)F.addPlayer(t,`Jogador ${i+1}`,undefined,i>=10 && i<12);
  F.setArrivalOrder(t,t.players.slice(0,arrived).map(p=>p.id));return t;
}

test('chegadas são explícitas, sem usar a ordem do cadastro como presença',()=>{
  const t=make(18,0);assert.equal(F.eligiblePlayers(t).length,0);assert.equal(F.getTeamCount(t),0);assert.throws(()=>F.drawTeams(t),/presentes/);
  const id=t.players[9].id;F.setArrival(t,id);F.setArrival(t,id);assert.deepEqual(t.arrivalOrder,[id]);
  F.addPlayer(t,'Chegou agora',undefined,false,true);assert.equal(t.arrivalOrder.at(-1),t.players.at(-1).id);
  F.setArrival(t,id,false);assert.equal(t.arrivalOrder.length,1);assert.deepEqual(roundTrip(t),t);
});
test('os primeiros dez fazem o primeiro jogo; goleiros posteriores e níveis não furam a prioridade',()=>{
  for(let i=0;i<30;i++){
    const t=make(18,17),ids=t.arrivalOrder;F.drawTeams(t);
    assert.deepEqual(t.teams.slice(0,2).flatMap(team=>team.playerIds).sort(),ids.slice(0,10).sort());
    assert.deepEqual(t.teams[2].playerIds.sort(),ids.slice(10,15).sort());
    assert.ok(t.teams.slice(0,2).every(team=>team.playerIds.every(id=>!t.players.find(p=>p.id===id).goalkeeper)));
    assert.deepEqual(F.presentReserves(t),ids.slice(15));assert.ok(t.reserveIds.includes(t.players[17].id));assert.deepEqual(roundTrip(t),t);
    F.start(t);const game=t.matches[0];assert.deepEqual([game.teamA,game.teamB],t.teams.slice(0,2).map(team=>team.id));assert.deepEqual(roundTrip(t),t);
  }
});
test('ajustar a ordem desfaz somente a preparação e muda quem tem prioridade',()=>{
  const t=make();F.drawTeams(t);const order=[...t.arrivalOrder].reverse(),players=E.clone(t.players);F.setArrivalOrder(t,order);
  assert.equal(t.teams.length,0);assert.deepEqual(t.players,players);F.drawTeams(t);
  assert.deepEqual(t.teams.slice(0,2).flatMap(team=>team.playerIds).sort(),order.slice(0,10).sort());
  const before=E.clone(t);assert.throws(()=>F.setArrivalOrder(t,[order[0],order[0]]),/única/);assert.deepEqual(t,before);assert.deepEqual(roundTrip(t),t);
});
test('montagem manual respeita a vez dos presentes e não escolhe um reserva posterior para o primeiro jogo',()=>{
  const t=make(18,17),ids=t.arrivalOrder,groups=[ids.slice(0,5),ids.slice(5,10),ids.slice(10,15)];
  const invalid=E.clone(groups);invalid[0][0]=ids[16];assert.throws(()=>F.applyTeams(t,invalid),/chegada/);assert.equal(t.teams.length,0);
  const absent=E.clone(groups);absent[0][0]=t.players[17].id;assert.throws(()=>F.applyTeams(t,absent),/chegada/);
  F.applyTeams(t,groups);assert.equal(t.settings.formation,'manual');assert.deepEqual(roundTrip(t),t);
});
test('a fila chama os próximos times, roda ao agendar e não roda de novo ao corrigir placares',()=>{
  const t=make(20);F.drawTeams(t);const ids=t.teams.map(team=>team.id);F.start(t);
  assert.deepEqual(F.nextTeams(t),[ids[2],ids[3],ids[0],ids[1]]);
  const before=E.clone(t);assert.throws(()=>F.addGame(t,ids[0],ids[1]),/próximos/);assert.deepEqual(t,before);
  const second=F.addGame(t,ids[2],ids[3]);assert.deepEqual(F.nextTeams(t),ids);
  F.recordScore(t,t.matches[0].id,[2,1]);assert.deepEqual(F.nextTeams(t),ids);
  F.recordScore(t,t.matches[0].id,[1,2]);assert.deepEqual(F.nextTeams(t),ids);
  F.removeGame(t,second.id);assert.deepEqual(F.nextTeams(t),[ids[2],ids[3],ids[0],ids[1]]);assert.deepEqual(roundTrip(t),t);
});
test('chegadas durante a pelada completam novos times no fim da fila sem apagar jogos',()=>{
  const t=make(20,10);F.drawTeams(t);F.start(t);F.recordScore(t,t.matches[0].id,[2,2]);
  const games=E.clone(t.matches),firstTeams=E.clone(t.teams),queue=F.nextTeams(t);
  for(let i=10;i<14;i++){F.setArrival(t,t.players[i].id);assert.equal(t.teams.length,2);assert.deepEqual(roundTrip(t),t);}
  F.setArrival(t,t.players[14].id);assert.equal(t.teams.length,3);assert.deepEqual(t.teams.slice(0,2),firstTeams);assert.deepEqual(t.matches,games);
  assert.deepEqual(F.nextTeams(t),[...queue,t.teams[2].id]);assert.equal(F.presentReserves(t).length,0);assert.deepEqual(roundTrip(t),t);
  assert.throws(()=>F.setArrival(t,t.players[0].id,false),/preservadas/);
  assert.throws(()=>F.setArrivalOrder(t,[...t.arrivalOrder].reverse()),/antes do início/);
  const next=F.nextTeams(t);F.addGame(t,next[0],next[1]);const prior=F.nextTeams(t);
  for(let i=15;i<20;i++)F.setArrival(t,t.players[i].id);
  assert.deepEqual(F.nextTeams(t),[...prior,t.teams[3].id]);assert.deepEqual(roundTrip(t),t);
});
test('peladas antigas e peladas sem prioridade mantêm o sorteio livre e seus dados',()=>{
  const t=F.create({name:'Pelada antiga',kind:'pickup',sport:'futsal'});for(let i=0;i<12;i++)F.addPlayer(t,`Nome ${i+1}`);
  delete t.settings.arrivalPriority;delete t.arrivalOrder;delete t.pickupQueue;F.drawTeams(t);F.start(t);F.recordScore(t,t.matches[0].id,[2,1]);assert.deepEqual(roundTrip(t),t);
  const draft=E.clone(t);F.reset(draft);F.configure(draft,{settings:{arrivalPriority:true}});assert.deepEqual(draft.arrivalOrder,[]);assert.equal(F.getTeamCount(draft),0);assert.deepEqual(roundTrip(draft),draft);
});
test('backup rejeita chegada duplicada, participante ausente no time e fila inválida',()=>{
  const t=make();F.drawTeams(t);F.start(t);
  const dup=E.clone(t);dup.arrivalOrder.push(dup.arrivalOrder[0]);assert.throws(()=>roundTrip(dup),/chegada/);
  const queue=E.clone(t);queue.pickupQueue.push(queue.pickupQueue[0]);assert.throws(()=>roundTrip(queue),/Fila/);
  const missing=E.clone(t);missing.pickupQueue.pop();assert.throws(()=>roundTrip(missing),/incompleta/);
  const swapped=E.clone(t),a=swapped.teams[0].playerIds[0],b=swapped.teams[2].playerIds[0];swapped.teams[0].playerIds[0]=b;swapped.teams[2].playerIds[0]=a;assert.throws(()=>roundTrip(swapped),/chegada/);
});
