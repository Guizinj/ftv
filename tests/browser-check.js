/* Verificação real no Chrome/Edge usando somente Node e o protocolo do navegador.
   Uso: node tests/browser-check.js. Os screenshots ficam na pasta temporária do sistema. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'quadra-browser-'));
const candidates = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean);
const executable = candidates.find(file => fs.existsSync(file));
assert.ok(executable, 'Chrome ou Edge deve estar instalado, ou informe CHROME_PATH.');
let browser, server, socket;
const pending = new Map(); let serial = 0;
const errors = [];
async function send(method, params = {}) {
  const id = ++serial;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`Tempo esgotado: ${method}`)); }, 15000);
    pending.set(id, { resolve: result => { clearTimeout(timeout); resolve(result); }, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
async function waitFor(expression) {
  for (let i = 0; i < 80; i++) { if (await evaluate(expression)) return; await pause(100); }
  throw new Error(`Condição não atendida: ${expression}`);
}
async function click(selector) { await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); }
async function set(selector, value) { await evaluate(`document.querySelector(${JSON.stringify(selector)}).value=${JSON.stringify(value)}`); }
async function change(selector, value) {
  await set(selector,value);
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).dispatchEvent(new Event('change',{bubbles:true}))`);
}
const savedLast = 'JSON.parse(localStorage.getItem("quadra.campeonatos.v1")).tournaments.at(-1)';
async function finishGroupGames() {
  await evaluate(`(()=>{const data=JSON.parse(localStorage.getItem('quadra.campeonatos.v1')),t=data.tournaments.at(-1);for(const m of t.matches.filter(m=>m.stage==='group')){const g=t.groups.find(g=>g.id===m.groupId),r=FTVEngine.rulesFor(t,m),a=g.teamIds.indexOf(m.teamA)<g.teamIds.indexOf(m.teamB);FTVEngine.recordScore(t,m.id,Array.from({length:(r.bestOf+1)/2},()=>a?[r.points,10]:[10,r.points]))}localStorage.setItem('quadra.campeonatos.v1',JSON.stringify(data));location.hash='/campeonato/'+t.id+'/classificacao';location.reload()})()`);
  await waitFor('!!document.querySelector("[data-action=generate]")');
}
async function importBackup(data) {
  await evaluate(`(()=>{const dt=new DataTransfer();dt.items.add(new File([${JSON.stringify(JSON.stringify(data))}],'backup.json',{type:'application/json'}));const input=document.querySelector('#import-file');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await waitFor('!!document.querySelector(".tournament-list")');
}
async function screenshot(name, width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 720 });
  await pause(100);
  assert.equal(await evaluate(`document.documentElement.scrollWidth > ${width}`), false, `Sem vazamento horizontal em ${width}px`);
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(folder, name), Buffer.from(shot.data, 'base64'));
}
(async () => {
  try {
    server = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), windowsHide: true, stdio: 'pipe', env: { ...process.env, PORT: '4179' } });
    for (let i = 0; i < 50; i++) { try { if ((await fetch('http://127.0.0.1:4179')).ok) break; } catch {} await pause(100); }
    browser = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--remote-debugging-port=0', `--user-data-dir=${folder}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
    const activePortFile = path.join(folder, 'DevToolsActivePort');
    let port;
    for (let i = 0; i < 100; i++) {
      try { const value = fs.readFileSync(activePortFile, 'utf8').split('\n')[0]; if (/^\d+$/.test(value)) { port = value; break; } }
      catch (error) { if (!['ENOENT', 'EBUSY', 'EACCES'].includes(error.code)) throw error; }
      await pause(100);
    }
    assert.ok(port, 'Navegador deve iniciar.');
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    socket = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl); await once(socket, 'open');
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.id) { const job = pending.get(message.id); if (job) { pending.delete(message.id); message.error ? job.reject(new Error(message.error.message)) : job.resolve(message.result); } }
      if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
      if (message.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
    });
    await send('Page.enable'); await send('Runtime.enable');
    await send('Page.navigate', { url: 'http://127.0.0.1:4179' });
    await waitFor('!!document.querySelector(".tournament-list")');
    assert.equal(await evaluate('document.title'), 'Feras Futevôlei');
    assert.equal(await evaluate('document.querySelector(".brand-mark use").getAttribute("href")'), '#i-trophy');
    assert.equal(await evaluate('document.querySelectorAll(".hero,.sidebar-tip,.dashboard-aside").length'), 0);
    assert.equal(await evaluate('document.querySelectorAll(".tournament-card").length'), 1);
    assert.ok(await evaluate('document.body.textContent.includes("Demonstração")'));
    await screenshot('desktop-home.png', 1440, 1040);
    await screenshot('mobile-home.png', 390, 844);
    // Criação pelo formulário, não pela API interna.
    await click('[data-action="new"]'); await click('[data-action="new-ftv"]'); await set('#t-name', 'Copa dos amigos'); await set('#t-format', 'knockout');
    await evaluate('document.querySelector("#t-format").dispatchEvent(new Event("change", {bubbles:true}))');
    await evaluate('document.querySelector("#settings-form").requestSubmit()');
    await waitFor('!!document.querySelector("#player-form")');
    await click('[data-action="bulk"]'); await set('#bulk-names', 'João\nPedro\nLucas\nDiego\nCarlos\nBruno\nRafael\nTiago');
    await evaluate('document.querySelector("#bulk-form").requestSubmit()');
    assert.equal(await evaluate('document.querySelectorAll(".player-row").length'), 8);
    for (let i = 0; i < 4; i++) await evaluate(`document.querySelectorAll('[data-player-experienced]')[${i}].click()`);
    await set('#pairing-mode','twoLists'); await evaluate('document.querySelector("#pairing-mode").dispatchEvent(new Event("change",{bubbles:true}))');
    const playerIds = await evaluate('JSON.parse(localStorage.getItem("quadra.campeonatos.v1")).tournaments.at(-1).players.map(p=>p.id)');
    await click('[data-action="manual-teams"]');
    assert.equal(await evaluate('document.querySelectorAll(".manual-pair").length'), 4);
    await set('#manual-0-0', playerIds[0]);
    await evaluate('document.querySelector("#manual-0-0").dispatchEvent(new Event("change",{bubbles:true}))');
    assert.equal(await evaluate(`document.querySelector('#manual-0-1 option[value="${playerIds[1]}"]').disabled`), true, 'Dois experientes devem ser bloqueados.');
    assert.equal(await evaluate(`document.querySelector('#manual-1-0 option[value="${playerIds[0]}"]').disabled`), true, 'Um jogador selecionado não deve estar disponível em outra dupla.');
    await screenshot('mobile-manual-teams.png', 390, 844);
    await click('#modal [data-action="close"]');
    assert.equal(await evaluate('JSON.parse(localStorage.getItem("quadra.campeonatos.v1")).tournaments.at(-1).teams.length'), 0, 'Cancelar não deve aplicar uma seleção parcial.');
    await click('[data-action="draw"]');
    await waitFor('!!document.querySelector("#draw-confirm-form")');
    assert.equal(await evaluate('JSON.parse(localStorage.getItem("quadra.campeonatos.v1")).tournaments.at(-1).teams.length'),0);
    await evaluate('document.querySelector("#draw-confirm-form").requestSubmit()');
    assert.equal(await evaluate('document.querySelectorAll("#main .teams-grid .team-card").length'), 4);
    assert.equal(await evaluate('JSON.parse(localStorage.getItem("quadra.campeonatos.v1")).tournaments.at(-1).teams.every(team=>{const t=JSON.parse(localStorage.getItem("quadra.campeonatos.v1")).tournaments.at(-1);return team.playerIds.filter(id=>t.players.find(p=>p.id===id).experienced).length===1})'), true);
    const drawnPairs = await evaluate('JSON.parse(localStorage.getItem("quadra.campeonatos.v1")).tournaments.at(-1).teams.map(team=>team.playerIds)');
    await click('[data-action="manual-teams"]');
    assert.deepEqual(await evaluate('[...document.querySelectorAll("#manual-teams-form select")].map(select=>select.value)'), drawnPairs.flat(), 'Editor deve abrir com as duplas existentes.');
    await evaluate('for(const select of document.querySelectorAll("#manual-teams-form select")){select.value="";select.dispatchEvent(new Event("change",{bubbles:true}))}');
    await click('#modal [data-action="close"]');
    assert.deepEqual(await evaluate('JSON.parse(localStorage.getItem("quadra.campeonatos.v1")).tournaments.at(-1).teams.map(team=>team.playerIds)'), drawnPairs, 'Cancelar deve preservar as duplas sorteadas.');
    await click('[data-action="manual-teams"]');
    await evaluate('for(const select of document.querySelectorAll("#manual-teams-form select")){select.value="";select.dispatchEvent(new Event("change",{bubbles:true}))}');
    const manualPairs = playerIds.slice(0, 4).map((id, i) => [id, playerIds[i + 4]]);
    for (let i = 0; i < manualPairs.length; i++) for (let side = 0; side < 2; side++) {
      await set(`#manual-${i}-${side}`, manualPairs[i][side]);
      await evaluate(`document.querySelector('#manual-${i}-${side}').dispatchEvent(new Event('change',{bubbles:true}))`);
    }
    await evaluate('document.querySelector("#manual-teams-form").requestSubmit()');
    assert.equal(await evaluate('document.querySelector("#modal").open'), false);
    assert.deepEqual(await evaluate('JSON.parse(localStorage.getItem("quadra.campeonatos.v1")).tournaments.at(-1).teams.map(team=>team.playerIds)'), manualPairs);
    await send('Page.reload'); await waitFor('!!document.querySelector(".team-card")');
    assert.equal(await evaluate('document.querySelectorAll("#main .teams-grid .team-card").length'), 4);
    await screenshot('mobile-players.png', 390, 844);
    await click('[data-action="start"]');
    await waitFor('!!document.querySelector(".match-card") && !document.querySelector("#player-form")');
    assert.equal(await evaluate('document.querySelectorAll(".match-card").length'), 4);
    await screenshot('mobile-games.png', 390, 844);
    await click('[data-action="score"]'); await set('[name="a0"]', '18'); await set('[name="b0"]', '17');
    await evaluate('document.querySelector("#score-form").requestSubmit()');
    assert.ok(await evaluate('document.querySelector("#score-error").textContent.includes("vantagem")'));
    await set('[name="b0"]', '12'); await evaluate('document.querySelector("#score-form").requestSubmit()');
    for (let i = 0; i < 3; i++) {
      await click('[data-action="score"]'); await set('[name="a0"]', '18'); await set('[name="b0"]', '14'); await evaluate('document.querySelector("#score-form").requestSubmit()');
    }
    assert.equal(await evaluate('JSON.parse(localStorage.getItem("quadra.campeonatos.v1")).tournaments.at(-1).status'), 'finished');
    await evaluate('location.hash=location.hash.replace(/jogos$/, "resumo")'); await waitFor('!!document.querySelector(".podium")');
    assert.equal(await evaluate('document.querySelectorAll(".podium-card").length'), 3);
    await screenshot('mobile-podium.png', 390, 844);
    await send('Page.reload'); await waitFor('!!document.querySelector(".podium")');
    assert.ok(await evaluate('document.body.textContent.includes("Copa dos amigos")'));
    await evaluate('location.hash=location.hash.replace(/resumo$/, "chave")'); await waitFor('!!document.querySelector(".bracket")');
    await screenshot('desktop-bracket.png', 1440, 1000); await screenshot('mobile-bracket.png', 360, 800);
    // Demonstração de grupos: conclui, gera mata-mata e confere a tabela na interface.
    await evaluate(`(() => { const data=JSON.parse(localStorage.getItem('quadra.campeonatos.v1'));const t=data.tournaments[0];for(const m of t.matches.filter(m=>m.stage==='group'&&!m.resolved)){const g=t.groups.find(g=>g.id===m.groupId);const win=g.teamIds.indexOf(m.teamA)<g.teamIds.indexOf(m.teamB);FTVEngine.recordScore(t,m.id,[win?[18,10]:[10,18]]);}for(const g of t.groups){if(FTVEngine.unresolvedTies(t,g.id).length) FTVEngine.setTieBreak(t,g.id,g.teamIds);}localStorage.setItem('quadra.campeonatos.v1',JSON.stringify(data));location.hash='/campeonato/'+t.id+'/classificacao';location.reload();})()`);
    await waitFor('!!document.querySelector("[data-action=generate]")');
    // Reproduz a tabela com nomes longos e pontuações de três dígitos.
    await evaluate(`(()=>{const data=JSON.parse(localStorage.getItem('quadra.campeonatos.v1'));const t=data.tournaments[0];t.players.forEach((p,i)=>{p.name='Jogador com sobrenome comprido '+(i+1)});for(const m of t.matches.filter(m=>m.stage==='group')){const g=t.groups.find(g=>g.id===m.groupId);const win=g.teamIds.indexOf(m.teamA)<g.teamIds.indexOf(m.teamB);FTVEngine.recordScore(t,m.id,[win?[180,178]:[178,180]])}localStorage.setItem('quadra.campeonatos.v1',JSON.stringify(data));location.reload()})()`);
    await waitFor('!!document.querySelector("[data-action=generate]")');
    for (const width of [320, 360, 375, 390, 430, 721, 768, 1024, 1536]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: width < 720 });
      await pause(50);
      assert.equal(await evaluate(`document.documentElement.scrollWidth > ${width}`), false, `Classificação não deve alargar a página em ${width}px.`);
      assert.equal(await evaluate(`[...document.querySelectorAll(".table-wrap")].every(el=>el.getBoundingClientRect().left>=0 && el.getBoundingClientRect().right<=${width})`), true, `Tabelas devem ficar dentro da tela em ${width}px.`);
      if (width === 320) assert.ok(await evaluate('[...document.querySelectorAll(".table-wrap")].some(el=>el.scrollWidth>el.clientWidth)'), 'Colunas excedentes devem ter rolagem local em 320px.');
      if (width < 480) {
        assert.ok(await evaluate(`(()=>{const wrappers=[...document.querySelectorAll('.table-wrap')];for(const el of wrappers){el.scrollLeft=el.scrollWidth;const last=el.querySelector('tbody tr:last-child td:last-child');if(last.getBoundingClientRect().right>el.getBoundingClientRect().right+1)return false;el.scrollLeft=0}return scrollX===0})()`), 'A última coluna deve ser acessível sem deslocar a página.');
      }
    }
    await screenshot('mobile-groups.png', 390, 844); await click('[data-action="generate"]'); await waitFor('!!document.querySelector(".bracket")');
    assert.equal(await evaluate('document.querySelectorAll(".bracket-round").length'), 2);
    // JSON exportado deve ser válido e nomes com HTML devem permanecer texto.
    assert.equal(await evaluate('FTVEngine.validateStore(JSON.parse(localStorage.getItem("quadra.campeonatos.v1"))).tournaments.length'), 2);
    await evaluate(`(()=>{const data=JSON.parse(localStorage.getItem('quadra.campeonatos.v1'));data.tournaments[0].players[0].name='<img src=x onerror=alert(1)>';localStorage.setItem('quadra.campeonatos.v1',JSON.stringify(data));location.hash=location.hash.replace(/chave$/, 'participantes');location.reload()})()`);
    await waitFor('!!document.querySelector(".player-row")'); assert.equal(await evaluate('document.querySelectorAll("#main img").length'), 0);
    await screenshot('mobile-small.png', 320, 760);
    // Somente o terceiro set usa 15; os dois primeiros mantêm a regra da final.
    await evaluate(`(()=>{const data=JSON.parse(localStorage.getItem('quadra.campeonatos.v1'));const t=FTVEngine.createTournament({name:'Teste terceiro set',format:'knockout',settings:{bestOf:3,finalBestOf:3,finalPoints:21}});for(const name of ['Jogador A','Jogador B','Jogador C','Jogador D'])FTVEngine.addPlayer(t,name);FTVEngine.drawTeams(t);FTVEngine.startTournament(t);data.tournaments.push(t);localStorage.setItem('quadra.campeonatos.v1',JSON.stringify(data));location.hash='/campeonato/'+t.id+'/jogos';location.reload()})()`);
    await waitFor('!!document.querySelector("[data-action=score]")'); await click('[data-action="score"]');
    assert.ok(await evaluate('document.querySelector(".score-rules").textContent.includes("21 pontos") && document.querySelector(".score-rules").textContent.includes("15 pontos")'));
    for (const [name, value] of Object.entries({a0:21,b0:10,a1:10,b1:21,a2:18,b2:10})) await set(`[name="${name}"]`, String(value));
    await evaluate('document.querySelector("#score-form").requestSubmit()');
    assert.ok(await evaluate('document.querySelector("#score-error").textContent.includes("set 3") && document.querySelector("#score-error").textContent.includes("15 pontos")'));
    await set('[name="a2"]', '15'); await set('[name="b2"]', '13');
    await evaluate('document.querySelector("#score-form").requestSubmit()');
    assert.equal(await evaluate('document.querySelector("#modal").open'), false);
    assert.deepEqual(await evaluate('JSON.parse(localStorage.getItem("quadra.campeonatos.v1")).tournaments.at(-1).matches[0].scores'), [[21,10],[10,21],[15,13]]);
    await send('Page.reload'); await waitFor('!!document.querySelector(".section-tabs")');
    assert.ok(await evaluate('document.body.textContent.includes("Teste terceiro set")'));
    // Prata pela interface: modelo, prévias canceláveis e grupos manuais persistidos.
    await click('[data-action="new"]'); await click('[data-action="new-ftv"]'); await change('#t-template','silver');
    assert.equal(await evaluate('document.querySelector("#t-pairing").value'),'twoLists');
    assert.equal(await evaluate('document.querySelector("#phase-group-cap").value'),'15');
    assert.equal(await evaluate('document.querySelector("[data-phase=quarter]").hidden'),true);
    await change('#t-crossing','random');
    await evaluate('document.querySelector("[data-phase=group]").open=true');
    await screenshot('mobile-prata-settings.png',320,760);
    await evaluate('document.querySelector("#settings-form").requestSubmit()');
    await waitFor('!!document.querySelector("#player-form")');
    assert.equal(await evaluate(`${savedLast}.players.length`),0,'Modelo não deve cadastrar atletas fictícios.');
    await click('[data-action="bulk"]'); await set('#bulk-names',Array.from({length:16},(_,i)=>`Prata Atleta ${i+1}`).join('\n'));
    await evaluate('document.querySelector("#bulk-form").requestSubmit()');
    for(let i=0;i<8;i++) await evaluate(`document.querySelectorAll('[data-player-experienced]')[${i}].click()`);
    await click('[data-action="draw"]'); await click('#modal [data-action="close"]');
    assert.equal(await evaluate(`${savedLast}.drawHistory.length`),0);
    await click('[data-action="draw"]'); await evaluate('document.querySelector("#draw-confirm-form").requestSubmit()');
    assert.equal(await evaluate('document.querySelector("[data-action=start]").disabled'),true);
    await click('[data-action="draw-groups"]'); await click('#modal [data-action="close"]');
    assert.equal(await evaluate(`${savedLast}.groups.length`),0);
    await click('[data-action="manual-groups"]');
    const silverIds=await evaluate(`${savedLast}.teams.map(team=>team.id)`);
    await change('#group-0-0',silverIds[0]);
    assert.equal(await evaluate(`document.querySelector('#group-1-0 option[value="${silverIds[0]}"]').disabled`),true);
    assert.equal(await evaluate('document.querySelector("#groups-form").checkValidity()'),false);
    for(let i=0;i<8;i++) await change(`#group-${Math.floor(i/4)}-${i%4}`,silverIds[i]);
    await screenshot('mobile-manual-groups.png',390,844);
    await evaluate('document.querySelector("#groups-form").requestSubmit()');
    const silverGroups=await evaluate(`${savedLast}.groups`);
    await send('Page.reload'); await waitFor('!!document.querySelector(".groups-section")');
    assert.deepEqual(await evaluate(`${savedLast}.groups`),silverGroups);
    await screenshot('desktop-prepared-groups.png',1366,1000);
    await click('[data-action="start"]'); await waitFor('!!document.querySelector(".match-card")');
    assert.equal(await evaluate(`${savedLast}.matches.length`),12);
    await click('[data-action="score"]'); await set('[name="a0"]','12'); await set('[name="b0"]','11');
    await evaluate('document.querySelector("#score-form").requestSubmit()');
    assert.ok(await evaluate('document.querySelector("#score-error").textContent.includes("teto de 15")'));
    await set('[name="a0"]','15'); await set('[name="b0"]','14');
    await evaluate('document.querySelector("#score-form").requestSubmit()');
    assert.equal(await evaluate('document.querySelector("#modal").open'),false);
    await finishGroupGames(); await click('[data-action="generate"]');
    assert.equal(await evaluate(`${savedLast}.matches.length`),12,'Prévia não deve gerar confrontos definitivos.');
    await click('#modal [data-action="close"]');
    assert.equal(await evaluate(`${savedLast}.bracketGenerated`),false);
    await click('[data-action="generate"]'); await evaluate('document.querySelector("#draw-confirm-form").requestSubmit()');
    await waitFor('!!document.querySelector(".bracket")');
    assert.equal(await evaluate(`${savedLast}.matches.length`),16);
    assert.equal(await evaluate(`${savedLast}.drawHistory.at(-1).method`),'random');
    // Ouro: todos experientes, montagem sem restrição, terceiro set editável e pódio com duas posições.
    await click('[data-action="new"]'); await click('[data-action="new-ftv"]'); await change('#t-template','gold');
    assert.equal(await evaluate('document.querySelector("[data-phase=semi]").hidden'),true);
    await evaluate('document.querySelector("[data-phase=final]").open=true');
    await change('#phase-final-thirdSetPoints','11');
    await screenshot('mobile-ouro-settings.png',390,844);
    await evaluate('document.querySelector("#settings-form").requestSubmit()'); await waitFor('!!document.querySelector("#player-form")');
    await click('[data-action="bulk"]'); await set('#bulk-names',Array.from({length:8},(_,i)=>`Ouro Atleta ${i+1}`).join('\n'));
    await evaluate('document.querySelector("#bulk-form").requestSubmit()');
    for(let i=0;i<8;i++) await evaluate(`document.querySelectorAll('[data-player-experienced]')[${i}].click()`);
    assert.equal(await evaluate('document.querySelector("[data-action=draw]").disabled'),false);
    await click('[data-action="draw"]'); await evaluate('document.querySelector("#draw-confirm-form").requestSubmit()');
    await click('[data-action="manual-teams"]'); await click('#manual-separate');
    await evaluate('document.querySelector("#manual-teams-form").requestSubmit()');
    assert.equal(await evaluate(`${savedLast}.settings.separateExperienced`),false);
    await click('[data-action="draw-groups"]'); await evaluate('document.querySelector("#draw-confirm-form").requestSubmit()');
    await click('[data-action="start"]'); await waitFor('!!document.querySelector(".match-card")');
    await finishGroupGames();
    assert.ok(await evaluate('document.querySelector(".table-wrap").textContent.includes("SS")'));
    await screenshot('mobile-ouro-ranking.png',320,760);
    await click('[data-action="generate"]'); await waitFor('!!document.querySelector(".bracket")');
    assert.equal(await evaluate(`${savedLast}.matches.length`),7);
    assert.equal(await evaluate('document.querySelectorAll(".bracket-round").length'),1);
    await click('[data-action="score"]');
    for(const [key,value] of Object.entries({a0:18,b0:10,a1:10,b1:18,a2:11,b2:9})) await set(`[name="${key}"]`,String(value));
    await screenshot('mobile-configured-score.png',390,844);
    await evaluate('document.querySelector("#score-form").requestSubmit()');
    assert.equal(await evaluate(`${savedLast}.status`),'finished');
    await evaluate('location.hash=location.hash.replace(/chave$/,"resumo")'); await waitFor('!!document.querySelector(".podium")');
    assert.equal(await evaluate('document.querySelectorAll(".podium-card").length'),2);
    await screenshot('mobile-ouro-podium.png',390,844);
    // Pelada: modalidade, goleiros, sorteio, reservas, montagem manual e histórico por gols.
    await click('[data-action="new"]'); await screenshot('mobile-activity-choice.png',390,844);
    await click('[data-action="new-pickup"]'); await change('#fb-sport','futsal');
    assert.equal(await evaluate('document.querySelector("#fb-size").value'),'5');
    assert.equal(await evaluate('document.querySelector("#fb-formation option[value=balanced]")'),null,'Pelada não oferece sorteio por nível.');
    assert.equal(await evaluate('document.querySelector("#fb-formation").value'),'random');
    assert.equal(await evaluate('document.querySelector("#fb-count")'),null,'Pelada não pede quantidade de times antes do cadastro.');
    await set('#fb-name','Pelada de sábado'); await screenshot('mobile-pickup-settings.png',320,760);
    await evaluate('document.querySelector("#fb-settings-form").requestSubmit()');
    await waitFor('!!document.querySelector("#fb-player-form")');
    assert.equal(await evaluate(`${savedLast}.kind`),'pickup');
    assert.equal(await evaluate('document.querySelector("#fb-player-level")'),null,'Cadastro da pelada não pede nível.');
    assert.equal(await evaluate('document.querySelector("[data-action=fb-draw]").disabled'),true);
    await click('[data-action="fb-bulk"]'); await set('#fb-bulk-names',Array.from({length:18},(_,i)=>`Pelada Jogador ${i+1}`).join('\n'));
    await evaluate('document.querySelector("#fb-bulk-form").requestSubmit()');
    assert.ok(await evaluate('document.querySelector("#fb-auto-summary").textContent.includes("3 times de 5 · 3 reservas")'));
    await click('[data-action="fb-draw"]');
    assert.equal(await evaluate('document.querySelectorAll("#fb-confirm-draw .football-team").length'),3);
    await click('#modal [data-action="close"]');
    await click('[data-action="fb-settings"]');await set('#fb-size','6');await evaluate('document.querySelector("#fb-settings-form").requestSubmit()');
    assert.ok(await evaluate('document.querySelector("#fb-auto-summary").textContent.includes("3 times de 6 · 0 reservas")'));
    await click('[data-action="fb-settings"]');await set('#fb-size','5');await evaluate('document.querySelector("#fb-settings-form").requestSubmit()');
    for(let i=0;i<6;i++)await evaluate('document.querySelectorAll("[data-action=fb-remove-player]")[document.querySelectorAll("[data-action=fb-remove-player]").length-1].click()');
    assert.ok(await evaluate('document.querySelector("#fb-auto-summary").textContent.includes("2 times de 5 · 2 reservas")'));
    // Aumentar a lista novamente também recalcula o total, sem escolher uma quantidade de times.
    await click('[data-action="fb-bulk"]'); await set('#fb-bulk-names','Pelada Jogador 13\nPelada Jogador 14\nPelada Jogador 15');
    await evaluate('document.querySelector("#fb-bulk-form").requestSubmit()');
    assert.ok(await evaluate('document.querySelector("#fb-auto-summary").textContent.includes("3 times de 5 · 0 reservas")'));
    for(let i=0;i<3;i++)await evaluate('document.querySelectorAll("[data-action=fb-remove-player]")[document.querySelectorAll("[data-action=fb-remove-player]").length-1].click()');
    for(let i=0;i<2;i++){
      await evaluate(`document.querySelectorAll('[data-action="fb-player-edit"]')[${i}].click()`);
      assert.equal(await evaluate('document.querySelector("#fb-edit-level")'),null,'Editar jogador da pelada não pede nível.');
      await click('#fb-edit-goalie');
      await evaluate('document.querySelector("#fb-edit-player").requestSubmit()');
    }
    await click('[data-action="fb-draw"]');
    assert.equal(await evaluate(`${savedLast}.teams.length`),0);
    await screenshot('mobile-pickup-draw.png',390,844); await click('#modal [data-action="close"]');
    assert.equal(await evaluate(`${savedLast}.drawHistory.length`),0);
    await click('[data-action="fb-draw"]'); await evaluate('document.querySelector("#fb-confirm-draw").requestSubmit()');
    assert.equal(await evaluate('document.querySelector("#modal").open'),false);
    assert.equal(await evaluate('/níve(?:l|is)/i.test(document.querySelector("#main").textContent)'),false,'Pelada não exibe níveis ou força dos times.');
    assert.equal(await evaluate(`${savedLast}.reserveIds.length`),2);
    assert.equal(await evaluate(`(()=>{const t=${savedLast};return t.teams.every(team=>team.playerIds.filter(id=>t.players.find(p=>p.id===id).goalkeeper).length===1)})()`),true);
    await evaluate('document.querySelector(".teams-section").scrollIntoView()');
    await screenshot('mobile-pickup-teams.png',390,844); await screenshot('desktop-pickup-teams.png',1366,1000);
    const previousPlayer=await evaluate(`${savedLast}.teams[0].playerIds[0]`),reserve=await evaluate(`${savedLast}.reserveIds[0]`);
    await click('[data-action="fb-manual"]');
    assert.equal(await evaluate('[...document.querySelectorAll("#fb-manual-form option")].some(o=>/ · N[1-5]/.test(o.textContent))'),false,'Montagem da pelada não exibe níveis.');
    await change('#fb-slot-0-0',reserve);await set('#fb-manual-name-0','Time da resenha');
    assert.equal(await evaluate(`document.querySelector('#fb-slot-1-0 option[value="${reserve}"]').disabled`),true);
    await evaluate('document.querySelector("#fb-manual-form").requestSubmit()');
    assert.equal(await evaluate(`${savedLast}.teams[0].name`),'Time da resenha');
    assert.ok(await evaluate(`${savedLast}.reserveIds.includes(${JSON.stringify(previousPlayer)})`));
    const quickBeforeReload=await evaluate(savedLast);
    await send('Page.reload');await waitFor('!!document.querySelector(".football-teams")');
    assert.deepEqual(await evaluate(savedLast),quickBeforeReload);
    await click('[data-action="fb-start"]');await waitFor('!!document.querySelector("[data-action=fb-score]")');
    assert.equal(await evaluate('document.querySelectorAll("#mobile-nav a").length'),4,'Peladas não precisam de uma aba de mata-mata.');
    await click('[data-action="fb-score"]');await set('#fb-goals-a','2');await set('#fb-goals-b','2');
    await evaluate('document.querySelector("#fb-score-form").requestSubmit()');
    assert.equal(await evaluate(`${savedLast}.matches[0].winner`),null);
    await click('[data-action="fb-new-game"]');await evaluate('document.querySelector("#fb-game-form").requestSubmit()');
    await evaluate('document.querySelectorAll("[data-action=fb-score]")[1].click()');
    await set('#fb-goals-a','4');await set('#fb-goals-b','1');await evaluate('document.querySelector("#fb-score-form").requestSubmit()');
    await click('[data-action="fb-finish"]');assert.equal(await evaluate(`${savedLast}.status`),'finished');
    await evaluate('location.hash=location.hash.replace(/jogos$/,"classificacao")');await waitFor('!!document.querySelector(".table-wrap")');
    for(const width of [320,390,768,1366])await screenshot(`football-ranking-${width}.png`,width,844);
    assert.ok(await evaluate('document.querySelector(".table-wrap").textContent.includes("PTS")'));
    // Campeonato de times prontos: grupos, empates manuais, final com pênaltis e correção.
    await click('[data-action="new"]');await click('[data-action="new-football"]');
    await change('#fb-sport','football');await change('#fb-format','groups');await set('#fb-name','Copa de futebol');
    await evaluate('document.querySelector("#fb-settings-form").requestSubmit()');await waitFor('!!document.querySelector("#fb-team-form")');
    await click('[data-action="fb-bulk"]');await set('#fb-bulk-names','Amigos FC\nResenha FC\nUnião da galera\nFeras FC');
    await evaluate('document.querySelector("#fb-bulk-form").requestSubmit()');
    assert.equal(await evaluate(`${savedLast}.players.length`),0);
    await click('[data-action="fb-groups"]');
    const clubIds=await evaluate(`${savedLast}.teams.map(team=>team.id)`);
    for(let i=0;i<4;i++)await change(`#fb-group-0-${i}`,clubIds[i]);
    await evaluate('document.querySelector("#fb-groups-form").requestSubmit()');
    await click('[data-action="fb-start"]');await waitFor('!!document.querySelector("[data-action=fb-score]")');
    assert.equal(await evaluate(`${savedLast}.matches.length`),6);
    await click('[data-action="fb-score"]');await set('#fb-goals-a','1');await set('#fb-goals-b','1');
    await evaluate('document.querySelector("#fb-score-form").requestSubmit()');
    await evaluate(`(()=>{const data=JSON.parse(localStorage.getItem('quadra.campeonatos.v1')),t=data.tournaments.at(-1);for(const m of t.matches)FootballEngine.recordScore(t,m.id,[1,1]);localStorage.setItem('quadra.campeonatos.v1',JSON.stringify(data));location.hash='/campeonato/'+t.id+'/classificacao';location.reload()})()`);
    await waitFor('!!document.querySelector("[data-action=fb-tiebreak]")');await click('[data-action="fb-tiebreak"]');
    const tieOrder=await evaluate('[...document.querySelectorAll("#fb-tie-form select")].map(s=>s.value)');
    assert.equal(await evaluate('document.querySelectorAll("#fb-tie-form option:disabled").length'),0,'A ordem deve poder ser alterada pelos controles nativos.');
    await set('#fb-tie-0',tieOrder[1]);await set('#fb-tie-1',tieOrder[0]);
    await evaluate('document.querySelector("#fb-tie-form").requestSubmit()');
    assert.equal(await evaluate('document.querySelector("#modal").open'),false);
    await click('[data-action="fb-generate"]');await waitFor('!!document.querySelector(".bracket")');
    assert.equal(await evaluate(`${savedLast}.matches.length`),7);
    await screenshot('mobile-football-final.png',320,760);
    await click('[data-action="fb-score"]');await set('#fb-goals-a','1');await set('#fb-goals-b','1');
    await evaluate('document.querySelector("#fb-goals-b").dispatchEvent(new Event("input",{bubbles:true}))');
    assert.equal(await evaluate('document.querySelector("#fb-penalties").hidden'),false);
    await set('#fb-pen-a','4');await set('#fb-pen-b','4');await evaluate('document.querySelector("#fb-score-form").requestSubmit()');
    assert.ok(await evaluate('document.querySelector("#fb-score-error").textContent.includes("vencedor")'));
    await set('#fb-pen-b','5');await screenshot('mobile-football-penalties.png',390,844);
    await evaluate('document.querySelector("#fb-score-form").requestSubmit()');assert.equal(await evaluate(`${savedLast}.status`),'finished');
    await evaluate('location.hash=location.hash.replace(/chave$/,"resumo")');await waitFor('!!document.querySelector(".podium")');
    assert.equal(await evaluate('document.querySelectorAll(".podium-card").length'),2);
    await screenshot('mobile-football-podium.png',390,844);
    await evaluate('location.hash=location.hash.replace(/resumo$/,"jogos")');await waitFor('!!document.querySelector("[data-action=fb-score]")');
    await click('[data-action="fb-score"]');await set('#fb-goals-a','2');await set('#fb-goals-b','1');
    await evaluate('document.querySelector("#fb-score-form").requestSubmit()');
    assert.equal(await evaluate(`${savedLast}.bracketGenerated`),false);assert.equal(await evaluate(`${savedLast}.matches.length`),6);
    // Prioridade de chegada: presença explícita, ordem editável, primeiro jogo e fila persistida.
    await click('[data-action="new"]');await click('[data-action="new-pickup"]');await change('#fb-sport','futsal');
    await set('#fb-name','Pelada por chegada');await click('#fb-arrival-priority');
    await evaluate('document.querySelector("#fb-settings-form").requestSubmit()');await waitFor('!!document.querySelector("#fb-player-form")');
    await click('[data-action="fb-bulk"]');await set('#fb-bulk-names',Array.from({length:20},(_,i)=>`Chegada Jogador ${i+1}`).join('\n'));
    await click('#fb-bulk-arrived');await evaluate('document.querySelector("#fb-bulk-form").requestSubmit()');
    assert.deepEqual(await evaluate(`${savedLast}.arrivalOrder`),[]);
    assert.equal(await evaluate('document.querySelector("[data-action=fb-draw]").disabled'),true);
    const arrivalIds=await evaluate(`${savedLast}.players.map(p=>p.id)`);
    for(let i=0;i<10;i++)await click(`[data-action="fb-arrive"][data-id="${arrivalIds[i]}"]`);
    assert.equal(await evaluate('document.querySelector("[data-action=fb-draw]").disabled'),false);
    await click('[data-action="fb-arrival-order"]');
    await click('[data-arrival-move="down"]');await screenshot('mobile-arrival-order.png',320,760);
    await click('#modal [data-action="close"]');assert.deepEqual(await evaluate(`${savedLast}.arrivalOrder`),arrivalIds.slice(0,10));
    await click('[data-action="fb-arrival-order"]');await click('[data-arrival-move="down"]');
    await evaluate('document.querySelector("#fb-arrival-order-form").requestSubmit()');
    assert.deepEqual(await evaluate(`${savedLast}.arrivalOrder.slice(0,2)`),[arrivalIds[1],arrivalIds[0]]);
    for(let i=10;i<15;i++)await click(`[data-action="fb-arrive"][data-id="${arrivalIds[i]}"]`);
    await evaluate('document.querySelector(".arrival-toolbar").scrollIntoView()');await screenshot('mobile-arrival-players.png',390,844);
    await click('[data-action="fb-draw"]');await evaluate('document.querySelector("#fb-confirm-draw").requestSubmit()');
    assert.deepEqual(await evaluate(`${savedLast}.teams.slice(0,2).flatMap(team=>team.playerIds).sort()`),arrivalIds.slice(0,10).sort());
    assert.equal(await evaluate(`${savedLast}.teams.length`),3);
    assert.equal(await evaluate('document.querySelectorAll("#main .football-reserves").length'),0,'Quem não chegou não aparece como reserva presente.');
    await click('[data-action="fb-manual"]');
    assert.equal(await evaluate(`document.querySelector('#fb-slot-0-0 option[value="${arrivalIds[10]}"]')`),null,'Jogador posterior não pode furar a vez do primeiro jogo.');
    await click('#modal [data-action="close"]');
    const arrivalTeams=await evaluate(`${savedLast}.teams.map(team=>team.id)`);
    await click('[data-action="fb-start"]');await waitFor('!!document.querySelector(".arrival-queue")');
    assert.deepEqual(await evaluate(`${savedLast}.pickupQueue`),[arrivalTeams[2],arrivalTeams[0],arrivalTeams[1]]);
    await click('[data-action="fb-score"]');await set('#fb-goals-a','2');await set('#fb-goals-b','1');await evaluate('document.querySelector("#fb-score-form").requestSubmit()');
    await click('[data-action="fb-new-game"]');
    assert.equal(await evaluate('document.querySelector("#fb-game-form [name=a]").value'),arrivalTeams[2]);
    assert.equal(await evaluate('document.querySelector("#fb-game-form [name=b]").value'),arrivalTeams[0]);
    await evaluate('document.querySelector("#fb-game-form").requestSubmit()');
    const gamesBeforeArrival=await evaluate(`${savedLast}.matches`);
    await evaluate('location.hash=location.hash.replace(/jogos$/,"participantes")');await waitFor('!!document.querySelector("[data-action=fb-arrive]")');
    for(let i=15;i<20;i++)await click(`[data-action="fb-arrive"][data-id="${arrivalIds[i]}"]`);
    assert.equal(await evaluate(`${savedLast}.teams.length`),4);
    assert.deepEqual(await evaluate(`${savedLast}.matches`),gamesBeforeArrival,'Chegadas durante o jogo preservam resultados e jogos existentes.');
    const lateQueue=await evaluate(`${savedLast}.pickupQueue`);
    assert.deepEqual(lateQueue.slice(0,3),[arrivalTeams[1],arrivalTeams[2],arrivalTeams[0]]);
    assert.equal(lateQueue[3],await evaluate(`${savedLast}.teams[3].id`));
    await evaluate('location.hash=location.hash.replace(/participantes$/,"jogos")');await waitFor('!!document.querySelector(".arrival-queue")');
    for(const width of [320,390,768,1366])await screenshot(`arrival-queue-${width}.png`,width,844);
    await click('[data-action="fb-new-game"]');await evaluate('document.querySelector("#fb-game-form").requestSubmit()');
    await evaluate('document.querySelectorAll("[data-action=fb-remove-game]")[document.querySelectorAll("[data-action=fb-remove-game]").length-1].click()');
    assert.deepEqual(await evaluate(`${savedLast}.pickupQueue`),lateQueue,'Cancelar o jogo devolve os times ao início da fila.');
    await send('Page.reload');await waitFor('!!document.querySelector(".arrival-queue")');
    assert.deepEqual(await evaluate(`${savedLast}.pickupQueue`),lateQueue);
    assert.equal(await evaluate('/níve(?:l|is)/i.test(document.querySelector("#main").textContent)'),false);
    // Exportação real e restauração pelas mesmas entradas usadas no celular e notebook.
    await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:folder});
    await click('[data-action="backup"]'); await click('[data-action="export"]');
    let exported;
    for(let i=0;i<40;i++){exported=fs.readdirSync(folder).find(f=>/^feras-backup-.*\.json$/.test(f));if(exported)break;await pause(100);}
    assert.ok(exported,'Backup deve ser baixado.');
    const newBackup=JSON.parse(fs.readFileSync(path.join(folder,exported),'utf8'));
    assert.equal(newBackup.version,3);
    const oldBackup=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures/legacy-v1.json'),'utf8'));
    await importBackup(oldBackup);
    assert.equal(await evaluate('JSON.parse(localStorage.getItem("quadra.campeonatos.v1")).version'),3);
    assert.equal(await evaluate('JSON.parse(localStorage.getItem("quadra.campeonatos.v1")).tournaments.length'),oldBackup.tournaments.length);
    await importBackup(newBackup);
    assert.deepEqual(await evaluate('JSON.parse(localStorage.getItem("quadra.campeonatos.v1"))'),newBackup);
    assert.deepEqual(errors, [], 'Nenhuma exceção de JavaScript no navegador.');
    console.log(JSON.stringify({ result: 'OK', scenarios: ['desktop/mobile sem overflow', 'cadastro e sorteio', 'bloqueio de placar inválido', 'semifinais, bronze e final', 'pódio', 'persistência após recarregar', 'grupos e classificação', 'geração do mata-mata', 'Prata com 16 jogos', 'Ouro com 7 jogos', 'terceiro set configurável', 'prévias canceláveis', 'grupos manuais sem repetições', 'duplas entre experientes', 'pelada com goleiros e reservas', 'montagem manual de times', 'histórico de jogos e encerramento', 'campeonato com times prontos', 'desempate manual e pênaltis', 'correção de resultados do futebol', 'prioridade de chegada e primeiro jogo', 'ordem editável sem salvar ao cancelar', 'fila de times e chegadas durante o jogo', 'exportação e restauração de backups mistos v1/v2/v3', 'nomes tratados como texto'], screenshots: folder }));
  } finally { socket?.close(); browser?.kill(); server?.kill(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
