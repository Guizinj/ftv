/* Futebol, society e futsal. Regras de times, gols e peladas, sem DOM. */
(function (root) {
  'use strict';
  const SPORTS = { football: 'Futebol', society: 'Society', futsal: 'Futsal' };
  const SIZES = { football: 11, society: 7, futsal: 5 };
  const E = () => root.FTVEngine || require('./engine.js');
  const copy = value => JSON.parse(JSON.stringify(value));
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const int = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  const editable = t => ['draft','drawn'].includes(t.status);
  const isFootball = t => !!t && Object.hasOwn(SPORTS,t.sport);
  const teamName = (t,id) => t.teams.find(team=>team.id===id)?.name || 'A definir';
  const defaultTeamName = index => `Time ${index < 26 ? String.fromCharCode(65+index) : index+1}`;
  const arrivalPriority = t => t.kind==='pickup' && t.settings.arrivalPriority===true;
  function eligiblePlayers(t) {
    if(!arrivalPriority(t))return t.players;
    const players=new Map(t.players.map(p=>[p.id,p]));
    return (t.arrivalOrder || []).map(id=>players.get(id)).filter(Boolean);
  }
  function presentReserves(t) {
    const eligible=new Set(eligiblePlayers(t).map(p=>p.id));
    return (arrivalPriority(t)?eligiblePlayers(t).map(p=>p.id):t.reserveIds).filter(id=>eligible.has(id) && t.reserveIds.includes(id));
  }
  function nextTeams(t) {return arrivalPriority(t)?[...(t.pickupQueue || [])]:t.teams.map(team=>team.id);}

  function validateSettings(s) {
    assert(s && int(s.teamSize,1,25) && (s.teamCount==='auto' || int(s.teamCount,2,32)), 'Escolha de 1 a 25 jogadores por time; nos campeonatos, de 2 a 32 times.');
    assert(['players','teams'].includes(s.rosterMode) && ['balanced','random','manual'].includes(s.formation), 'Formação de times inválida.');
    assert(typeof s.separateGoalkeepers === 'boolean' && typeof s.thirdPlace === 'boolean', 'Configuração inválida.');
    assert(s.arrivalPriority===undefined || typeof s.arrivalPriority==='boolean','Prioridade de chegada inválida.');
    assert(int(s.groupCount,1,32) && int(s.qualifiers,1,32), 'Quantidade de grupos ou vagas inválida.');
    assert(['placement','random'].includes(s.crossing), 'Cruzamento inválido.');
    assert(int(s.winPoints,1,9) && int(s.drawPoints,0,s.winPoints-1), 'Os pontos por vitória devem superar os pontos por empate.');
  }
  function create(data={}) {
    const sport=data.sport || 'society', kind=data.kind || 'tournament', name=(data.name || '').trim();
    assert(Object.hasOwn(SPORTS,sport), 'Escolha futebol, society ou futsal.');
    assert(['tournament','pickup'].includes(kind), 'Tipo de encontro inválido.');
    assert(name.length>=3 && name.length<=80, 'Use um nome entre 3 e 80 caracteres.');
    const settings={teamSize:SIZES[sport],teamCount:2,rosterMode:kind==='pickup'?'players':'teams',formation:'balanced',separateGoalkeepers:true,arrivalPriority:false,groupCount:1,qualifiers:2,thirdPlace:true,crossing:'placement',winPoints:3,drawPoints:1,...data.settings};
    if(kind==='pickup') {settings.teamCount='auto';if(settings.formation==='balanced')settings.formation='random';}
    validateSettings(settings);
    assert(kind==='pickup' || settings.teamCount!=='auto','Nos campeonatos, defina a quantidade de times.');
    assert(kind==='pickup' || !settings.arrivalPriority,'Prioridade de chegada é uma opção das peladas.');
    assert(kind!=='pickup' || settings.rosterMode==='players','Peladas usam a lista de jogadores.');
    const format=kind==='pickup'?'pickup':data.format || 'knockout';
    assert(['groups','knockout','pickup'].includes(format) && (kind==='pickup')===(format==='pickup'), 'Formato inválido.');
    return {id:E().uid(),sport,kind,name,date:data.date || '',location:(data.location || '').trim().slice(0,80),format,settings,players:[],teams:[],reserveIds:[],...(kind==='pickup'?{arrivalOrder:[],pickupQueue:[]}:{}),groups:[],groupMethod:null,matches:[],drawHistory:[],tiebreakOrders:{},bracketGenerated:false,status:'draft',createdAt:new Date().toISOString(),isDemo:false};
  }
  function reset(t) { t.teams=[];t.reserveIds=[];t.groups=[];t.groupMethod=null;t.matches=[];t.tiebreakOrders={};t.bracketGenerated=false;t.status='draft';if(t.kind==='pickup')t.pickupQueue=[]; }
  function clearGroups(t) {t.groups=[];t.groupMethod=null;t.tiebreakOrders={};}
  function configure(t,data) {
    assert(editable(t),'As configurações ficam definidas depois do início.');
    const checked=create({...t,...data,settings:{...t.settings,...data.settings}});
    const resetTeams=['teamSize','teamCount','rosterMode','formation','separateGoalkeepers'].some(key=>checked.settings[key]!==t.settings[key]) || !!checked.settings.arrivalPriority!==!!t.settings.arrivalPriority;
    if(resetTeams){assert(!t.players.length || checked.settings.rosterMode===t.settings.rosterMode,'Remova os jogadores antes de mudar para times prontos.');reset(t);}
    else if(t.format!==checked.format || ['groupCount','qualifiers'].some(key=>checked.settings[key]!==t.settings[key]))clearGroups(t);
    for(const key of ['sport','name','date','location','format','settings'])t[key]=checked[key];
    if(arrivalPriority(t) && !t.arrivalOrder)t.arrivalOrder=[];
  }
  function log(t,type,method,selection) {t.drawHistory=[...t.drawHistory,{type,method,selection:copy(selection),at:new Date().toISOString()}].slice(-50);}
  function addPlayer(t,name,level=3,goalkeeper=false,arrived=false) {
    assert(editable(t) && t.settings.rosterMode==='players','Os jogadores ficam definidos depois do início.');
    name=name.trim();
    assert(t.players.length<256 && name.length>=2 && name.length<=40,'Use de 2 a 40 caracteres; limite de 256 jogadores.');
    assert(!t.players.some(p=>p.name.toLocaleLowerCase('pt-BR')===name.toLocaleLowerCase('pt-BR')),'Esse nome já está na lista. Use um sobrenome.');
    assert((t.kind==='pickup' || int(level,1,5)) && typeof goalkeeper==='boolean','Dados do jogador inválidos.');
    const player={id:E().uid(),name,goalkeeper};
    if(t.kind!=='pickup')player.level=level;
    reset(t);t.players.push(player);
    if(arrivalPriority(t) && arrived)t.arrivalOrder=[...(t.arrivalOrder || []),player.id];
  }
  function updatePlayer(t,id,level,goalkeeper) {
    assert(editable(t) && (t.kind==='pickup' || int(level,1,5)) && typeof goalkeeper==='boolean','Não é possível alterar esse jogador.');
    const p=t.players.find(p=>p.id===id);assert(p,'Jogador não encontrado.');reset(t);if(t.kind!=='pickup')p.level=level;p.goalkeeper=goalkeeper;
  }
  function removePlayer(t,id) {assert(editable(t),'O encontro já começou.');assert(t.players.some(p=>p.id===id),'Jogador não encontrado.');reset(t);t.players=t.players.filter(p=>p.id!==id);if(t.arrivalOrder)t.arrivalOrder=t.arrivalOrder.filter(p=>p!==id);}
  function setArrivalOrder(t,order) {
    assert(arrivalPriority(t) && editable(t),'A ordem de chegada pode ser ajustada antes do início.');
    assert(Array.isArray(order) && new Set(order).size===order.length && order.every(id=>t.players.some(p=>p.id===id)),'Escolha cada jogador presente uma única vez.');
    if(JSON.stringify(order)===JSON.stringify(t.arrivalOrder || []))return;
    reset(t);t.arrivalOrder=[...order];
  }
  function setArrival(t,id,arrived=true) {
    assert(arrivalPriority(t) && typeof arrived==='boolean' && t.players.some(p=>p.id===id),'Jogador ou chegada inválida.');
    assert(editable(t) || t.status==='active','A pelada já foi encerrada.');
    const order=t.arrivalOrder || [],already=order.includes(id);
    if(already===arrived)return;
    if(editable(t)){setArrivalOrder(t,arrived?[...order,id]:order.filter(p=>p!==id));return;}
    assert(arrived,'Depois do início, chegadas registradas ficam preservadas.');
    t.arrivalOrder=[...order,id];
    // Novos presentes completam times na fila sem alterar os times e resultados anteriores.
    const waiting=presentReserves(t),size=t.settings.teamSize;
    while(waiting.length>=size){
      const ids=waiting.splice(0,size);let index=t.teams.length,name=defaultTeamName(index);
      while(t.teams.some(team=>team.name.toLocaleLowerCase('pt-BR')===name.toLocaleLowerCase('pt-BR')))name=`Time ${++index+1}`;
      const team={id:E().uid(),name,playerIds:ids};t.teams.push(team);t.reserveIds=t.reserveIds.filter(id=>!ids.includes(id));t.pickupQueue.push(team.id);
      log(t,'teams','random',t.teams.map(team=>team.playerIds));
    }
  }
  function arrivalBlock(t,index) {
    const size=t.settings.teamSize,count=getTeamCount(t),start=Math.floor(index/2)*2*size;
    return eligiblePlayers(t).slice(start,Math.min(start+2*size,count*size)).map(p=>p.id);
  }
  function checkArrivalGroups(t,groups) {
    if(!arrivalPriority(t))return;
    for(let i=0;i<groups.length;i++){
      const block=new Set(arrivalBlock(t,i));
      assert(groups[i].every(id=>block.has(id)),'Respeite a ordem de chegada: os primeiros jogadores formam os dois primeiros times, e os demais aguardam sua vez.');
    }
  }
  function checkTeamName(t,name,except=null) {
    name=name.trim();assert(name.length>=2 && name.length<=40,'Use de 2 a 40 caracteres para o time.');
    assert(!t.teams.some(team=>team.id!==except && team.name.toLocaleLowerCase('pt-BR')===name.toLocaleLowerCase('pt-BR')),'Já existe um time com esse nome.');return name;
  }
  function addTeam(t,name) {
    assert(editable(t) && t.settings.rosterMode==='teams','Cadastre times prontos antes de começar.');
    assert(t.teams.length<32,'O limite é de 32 times.');name=checkTeamName(t,name);clearGroups(t);
    t.teams.push({id:E().uid(),name,playerIds:[]});t.status=t.teams.length>=2?'drawn':'draft';
  }
  function renameTeam(t,id,name) {assert(editable(t),'Os times ficam definidos depois do início.');const team=t.teams.find(team=>team.id===id);assert(team,'Time não encontrado.');team.name=checkTeamName(t,name,id);}
  function removeTeam(t,id) {assert(editable(t) && t.settings.rosterMode==='teams','Não é possível remover esse time.');t.teams=t.teams.filter(team=>team.id!==id);clearGroups(t);t.status=t.teams.length>=2?'drawn':'draft';}
  function getTeamCount(t) {
    // Sorteios antigos confirmados conservam seus times; novos cadastros usam todos os nomes.
    if(t.kind==='pickup' && (arrivalPriority(t) || t.settings.teamCount==='auto' || t.status==='draft')) return Math.floor(eligiblePlayers(t).length/t.settings.teamSize);
    return t.settings.teamCount;
  }
  function capacity(t) {return Math.max(2,getTeamCount(t))*t.settings.teamSize;}
  function canDraw(t) {assert(editable(t) && t.settings.rosterMode==='players','Defina os times antes do início.');const count=eligiblePlayers(t).length;assert(count>=capacity(t),`Faltam ${capacity(t)-count} jogador(es)${arrivalPriority(t)?' presentes':''} para ${Math.max(2,getTeamCount(t))} times de ${t.settings.teamSize}. ${arrivalPriority(t)?'Registre as chegadas ou ajuste os jogadores por time.':'Ajuste os jogadores por time ou cadastre mais nomes.'}`);}
  function applyTeams(t,groups,names=[],method='manual') {
    canDraw(t);const s=t.settings,count=getTeamCount(t),automatic=t.kind==='pickup' && (s.teamCount==='auto' || t.status==='draft'),used=new Set(),players=new Set(t.players.map(p=>p.id));
    assert(Array.isArray(groups) && groups.length===count && groups.every(g=>Array.isArray(g) && g.length===s.teamSize),'Complete a quantidade de jogadores de todos os times.');
    for(const id of groups.flat()){assert(players.has(id) && !used.has(id),'Cada jogador pode aparecer em um único time.');used.add(id);}
    checkArrivalGroups(t,groups);
    const labels=groups.map((_,i)=>(names[i] || defaultTeamName(i)).trim());
    assert(labels.every(name=>name.length>=2 && name.length<=40) && new Set(labels.map(n=>n.toLocaleLowerCase('pt-BR'))).size===labels.length,'Use nomes diferentes, de 2 a 40 caracteres, para os times.');
    const reserves=t.players.filter(p=>!used.has(p.id)).map(p=>p.id);reset(t);
    t.teams=groups.map((ids,i)=>({id:E().uid(),name:labels[i],playerIds:[...ids]}));t.reserveIds=reserves;t.status='drawn';t.settings.formation=method;
    if(automatic)t.settings.teamCount='auto';
    log(t,'teams',method,groups);return t.teams;
  }
  function drawTeams(t) {
    if(t.kind==='pickup' && t.settings.teamCount!=='auto') {
      const candidate=copy(t);candidate.settings.teamCount='auto';drawTeams(candidate);Object.assign(t,candidate);return t.teams;
    }
    canDraw(t);const s=t.settings,count=getTeamCount(t);
    assert(s.formation!=='manual','Escolha um modo de sorteio antes de sortear.');
    if(arrivalPriority(t)){
      const groups=[];
      for(let i=0;i<count;i+=2){
        const ids=arrivalBlock(t,i);
        if(ids.length===s.teamSize){groups.push(E().shuffle(ids));continue;}
        const block=copy(t);block.players=eligiblePlayers(t).filter(p=>ids.includes(p.id));block.settings.arrivalPriority=false;block.settings.teamCount='auto';block.status='draft';block.teams=[];block.reserveIds=[];
        drawTeams(block);groups.push(...block.teams.map(team=>team.playerIds));
      }
      return applyTeams(t,groups,[],'random');
    }
    const balanced=t.kind!=='pickup' && s.formation==='balanced';
    const shuffled=E().shuffle(t.players),keepers=shuffled.filter(p=>p.goalkeeper),others=shuffled.filter(p=>!p.goalkeeper);
    const active=(s.separateGoalkeepers?[...keepers.splice(0,count),...E().shuffle([...others,...keepers])]:shuffled).slice(0,capacity(t));
    const teams=Array.from({length:count},()=>[]),strength=teams.map(()=>0),goalies=teams.map(()=>0);
    const ordered=(balanced?[...active]:E().shuffle(active)).sort((a,b)=>Number(s.separateGoalkeepers && b.goalkeeper)-Number(s.separateGoalkeepers && a.goalkeeper) || (balanced?b.level-a.level:0));
    for(const p of ordered){
      const candidates=E().shuffle(teams.map((_,i)=>i).filter(i=>teams[i].length<s.teamSize));
      candidates.sort((a,b)=>(s.separateGoalkeepers && p.goalkeeper ? goalies[a]-goalies[b] : 0) || teams[a].length-teams[b].length || (balanced?strength[a]-strength[b]:0));
      const chosen=candidates[0];teams[chosen].push(p.id);if(balanced)strength[chosen]+=p.level;goalies[chosen]+=Number(p.goalkeeper);
    }
    return applyTeams(t,teams,[],t.kind==='pickup'?'random':s.formation);
  }
  function groupCapacities(t) {
    const n=t.settings.groupCount,q=t.settings.qualifiers,size=Math.floor(t.teams.length/n);
    assert(n*q>=2 && size>q,'Cada grupo precisa ter mais times que vagas; são necessários ao menos dois classificados.');
    return Array.from({length:n},(_,i)=>size+Number(i<t.teams.length%n));
  }
  function setGroups(t,assignments,method='manual') {
    assert(t.status==='drawn' && t.format==='groups','Defina os grupos depois dos times e antes de começar.');
    const sizes=groupCapacities(t),used=new Set(),teams=new Set(t.teams.map(team=>team.id));
    assert(Array.isArray(assignments) && assignments.length===sizes.length && assignments.every(g=>Array.isArray(g) && g.length>=Math.min(...sizes) && g.length<=Math.max(...sizes)) && assignments.flat().length===teams.size,'Distribua todos os times em grupos equilibrados.');
    for(const id of assignments.flat()){assert(teams.has(id) && !used.has(id),'Cada time deve aparecer em um único grupo.');used.add(id);}
    t.groups=assignments.map((teamIds,i)=>({id:`${t.id}-group-${i}`,name:`Grupo ${String.fromCharCode(65+i)}`,teamIds:[...teamIds]}));t.groupMethod=method;t.tiebreakOrders={};log(t,'groups',method,assignments);
  }
  function drawGroups(t) {const ids=E().shuffle(t.teams.map(team=>team.id));setGroups(t,groupCapacities(t).map(size=>ids.splice(0,size)),'random');}
  function match(t,data={}) {return {id:E().uid(),stage:'pickup',round:0,index:0,groupId:null,teamA:null,teamB:null,sourceA:null,sourceB:null,scores:[],penalties:null,winner:null,loser:null,resolved:false,bye:false,...data};}
  function ready(t,m) {return !m.resolved && !m.bye && !!m.teamA && !!m.teamB && [m.sourceA,m.sourceB].every(s=>!s || t.matches.find(p=>p.id===s.matchId)?.resolved);}
  function resolve(t) {
    for(const m of t.matches){
      if(['group','pickup'].includes(m.stage))continue;
      for(const side of ['A','B']){const s=m[`source${side}`];if(s){const p=t.matches.find(p=>p.id===s.matchId);m[`team${side}`]=p?.resolved?p[s.result]:null;}}
      if(!m.resolved && [m.sourceA,m.sourceB].every(s=>!s || t.matches.find(p=>p.id===s.matchId)?.resolved) && (!m.teamA || !m.teamB)){m.resolved=true;m.bye=true;m.winner=m.teamA || m.teamB;m.loser=null;}
    }
    if(t.kind==='pickup')return;
    const final=finalMatch(t),third=t.matches.find(m=>m.stage==='third');
    t.status=final?.resolved && (!third || third.resolved)?'finished':'active';
  }
  function seedOrder(size) {let order=[1,2];while(order.length<size)order=order.flatMap(n=>[n,order.length*2+1-n]);return order;}
  function buildBracket(t,ids) {
    assert(ids.length>=2,'Classifique ao menos dois times.');const size=2**Math.ceil(Math.log2(ids.length)),slots=seedOrder(size).map(n=>ids[n-1] || null);let previous=[];
    for(let round=0,games=size/2;games>=1;round++,games/=2){const current=[];for(let i=0;i<games;i++){const m=match(t,{stage:'knockout',round,index:i});if(!round){m.teamA=slots[i*2];m.teamB=slots[i*2+1];}else{m.sourceA={matchId:previous[i*2].id,result:'winner'};m.sourceB={matchId:previous[i*2+1].id,result:'winner'};}t.matches.push(m);current.push(m);}previous=current;}
    if(t.settings.thirdPlace && size>=4){const round=Math.log2(size)-2,semis=t.matches.filter(m=>m.stage==='knockout' && m.round===round);t.matches.push(match(t,{stage:'third',round:round+1,sourceA:{matchId:semis[0].id,result:'loser'},sourceB:{matchId:semis[1].id,result:'loser'}}));}
    t.bracketGenerated=true;resolve(t);log(t,'knockout',t.settings.crossing,ids);
  }
  function start(t) {
    assert(t.status==='drawn' && t.teams.length>=2,'Defina pelo menos dois times antes de começar.');
    checkArrivalGroups(t,t.teams.map(team=>team.playerIds));
    if(t.format==='groups'){groupCapacities(t);assert(t.groups.length===t.settings.groupCount,'Defina e confira os grupos.');}
    t.matches=[];t.status='active';
    if(t.kind==='pickup'){if(arrivalPriority(t))t.pickupQueue=t.teams.map(team=>team.id);addGame(t,t.teams[0].id,t.teams[1].id);}
    else if(t.format==='knockout')buildBracket(t,t.settings.crossing==='random'?E().shuffle(t.teams.map(team=>team.id)):t.teams.map(team=>team.id));
    else for(const g of t.groups){
      const ids=[...g.teamIds];if(ids.length%2)ids.push(null);
      for(let r=0;r<ids.length-1;r++){for(let i=0;i<ids.length/2;i++){const a=ids[i],b=ids[ids.length-1-i];if(a && b)t.matches.push(match(t,{stage:'group',round:r,index:i,groupId:g.id,teamA:a,teamB:b}));}ids.splice(1,0,ids.pop());}
    }
  }
  function addGame(t,a,b) {
    assert(t.kind==='pickup' && t.status==='active','Inicie uma pelada para adicionar jogos.');
    assert(t.matches.length<20000 && a!==b && [a,b].every(id=>t.teams.some(team=>team.id===id)),'Escolha dois times diferentes.');
    if(arrivalPriority(t))assert(t.pickupQueue.length>=2 && t.pickupQueue.slice(0,2).every(id=>[a,b].includes(id)),'Este jogo deve usar os dois próximos times da fila.');
    const m=match(t,{teamA:a,teamB:b,index:t.matches.reduce((n,m)=>Math.max(n,m.index+1),0)});t.matches.push(m);
    if(arrivalPriority(t))t.pickupQueue=[...t.pickupQueue.filter(id=>id!==a && id!==b),...t.pickupQueue.filter(id=>id===a || id===b)];
    return m;
  }
  function removeGame(t,id) {assert(t.kind==='pickup' && t.status==='active','Não é possível remover esse jogo.');const m=t.matches.find(m=>m.id===id);assert(m && !m.resolved,'Somente jogos pendentes podem ser removidos.');t.matches=t.matches.filter(m=>m.id!==id);if(arrivalPriority(t))t.pickupQueue=[m.teamA,m.teamB,...t.pickupQueue.filter(id=>id!==m.teamA && id!==m.teamB)];}
  function finishPickup(t) {assert(t.kind==='pickup' && t.status==='active' && t.matches.some(m=>m.resolved) && t.matches.every(m=>m.resolved),'Registre ou remova os jogos pendentes antes de encerrar.');t.status='finished';}
  function validateScore(m,goals,penalties=null) {
    assert(Array.isArray(goals) && goals.length===2 && goals.every(n=>int(n,0,999)),'Informe dois placares inteiros de 0 a 999.');
    const tied=goals[0]===goals[1],elimination=['knockout','third'].includes(m.stage);
    if(tied && elimination){assert(Array.isArray(penalties) && penalties.length===2 && penalties.every(n=>int(n,0,999)) && penalties[0]!==penalties[1],'No mata-mata empatado, informe os pênaltis com um vencedor.');return penalties[0]>penalties[1]?0:1;}
    assert(penalties===null,'Pênaltis são usados somente para desempatar eliminatórias.');return tied?null:goals[0]>goals[1]?0:1;
  }
  function correctionImpact(t,m) {return m.stage==='group' && t.bracketGenerated?t.matches.filter(m=>m.stage!=='group').length:E().descendants(t,m.id).filter(id=>t.matches.find(m=>m.id===id).scores.length).length;}
  function recordScore(t,id,goals,penalties=null) {
    const m=t.matches.find(m=>m.id===id);assert(m && !m.bye && (ready(t,m) || m.resolved),'Esse jogo ainda não está disponível.');
    const side=validateScore(m,goals,penalties);
    if(JSON.stringify(m.scores)==JSON.stringify([goals]) && JSON.stringify(m.penalties)===JSON.stringify(penalties))return;
    if(m.stage==='group'){delete t.tiebreakOrders[m.groupId];if(t.bracketGenerated){t.matches=t.matches.filter(m=>m.stage==='group');t.bracketGenerated=false;}}
    else for(const d of E().descendants(t,m.id).map(id=>t.matches.find(m=>m.id===id))){d.resolved=false;d.bye=false;d.scores=[];d.penalties=null;d.winner=null;d.loser=null;}
    m.scores=[copy(goals)];m.penalties=copy(penalties);m.resolved=true;m.winner=side===null?null:side===0?m.teamA:m.teamB;m.loser=side===null?null:side===0?m.teamB:m.teamA;resolve(t);
  }
  function compare(a,b) {return b.points-a.points || b.difference-a.difference || b.goalsFor-a.goalsFor;}
  function stats(t,matches=t.matches) {
    const rows=t.teams.map(team=>({teamId:team.id,played:0,wins:0,draws:0,losses:0,goalsFor:0,goalsAgainst:0,difference:0,points:0})),map=new Map(rows.map(r=>[r.teamId,r]));
    for(const m of matches.filter(m=>m.resolved && !m.bye))for(const [id,side] of [[m.teamA,0],[m.teamB,1]]){const r=map.get(id),draw=!m.winner;r.played++;r.wins+=Number(m.winner===id);r.draws+=Number(draw);r.losses+=Number(!draw && m.winner!==id);r.goalsFor+=m.scores[0][side];r.goalsAgainst+=m.scores[0][1-side];r.difference=r.goalsFor-r.goalsAgainst;r.points+=m.winner===id?t.settings.winPoints:draw?t.settings.drawPoints:0;}
    return rows.sort(compare);
  }
  function standings(t,groupId) {const g=t.groups.find(g=>g.id===groupId);assert(g,'Grupo não encontrado.');const order=t.tiebreakOrders[groupId] || [];return stats(t,t.matches.filter(m=>m.groupId===groupId)).filter(r=>g.teamIds.includes(r.teamId)).sort((a,b)=>compare(a,b) || (order.includes(a.teamId) && order.includes(b.teamId)?order.indexOf(a.teamId)-order.indexOf(b.teamId):0));}
  function unresolvedTies(t,groupId) {const rows=standings(t,groupId),order=t.tiebreakOrders[groupId] || [];return rows.some((r,i)=>i>0 && compare(rows[i-1],r)===0 && (!order.includes(r.teamId) || !order.includes(rows[i-1].teamId)));}
  function setTieBreak(t,groupId,order) {const g=t.groups.find(g=>g.id===groupId);assert(!t.bracketGenerated && g && Array.isArray(order) && order.length===g.teamIds.length && new Set(order).size===order.length && order.every(id=>g.teamIds.includes(id)),'Escolha todos os times do grupo uma única vez antes de gerar os confrontos.');t.tiebreakOrders[groupId]=[...order];}
  function groupComplete(t) {const games=t.matches.filter(m=>m.stage==='group');return games.length>0 && games.every(m=>m.resolved);}
  function generateKnockout(t) {
    assert(t.format==='groups' && !t.bracketGenerated && groupComplete(t),'Conclua os jogos dos grupos.');assert(t.groups.every(g=>!unresolvedTies(t,g.id)),'Resolva os empates restantes na classificação.');
    const rows=t.groups.map(g=>standings(t,g.id).slice(0,t.settings.qualifiers)),ids=[];for(let p=0;p<t.settings.qualifiers;p++)for(const list of rows)ids.push(list[p].teamId);
    buildBracket(t,t.settings.crossing==='random'?E().shuffle(ids):ids);
  }
  function finalMatch(t) {return t.matches.filter(m=>m.stage==='knockout').sort((a,b)=>b.round-a.round)[0] || null;}
  function podium(t) {const f=finalMatch(t),b=t.matches.find(m=>m.stage==='third');return {first:f?.resolved?f.winner:null,second:f?.resolved?f.loser:null,third:b?.resolved && !b.bye?b.winner:null};}
  function roundName(t,m) {if(m.stage==='pickup')return `Jogo ${m.index+1}`;if(m.stage==='group')return `${t.groups.find(g=>g.id===m.groupId).name} · Rodada ${m.round+1}`;if(m.stage==='third')return 'Terceiro lugar';const left=Math.max(...t.matches.filter(g=>g.stage==='knockout').map(g=>g.round))-m.round;return ['Final','Semifinal','Quartas de final','Oitavas de final'][left] || 'Eliminatórias';}

  function validateTournament(t) {
    create(t);validateSettings(t.settings);
    assert(isFootball(t) && ['tournament','pickup'].includes(t.kind) && ['draft','drawn','active','finished'].includes(t.status),'Encontro inválido.');
    assert(t.kind==='pickup' || t.settings.teamCount!=='auto','Quantidade de times inválida no campeonato.');
    const validId=id=>typeof id==='string' && /^[a-zA-Z0-9-]{1,250}$/.test(id);
    assert(Array.isArray(t.players) && t.players.length<=256 && Array.isArray(t.teams) && t.teams.length<=(t.kind==='pickup'?256:32) && Array.isArray(t.reserveIds) && Array.isArray(t.groups) && Array.isArray(t.matches) && t.matches.length<=20000,'Times ou jogos inválidos.');
    assert(t.tiebreakOrders && typeof t.tiebreakOrders==='object' && !Array.isArray(t.tiebreakOrders) && typeof t.bracketGenerated==='boolean' && [null,'manual','random'].includes(t.groupMethod),'Estrutura de grupos inválida.');
    const players=new Set(),teams=new Set(),assigned=new Set();
    for(const p of t.players){assert(p && validId(p.id) && !players.has(p.id) && typeof p.name==='string' && p.name.trim().length>=2 && p.name.length<=40 && (t.kind==='pickup' && p.level===undefined || int(p.level,1,5)) && typeof p.goalkeeper==='boolean','Jogador inválido.');players.add(p.id);}
    if(t.arrivalOrder!==undefined)assert(Array.isArray(t.arrivalOrder) && new Set(t.arrivalOrder).size===t.arrivalOrder.length && t.arrivalOrder.every(id=>players.has(id)),'Ordem de chegada inválida ou repetida.');
    if(arrivalPriority(t))assert(Array.isArray(t.arrivalOrder),'Registre a ordem de chegada dos jogadores.');
    const labels=new Set();
    for(const team of t.teams){assert(team && validId(team.id) && !teams.has(team.id) && typeof team.name==='string' && team.name.trim().length>=2 && team.name.length<=40 && !labels.has(team.name.toLocaleLowerCase('pt-BR')) && Array.isArray(team.playerIds),'Time inválido ou repetido.');teams.add(team.id);labels.add(team.name.toLocaleLowerCase('pt-BR'));assert(t.settings.rosterMode==='players'?team.playerIds.length===t.settings.teamSize:team.playerIds.length===0,'Tamanho do time inválido.');for(const id of team.playerIds){assert(players.has(id) && !assigned.has(id),'Jogador repetido ou desconhecido.');assigned.add(id);}}
    for(const id of t.reserveIds){assert(players.has(id) && !assigned.has(id),'Reserva inválido ou repetido.');assigned.add(id);}
    if(t.settings.rosterMode==='teams')assert(players.size===0 && t.reserveIds.length===0,'Times prontos não usam jogadores avulsos.');
    else assert(teams.size?(teams.size===getTeamCount(t) && assigned.size===players.size):(t.reserveIds.length===0),'Jogadores ausentes ou quantidade de times inválida.');
    if(arrivalPriority(t))checkArrivalGroups(t,t.teams.map(team=>team.playerIds));
    if(t.pickupQueue!==undefined)assert(Array.isArray(t.pickupQueue) && new Set(t.pickupQueue).size===t.pickupQueue.length && t.pickupQueue.every(id=>teams.has(id)),'Fila de times inválida ou repetida.');
    if(arrivalPriority(t))assert(editable(t)?!(t.pickupQueue || []).length:t.pickupQueue?.length===teams.size,'Fila de times incompleta.');
    assert(t.status==='draft'?(t.settings.rosterMode==='players'?teams.size===0:teams.size<2):teams.size>=2,'Situação dos times inválida.');
    const groups=new Set(),grouped=new Set();
    for(const g of t.groups){assert(g && validId(g.id) && !groups.has(g.id) && typeof g.name==='string' && g.name.length<=40 && Array.isArray(g.teamIds) && g.teamIds.length>=2,'Grupo inválido.');groups.add(g.id);for(const id of g.teamIds){assert(teams.has(id) && !grouped.has(id),'Time ausente ou repetido no grupo.');grouped.add(id);}}
    if(t.groups.length){const sizes=groupCapacities(t);assert(t.format==='groups' && t.groups.length===sizes.length && grouped.size===teams.size && t.groupMethod!==null && t.groups.every(g=>g.teamIds.length>=Math.min(...sizes) && g.teamIds.length<=Math.max(...sizes)),'Grupos incompletos ou desequilibrados.');}
    for(const [id,order] of Object.entries(t.tiebreakOrders)){const g=t.groups.find(g=>g.id===id);assert(g && Array.isArray(order) && order.length===g.teamIds.length && new Set(order).size===order.length && order.every(id=>g.teamIds.includes(id)),'Desempate inválido.');}
    assert(Array.isArray(t.drawHistory) && t.drawHistory.length<=50,'Histórico inválido.');
    for(const d of t.drawHistory)assert(d && ['teams','groups','knockout'].includes(d.type) && ['balanced','random','manual','placement'].includes(d.method) && typeof d.at==='string' && !Number.isNaN(Date.parse(d.at)) && Array.isArray(d.selection) && d.selection.flat().every(validId),'Sorteio inválido.');
    const games=new Map();
    for(const m of t.matches){
      assert(m && validId(m.id) && !games.has(m.id) && ['pickup','group','knockout','third'].includes(m.stage) && int(m.round,0,20) && int(m.index,0,20000) && typeof m.resolved==='boolean' && typeof m.bye==='boolean' && Array.isArray(m.scores),'Jogo inválido.');
      assert((m.stage==='pickup')===(t.kind==='pickup') && (m.teamA===null || teams.has(m.teamA)) && (m.teamB===null || teams.has(m.teamB)) && (!m.teamA || m.teamA!==m.teamB),'Times do jogo inválidos.');
      for(const side of ['A','B']){const s=m[`source${side}`];if(s!==null){assert(s && ['winner','loser'].includes(s.result) && games.has(s.matchId),'Chave inválida.');const parent=games.get(s.matchId);assert(m[`team${side}`]===(parent.resolved?parent[s.result]:null),'Chave inconsistente.');}}
      if(['pickup','group'].includes(m.stage))assert(m.teamA && m.teamB && !m.bye && m.sourceA===null && m.sourceB===null,'Partida inválida.');
      if(m.stage==='group'){const g=t.groups.find(g=>g.id===m.groupId);assert(g && g.teamIds.includes(m.teamA) && g.teamIds.includes(m.teamB),'Jogo fora do grupo.');}
      if(m.resolved && !m.bye){assert(m.teamA && m.teamB && [m.sourceA,m.sourceB].every(s=>!s || games.get(s.matchId)?.resolved),'Resultado com confronto anterior pendente.');assert(m.scores.length===1,'Placar inválido.');const winner=validateScore(m,m.scores[0],m.penalties);assert(m.winner===(winner===null?null:winner===0?m.teamA:m.teamB) && m.loser===(winner===null?null:winner===0?m.teamB:m.teamA),'Vencedor inconsistente.');}
      else if(m.bye)assert(m.resolved && (!m.teamA || !m.teamB) && m.winner===(m.teamA || m.teamB) && m.loser===null && m.scores.length===0 && m.penalties===null,'Passagem automática inválida.');
      else assert(m.scores.length===0 && m.penalties===null && m.winner===null && m.loser===null,'Jogo pendente com placar.');
      games.set(m.id,m);
    }
    assert(t.bracketGenerated===t.matches.some(m=>m.stage==='knockout'),'Situação das eliminatórias inconsistente.');
    if(t.bracketGenerated && t.format==='groups')assert(groupComplete(t),'Eliminatórias com grupos pendentes.');
    if(editable(t))assert(t.matches.length===0 && !t.bracketGenerated && (t.status==='drawn' || !t.groups.length),'Preparação com jogos iniciados.');
    else if(t.kind==='pickup')assert(!t.groups.length && !t.bracketGenerated && (t.status!=='finished' || t.matches.length>0 && t.matches.every(m=>m.resolved)),'Pelada inconsistente.');
    else {
      assert(t.matches.length>0 && (t.format!=='groups' || grouped.size===teams.size),'Campeonato sem jogos ou grupos.');
      if(t.format==='groups'){const matches=t.matches.filter(m=>m.stage==='group'),pairs=matches.map(m=>`${m.groupId}:${[m.teamA,m.teamB].sort().join(':')}`);assert(new Set(pairs).size===pairs.length && pairs.length===t.groups.reduce((n,g)=>n+g.teamIds.length*(g.teamIds.length-1)/2,0),'Jogos de grupos repetidos ou incompletos.');}
      const check=copy(t);resolve(check);assert(check.status===t.status && JSON.stringify(check.matches)===JSON.stringify(t.matches),'Resultados ou chave inconsistentes.');
    }
    return t;
  }
  const api={SPORTS,SIZES,isFootball,editable,create,configure,reset,addPlayer,updatePlayer,removePlayer,addTeam,renameTeam,removeTeam,arrivalPriority,eligiblePlayers,presentReserves,nextTeams,setArrivalOrder,setArrival,arrivalBlock,getTeamCount,defaultTeamName,capacity,canDraw,drawTeams,applyTeams,groupCapacities,setGroups,drawGroups,start,addGame,removeGame,finishPickup,ready,recordScore,validateScore,correctionImpact,stats,standings,unresolvedTies,setTieBreak,groupComplete,generateKnockout,finalMatch,podium,roundName,teamName,validateTournament};
  root.FootballEngine=api;if(typeof module!=='undefined' && module.exports)module.exports=api;
})(globalThis);
