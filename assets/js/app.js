/* Interface e persistência. JavaScript puro, sem framework ou dependências. */
(function () {
  'use strict';
  const E = FTVEngine;
  const STORAGE_KEY = 'quadra.campeonatos.v1';
  const $ = selector => document.querySelector(selector);
  const icon = (name, extra = '') => `<svg class="icon ${extra}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const button = (label, action, style = 'primary', extra = '', image = '') => `<button class="button button-${style}" data-action="${action}" ${extra}>${image ? icon(image) : ''}${label}</button>`;
  const initials = name => name.trim().split(/\s+/).map(word => word[0]).slice(0, 2).join('').toUpperCase();
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const formatDate = date => { if (!date) return 'Data a definir'; const d = new Date(`${date}T12:00:00`); return Number.isNaN(d.getTime()) ? 'Data a definir' : new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(d).replace('.', ''); };
  const isFootball = t => FootballEngine.isFootball(t);
  const squadLabel = t => isFootball(t) ? 'times' : 'duplas';
  const formatLabel = t => t.format === 'pickup' ? 'Pelada rápida' : t.format === 'groups' ? ((t.groups.length || (t.settings.groupCount !== 'auto' ? t.settings.groupCount : 0)) * t.settings.qualifiers === 2 ? 'Grupos + final' : 'Grupos + mata-mata') : 'Mata-mata direto';
  const stateLabel = t => ({ draft: 'Em preparação', drawn: isFootball(t) ? 'Times definidos' : 'Duplas definidas', active: 'Em andamento', finished: 'Finalizado' }[t.status]);
  const badge = t => `<span class="badge badge-${t.status === 'active' ? 'live' : t.status === 'finished' ? 'finished' : 'draft'}">${t.status === 'active' ? '<span class="status-dot"></span>' : ''}${stateLabel(t)}</span>`;
  let state = { version: E.VERSION, tournaments: [] }, storageProblem = '', corruptData = null, filter = 'pending', toastTimer;
  const football = FootballUI.create({escape,icon,button,openModal,commit,go,toast:showToast,today,add(t) {
    if(corruptData !== null) throw new Error('Resolva o aviso de recuperação antes de continuar.');
    if(state.tournaments.length>=200) throw new Error('O limite é de 200 encontros. Exporte um backup e remova os antigos.');
    state.tournaments.push(t);persist();
  }});

  function createDemo() {
    const t = E.createTournament({ name: 'Resenha de fim de ano', date: '2026-12-19', location: 'Arena dos amigos', format: 'groups' });
    ['Gabriel', 'Lucas', 'Rafael', 'Pedro', 'Bruno', 'Diego', 'Matheus', 'Felipe', 'João', 'Gustavo', 'André', 'Caio', 'Vinícius', 'Thiago', 'Renan', 'Daniel'].forEach((name, i) => E.addPlayer(t, name, i < 8));
    E.drawTeams(t); E.drawGroups(t); E.startTournament(t);
    t.matches.slice(0, 4).forEach((m, i) => E.recordScore(t, m.id, i % 2 ? [[14, 18]] : [[18, 12 + i]]));
    t.isDemo = true;
    return t;
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try { state = E.validateStore(JSON.parse(raw)); }
      catch { corruptData = raw; storageProblem = 'Não foi possível ler os dados salvos. Você pode baixar o conteúdo para recuperação ou restaurar um backup. Os dados originais foram preservados.'; }
    } else {
      state.tournaments.push(createDemo());
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch { storageProblem = 'O navegador não permitiu salvar os dados. Você pode usar o sistema nesta sessão; exporte um backup para não perder seu campeonato.'; if (!state.tournaments.length) state.tournaments.push(createDemo()); }

  function persist() {
    if (corruptData !== null) { showToast('Restaure um backup ou resolva o aviso de recuperação antes de continuar.', true); return false; }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); storageProblem = ''; }
    catch { storageProblem = 'Não foi possível salvar neste navegador. Seus dados continuam nesta sessão. Exporte um backup antes de sair.'; showToast('Falha ao salvar. Exporte um backup antes de sair.', true); }
    renderStorage(); return true;
  }
  function commit(t, change, message) {
    if (corruptData !== null) { showToast('Resolva o aviso de recuperação antes de continuar.', true); return false; }
    const copy = E.clone(t);
    try { change(copy); state.tournaments[state.tournaments.findIndex(item => item.id === t.id)] = copy; persist(); render(); if (message) showToast(message); return true; }
    catch (error) { showToast(error.message, true); return false; }
  }
  function showToast(message, error = false) {
    clearTimeout(toastTimer); const element = $('#toast'); element.textContent = message; element.className = `toast${error ? ' error' : ''}`; element.hidden = false; toastTimer = setTimeout(() => { element.hidden = true; }, error ? 6500 : 3500);
  }
  function renderStorage() {
    $('#storage-warning').innerHTML = storageProblem ? `<div class="notice error">${icon('info')}<span>${escape(storageProblem)}</span>${corruptData !== null ? button('Recuperar', 'recover', 'quiet', '', '') : button('Backup', 'backup', 'quiet')}</div>` : '';
  }
  function route() {
    const parts = location.hash.replace(/^#\/?/, '').split('/');
    const tournament = parts[0] === 'campeonato' ? state.tournaments.find(t => t.id === parts[1]) : null;
    return { tournament, tab: ['resumo', 'participantes', 'jogos', 'classificacao', 'chave'].includes(parts[2]) ? parts[2] : 'resumo', listing: parts[0] === 'campeonatos', missing: parts[0] === 'campeonato' && !tournament };
  }
  function go(t, tab = 'resumo') { location.hash = `/campeonato/${t.id}/${tab}`; }
  function teamName(t, id, html = true) {
    const team = t.teams.find(item => item.id === id);
    const name = team ? team.playerIds.map(pid => t.players.find(p => p.id === pid)?.name || '?').join(' & ') : 'A definir';
    return html ? escape(name) : name;
  }
  function teamAvatars(t) { if(isFootball(t) && t.settings.rosterMode==='teams') return `<small class="table-note">${t.teams.length} times cadastrados</small>`; return `<div class="avatar-stack">${t.players.slice(0, 4).map(p => `<span class="avatar" title="${escape(p.name)}">${escape(initials(p.name))}</span>`).join('')}<small>${t.players.length ? `${t.players.length} jogadores` : 'Convide a galera'}</small></div>`; }
  function completed(t) { return t.matches.filter(m => m.resolved && !m.bye).length; }
  function totalGames(t) { return t.matches.filter(m => !m.bye).length; }
  function nextGames(t) { return E.orderedMatches(t).filter(m => E.matchReady(t, m)); }
  function demoNotice(t) { return t.isDemo ? `<div class="demo-banner">${icon('info')}<span>Demonstração · dados fictícios.</span><button data-action="new">Criar o meu</button></div>` : ''; }

  function render() {
    const { tournament: t, tab, listing, missing } = route();
    document.body.classList.toggle('has-tournament', !!t);
    $('#nav-tournaments').classList.add('active');
    $('#nav-count').textContent = state.tournaments.length;
    $('#breadcrumb-current').textContent = t ? t.name : 'Campeonatos e peladas';
    $('#sidebar-current').innerHTML = t ? `<div class="sidebar-current"><span>Encontro aberto</span><strong>${escape(t.name)}</strong>${badge(t)}</div>` : '';
    $('#mobile-nav').hidden = !t;
    const tabs = isFootball(t) ? football.tabs(t) : [['resumo', 'grid', 'Resumo'], ['participantes', 'users', 'Duplas'], ['jogos', 'play', 'Jogos'], ['classificacao', 'chart', 'Classificação'], ['chave', 'bracket', 'Chave']];
    $('#mobile-nav').innerHTML = t ? tabs.map(([key, image, title]) => `<a href="#/campeonato/${t.id}/${key}" class="${tab === key ? 'active' : ''}" ${tab === key ? 'aria-current="page"' : ''}>${icon(image)}${key === 'classificacao' ? 'Tabela' : title}</a>`).join('') : '';
    document.title = t ? `${t.name} · Feras Futevôlei` : 'Feras Futevôlei';
    if (missing) $('#main').innerHTML = empty('Campeonato não encontrado', 'Ele pode ter sido removido ou estar salvo em outro navegador.', 'Voltar ao início', 'home', 'trophy');
    else if (t) {
      $('#main').innerHTML = tournamentHeader(t, tab, tabs) + (isFootball(t) ? football.render(t,tab) : ({ resumo: renderOverview, participantes: renderPlayers, jogos: renderGames, classificacao: renderStandings, chave: renderBracket }[tab])(t));
      if(isFootball(t)) football.bind(t);
    }
    else $('#main').innerHTML = renderHome(listing);
    renderStorage();
  }

  function empty(title, text, label, action, image = 'play') { return `<div class="empty-state">${icon(image)}<h3>${title}</h3><p>${text}</p>${label ? button(label, action) : ''}</div>`; }
  function renderHome() {
    const tournaments = [...state.tournaments].sort((a, b) => Number(a.isDemo) - Number(b.isDemo) || b.createdAt.localeCompare(a.createdAt));
    return `<div class="page-heading home-heading"><div><h1>Campeonatos e peladas</h1><p class="table-note">Futevôlei · Futebol · Society · Futsal</p></div><div class="group-actions">${button('Sortear times','new-pickup','primary','','shuffle')}${button('Criar campeonato','new','quiet','','trophy')}</div></div><section aria-label="Seus campeonatos e peladas"><div class="tournament-list">${tournaments.map(tournamentCard).join('')}${!tournaments.length ? empty('Nenhum encontro', 'Crie um campeonato ou sorteie times para uma pelada.', '', '', 'trophy') : ''}</div></section>`;
  }

  function tournamentCard(t) {
    const done = completed(t), total = totalGames(t), percentage = total ? Math.round(done / total * 100) : 0;
    const progress = t.status === 'draft' ? 'Em preparação' : t.status === 'drawn' ? (isFootball(t) ? 'Times definidos' : 'Duplas definidas') : t.status === 'finished' ? (t.kind === 'pickup' ? 'Pelada encerrada' : 'Campeonato concluído') : t.format === 'groups' && !t.bracketGenerated ? 'Fase de grupos' : 'Mata-mata';
    return `<article class="tournament-card"><div class="tournament-card-main"><span class="tournament-icon">${icon('trophy')}</span><div class="tournament-info"><div class="card-topline"><h3><a href="#/campeonato/${t.id}/resumo">${escape(t.name)}</a></h3>${badge(t)}</div><div class="tournament-meta"><span>${icon('calendar')}${formatDate(t.date)}</span><span>${icon('pin')}${escape(t.location || 'Local a definir')}</span></div><div class="card-tags"><span class="tag">${formatLabel(t)}</span><span class="tag">${t.teams.length} ${squadLabel(t)}</span><span class="tag">${isFootball(t) ? FootballEngine.SPORTS[t.sport] : 'Futevôlei'}</span>${t.isDemo ? '<span class="badge badge-demo">Demonstração</span>' : ''}</div></div></div><div class="card-progress"><div class="progress-label"><span>${progress}</span><span>${done}/${total} jogos</span></div><div class="progress-track" role="progressbar" aria-label="Jogos concluídos" aria-valuenow="${percentage}" aria-valuemin="0" aria-valuemax="100"><div class="progress-fill" style="width:${percentage}%"></div></div></div><div class="card-footer">${teamAvatars(t)}<a class="open-card" href="#/campeonato/${t.id}/resumo">${t.status === 'finished' ? 'Ver resultados' : 'Abrir campeonato'}${icon('chevron')}</a></div></article>`;
  }
  function tournamentHeader(t, tab, tabs) {
    return `${demoNotice(t)}<div class="page-heading tournament-heading"><div><div class="eyebrow">${isFootball(t) ? FootballEngine.SPORTS[t.sport] + ' · ' : ''}${formatLabel(t)}</div><div class="heading-title-row"><h1>${escape(t.name)}</h1>${badge(t)}</div><div class="tournament-meta"><span>${icon('calendar')}${formatDate(t.date)}</span><span>${icon('pin')}${escape(t.location || 'Local a definir')}</span><span>${icon('users')}${isFootball(t) && t.settings.rosterMode === 'teams' ? '' : `${t.players.length} jogadores · `}${t.teams.length} ${squadLabel(t)}</span></div></div><div class="heading-actions">${['draft', 'drawn'].includes(t.status) ? button('Configurar', isFootball(t) ? 'fb-settings' : 'settings', 'quiet button-small', '', 'edit') : button('Regras', isFootball(t) ? 'fb-rules' : 'rules', 'quiet', '', 'info')}<button class="icon-button danger" data-action="delete" aria-label="Excluir campeonato">${icon('trash')}</button></div></div><nav class="tabs" aria-label="Seções do campeonato">${tabs.map(([key, image, title]) => `<a class="tab ${key === tab ? 'active' : ''}" href="#/campeonato/${t.id}/${key}" ${key === tab ? 'aria-current="page"' : ''}>${icon(image)}${key === 'participantes' ? (isFootball(t) ? 'Times' : 'Jogadores e duplas') : key === 'chave' ? 'Chaveamento' : title}</a>`).join('')}</nav>`;
  }

  function ruleLabel(rule) {
  return `${rule.bestOf === 1 ? `1 set · ${rule.points}` : `Melhor de 3 · ${rule.points}/${rule.points}/${rule.thirdSetPoints}`} pontos${rule.cap === null ? '' : ` · teto ${rule.cap}`}`;
}

  function criteriaLabel(t) { return t.settings.rankingCriteria.map(key => E.CRITERIA[key]).join(', '); }

  function rulesPanel(t) {
  const s = t.settings;
  const used = t.matches.length ? [...new Set(t.matches.map(m => E.phaseFor(t, m)))] : Object.keys(E.PHASES).filter(key => key !== 'group' || t.format === 'groups');
  return `<div class="rules-list"><div class="rule-line"><span>Formato</span><strong>${formatLabel(t)}</strong></div><div class="rule-line"><span>Duplas</span><strong>${{free:'Sorteio livre',twoLists:'Duas listas',manual:'Montagem manual',balanced:'Experientes separados'}[s.pairingMode]}</strong></div>${used.map(key => `<div class="rule-line"><span>${E.PHASES[key]}</span><strong>${ruleLabel(s.phaseRules[key])}<small class="rule-detail">Vantagem: ${s.phaseRules[key].winBy}${s.phaseRules[key].cap === null ? ' · sem teto' : ''}</small></strong></div>`).join('')}<div class="rule-line"><span>Classificação</span><strong>${criteriaLabel(t)}</strong></div><div class="rule-line"><span>Cruzamento</span><strong>${s.crossing === 'random' ? 'Sorteio livre' : 'Por colocação'}</strong></div></div>`;
}
  function renderOverview(t) {
    if (['draft', 'drawn'].includes(t.status)) return `<section class="panel preparation-panel"><h2>Preparação</h2><p>${t.teams.length ? 'Duplas definidas. Confira os parceiros antes de começar.' : 'Cadastre os jogadores e defina as duplas.'}</p><div class="draw-action">${button('Jogadores e duplas', 'players', 'primary', '', 'users')}</div></section>`;
    const next = nextGames(t), podium = E.podium(t);
    return `${podium.first ? renderPodium(t) : ''}${eliminationNotice(t)}<section class="overview-games"><div class="section-heading"><div><h2>${t.status === 'finished' ? 'Resultados' : 'Próximas partidas'}</h2></div><a class="button button-link" href="#/campeonato/${t.id}/jogos">Ver todos</a></div><div class="overview-progress"><span>Jogos concluídos</span><strong>${completed(t)} / ${totalGames(t)}</strong></div>${t.status === 'finished' ? `<div class="matches-list">${E.orderedMatches(t).filter(m => m.resolved && !m.bye).slice(-3).reverse().map(m => matchCard(t, m)).join('')}</div>` : next.length ? `<div class="matches-list">${next.slice(0, 2).map((m, i) => matchCard(t, m, { next: !i })).join('')}</div>` : empty('Etapa concluída', 'Confira a classificação para continuar.', 'Ver classificação', 'standings', 'bracket')}</section>`;
  }

  function renderPodium(t) {
  const p = E.podium(t), hasThird = t.matches.some(m => m.stage === 'third' && !m.bye);
  return `<section aria-label="Pódio do campeonato"><div class="section-heading"><h2>Pódio</h2></div><div class="podium ${hasThird ? '' : 'podium-two'}"><div class="podium-card second"><span class="podium-medal">2</span><strong>${teamName(t, p.second)}</strong><small>Vice-campeões</small></div><div class="podium-card first"><span class="podium-medal">${icon('trophy')}</span><strong>${teamName(t, p.first)}</strong><small>Campeões</small></div>${hasThird ? `<div class="podium-card third"><span class="podium-medal">3</span><strong>${p.third ? teamName(t, p.third) : 'Aguardando disputa'}</strong><small>Terceiro lugar</small></div>` : ''}</div></section>`;
}

  function teamsPreview(t) {
  return `<div class="teams-grid">${t.teams.map((team, i) => `<article class="team-card"><small>Dupla ${String(i + 1).padStart(2, '0')}</small>${team.playerIds.map(id => { const p = t.players.find(player => player.id === id); return `<div class="team-person">${p.experienced ? icon('star') : ''}<span>${escape(p.name)}</span></div>`; }).join('')}</article>`).join('')}</div>`;
}

  function groupCards(t) {
  return `<div class="groups-preview">${t.groups.map(group => `<article class="team-card"><h3>${escape(group.name)}</h3><ul class="group-teams">${group.teamIds.map(id => `<li>${teamName(t, id)}</li>`).join('')}</ul></article>`).join('')}</div>`;
}

  function groupManagement(t, editable) {
  if (t.format !== 'groups' || !t.teams.length) return '';
  let issue = '';
  try { E.groupCapacities(t); } catch (error) { issue = error.message; }
  return `<section class="groups-section"><div class="section-heading"><h2>Grupos</h2>${editable ? `<div class="group-actions">${button(t.groups.length ? 'Sortear novamente' : 'Sortear grupos', 'draw-groups', 'quiet', issue ? 'disabled' : '', 'shuffle')}${button(t.groups.length ? 'Editar grupos' : 'Montar grupos', 'manual-groups', 'quiet', issue ? 'disabled' : '', 'edit')}</div>` : ''}</div>${issue ? `<div class="notice warning">${icon('info')}<span>${escape(issue)}</span>${button('Configurar', 'settings', 'quiet')}</div>` : t.groups.length ? groupCards(t) : '<p class="table-note">Defina os grupos antes de começar.</p>'}</section>`;
}

  function renderPlayers(t) {
  const editable = ['draft', 'drawn'].includes(t.status), experienced = t.players.filter(p => p.experienced).length, mode = t.settings.pairingMode;
  const basicInvalid = t.players.length < 4 || t.players.length % 2 !== 0;
  const listInvalid = mode === 'twoLists' ? experienced !== t.players.length - experienced : mode === 'balanced' && experienced > t.players.length / 2;
  const issue = t.players.length < 4 ? 'Cadastre pelo menos quatro jogadores.' : t.players.length % 2 ? 'O total de jogadores precisa ser par.' : listInvalid ? (mode === 'twoLists' ? 'As listas A e B precisam ter a mesma quantidade de jogadores.' : 'Faltam parceiros para separar os experientes.') : '';
  const modes = [['free','Sorteio livre'],['twoLists','Sorteio entre duas listas'],['manual','Montagem manual'], ...(mode === 'balanced' ? [['balanced','Experientes separados (legado)']] : [])];
  const rule = mode === 'free' ? 'Qualquer jogador pode formar dupla com outro.' : mode === 'twoLists' ? 'Um jogador da lista A e um da lista B em cada dupla.' : mode === 'manual' ? (t.settings.separateExperienced ? 'Máximo de um experiente por dupla.' : 'Você escolhe os parceiros, sem restrição de experiência.') : 'Os experientes ficam em duplas separadas.';
  const ready = t.teams.length && (t.format !== 'groups' || t.groups.length);
  return `<div class="content-grid"><section class="panel"><div class="section-heading"><h2>Jogadores</h2>${editable ? button('Adicionar lista', 'bulk', 'link', '', 'plus') : ''}</div>${editable ? `<form id="player-form"><div class="form-row"><div class="field"><label for="player-name">Nome do jogador</label><input id="player-name" name="name" placeholder="Ex.: Gabriel Silva" minlength="2" maxlength="40" required autocomplete="off"></div><button class="button button-primary" type="submit">${icon('plus')}Adicionar</button></div><label class="checkbox-label"><input type="checkbox" name="experienced">${mode === 'twoLists' ? 'Lista A (experiente); desmarcado = lista B' : 'Este jogador é experiente'}</label><p id="player-error" class="inline-error" role="alert"></p></form>` : ''}<div class="player-counts"><span class="tag">${t.players.length} jogadores</span><span class="tag">${experienced} ${mode === 'twoLists' ? 'na lista A' : 'experientes'}</span><span class="tag">${t.players.length - experienced} ${mode === 'twoLists' ? 'na lista B' : 'demais jogadores'}</span></div><div class="player-list">${t.players.map(p => `<div class="player-row"><span class="avatar">${escape(initials(p.name))}</span><span class="player-name">${escape(p.name)}</span>${editable ? `<label class="checkbox-label"><input type="checkbox" data-player-experienced="${p.id}" ${p.experienced ? 'checked' : ''}>${mode === 'twoLists' ? 'Lista A' : 'Experiente'}</label><button class="icon-button" data-action="remove-player" data-id="${p.id}" aria-label="Remover ${escape(p.name)}">${icon('close')}</button>` : p.experienced ? `<span class="badge badge-draft">${mode === 'twoLists' ? 'Lista A' : 'Experiente'}</span>` : mode === 'twoLists' ? '<span class="badge">Lista B</span>' : ''}</div>`).join('')}</div></section><section class="panel formation-panel"><h2 class="panel-title">${icon('users')}Formação das duplas</h2>${editable ? `<div class="field"><label for="pairing-mode">Como formar</label><select id="pairing-mode">${options(modes, mode)}</select></div>` : ''}<p class="formation-rule">${rule}</p>${editable ? `${issue ? `<div class="notice warning">${icon('info')}<span>${issue}</span></div>` : ''}<div class="draw-action">${mode !== 'manual' ? button(t.teams.length ? 'Sortear novamente' : 'Sortear duplas', 'draw', t.teams.length ? 'quiet' : 'primary', basicInvalid || listInvalid ? 'disabled' : '', 'shuffle') : ''}${button(t.teams.length ? 'Editar duplas manualmente' : 'Montar duplas manualmente', 'manual-teams', mode === 'manual' ? 'primary' : 'quiet', basicInvalid ? 'disabled' : '', 'edit')}</div>` : ''}</section></div>${t.teams.length ? `<section class="teams-section"><div class="section-heading"><h2>Duplas definidas <span class="count-pill">${t.teams.length}</span></h2></div>${teamsPreview(t)}</section>${groupManagement(t, editable)}${editable ? `<div class="start-actions">${button('Começar campeonato', 'start', 'primary', ready ? '' : 'disabled', 'play')}</div>` : ''}` : ''}`;
}
  function sourceLabel(t, source) {
    if (!source) return 'A definir';
    const parent = t.matches.find(m => m.id === source.matchId);
    return `${source.result === 'winner' ? 'Vencedor' : 'Perdedor'} · ${E.roundName(t, parent)} ${parent.index + 1}`;
  }
  function matchCard(t, m, options = {}) {
    const ready = E.matchReady(t, m), played = m.resolved && !m.bye;
    const scores = m.scores.length ? [0, 1].map(side => E.rulesFor(t, m).bestOf === 1 ? m.scores[0][side] : m.scores.filter(score => score[side] > score[1 - side]).length) : ['–', '–'];
    const label = m.bye ? 'Avanço automático' : played ? 'Finalizado' : ready ? options.next ? 'Próximo jogo' : 'A jogar' : 'Aguardando';
    return `<article class="match-card ${options.compact ? 'compact' : ''} ${options.next ? 'next' : ''}" data-match-card="${m.id}"><div class="match-top"><span class="match-label">${escape(E.roundName(t, m))}</span><span class="badge ${played ? 'badge-finished' : ready ? 'badge-live' : ''}">${label}</span></div><div class="match-teams">${['A', 'B'].map((side, i) => `<div class="match-team ${m.winner && m.winner === m[`team${side}`] ? 'winner' : ''}"><span class="team-name">${m[`team${side}`] ? teamName(t, m[`team${side}`]) : escape(sourceLabel(t, m[`source${side}`]))}</span>${m.winner && m.winner === m[`team${side}`] ? icon('check') : ''}<strong class="score-number ${played ? '' : 'muted'}">${m.bye ? '–' : scores[i]}</strong></div>`).join('')}</div><div class="match-footer"><small>${m.bye ? 'Sem adversário nesta fase' : played && m.scores.length > 1 ? m.scores.map(score => score.join(' × ')).join(' / ') : `${ruleLabel(E.rulesFor(t, m))}`}</small>${!m.bye && (ready || played) ? button(played ? 'Corrigir' : 'Registrar placar', 'score', played ? 'quiet' : 'soft', `data-id="${m.id}"`, played ? 'edit' : '') : !m.bye ? `<small>${icon('clock')}</small>` : ''}</div></article>`;
  }
  function eliminationNotice(t) {
    if (t.format !== 'groups' || t.bracketGenerated || !E.groupStageComplete(t)) return '';
    const tied = t.groups.some(g => E.unresolvedTies(t, g.id).length);
    return `<div class="notice ${tied ? 'warning' : ''}">${icon(tied ? 'info' : 'check')}<span>${tied ? 'Resolva os empates antes de gerar os confrontos.' : 'Grupos concluídos.'}</span>${button(tied ? 'Ver classificação' : 'Gerar mata-mata', tied ? 'standings' : 'generate', 'soft')}</div>`;
  }
  function renderGames(t) {
    if (!t.matches.length) return empty('Jogos não gerados', 'Cadastre os jogadores, defina as duplas e comece o campeonato para gerar as partidas.', 'Preparar campeonato', 'players', 'play');
    const all = E.orderedMatches(t), next = nextGames(t)[0];
    const matches = all.filter(m => filter === 'all' || (filter === 'done' ? m.resolved : !m.resolved));
    const grouped = new Map();
    matches.forEach(m => { const label = m.stage === 'group' ? `Fase de grupos · Rodada ${m.round + 1}` : E.roundName(t, m); if (!grouped.has(label)) grouped.set(label, []); grouped.get(label).push(m); });
    return `<div class="section-heading"><div><h2>Jogos</h2></div></div>${eliminationNotice(t)}<div class="section-tabs" role="group" aria-label="Filtrar partidas">${[['pending', 'A jogar'], ['done', 'Finalizados'], ['all', 'Todos os jogos']].map(([key, label]) => `<button class="filter-button ${filter === key ? 'active' : ''}" data-action="filter" data-id="${key}" aria-pressed="${filter === key}">${label}</button>`).join('')}</div>${matches.length ? [...grouped].map(([label, games]) => `<h3 class="subsection-label">${label}<span></span></h3><div class="match-grid">${games.map(m => matchCard(t, m, { next: m.id === next?.id })).join('')}</div>`).join('') : empty(filter === 'done' ? 'Ainda sem placares' : 'Todos os jogos desta etapa foram concluídos', filter === 'done' ? 'Os resultados aparecem aqui depois que você registrar uma partida.' : 'Confira a classificação para acompanhar o próximo passo.', '', '', 'check')}`;
  }
  function table(t, rows, qualified = 0) {
  const showSets = t.settings.rankingCriteria.includes('setDifference') || t.matches.some(m => E.rulesFor(t, m).bestOf === 3);
  const signed = n => (n > 0 ? '+' : '') + n;
  return `<div class="table-wrap"><table><thead><tr><th aria-label="Posição">#</th><th>Dupla</th><th title="Jogos">J</th><th title="Vitórias">V</th><th title="Derrotas">D</th>${showSets ? '<th title="Saldo de sets">SS</th>' : ''}<th title="Pontos marcados">PM</th><th title="Pontos sofridos">PS</th><th title="Saldo de pontos">Saldo</th></tr></thead><tbody>${rows.map((row, i) => `<tr class="${i < qualified ? 'qualified' : ''}"><td class="position">${i + 1}</td><td class="team-cell">${teamName(t, row.teamId)}</td><td>${row.played}</td><td><strong>${row.wins}</strong></td><td>${row.losses}</td>${showSets ? `<td>${signed(row.setDifference)}</td>` : ''}<td>${row.pointsFor}</td><td>${row.pointsAgainst}</td><td>${signed(row.difference)}</td></tr>`).join('')}</tbody></table></div>`;
}
  function renderStandings(t) {
    if (!t.matches.length) return empty('Sem classificação', 'A classificação aparece assim que os jogos do campeonato forem gerados.', 'Preparar campeonato', 'players', 'chart');
    const groupsComplete = E.groupStageComplete(t);
    return `<div class="section-heading"><div><h2>${t.groups.length ? 'Classificação dos grupos' : 'Estatísticas'}</h2></div></div>${eliminationNotice(t)}${t.groups.length ? `<div class="ranking-grid">${t.groups.map(g => { const tied = groupsComplete && E.unresolvedTies(t, g.id).length; return `<section class="panel"><div class="group-header"><h3>${escape(g.name)}</h3><small>${t.settings.qualifiers} vaga(s) no mata-mata</small></div>${table(t, E.standings(t, g.id), t.settings.qualifiers)}<p class="table-note">${criteriaLabel(t)}.${t.tiebreakOrders[g.id] ? ' Desempate manual registrado.' : ''}</p>${tied ? `<div class="notice warning">${icon('info')}<span>Empate nos critérios. Defina a ordem das duplas empatadas.</span></div>${button('Resolver empate', 'tiebreak', 'quiet', `data-id="${g.id}"`)}` : ''}</section>`; }).join('')}</div><div class="section-heading" style="margin-top:28px"><h2>Estatísticas gerais</h2></div>` : ''}<section class="panel">${table(t, E.stats(t))}<p class="table-note">J: jogos · V: vitórias · D: derrotas · SS: saldo de sets · PM: pontos marcados · PS: pontos sofridos.</p></section>${renderHighlights(t)}`;
  }
  function renderHighlights(t) {
    const rows = E.stats(t).filter(r => r.played);
    if (!rows.length) return '';
    const mostPoints = Math.max(...rows.map(r => r.pointsFor)), bestDiff = Math.max(...rows.map(r => r.difference));
    const forPoints = rows.filter(r => r.pointsFor === mostPoints), forDiff = rows.filter(r => r.difference === bestDiff);
    return `<div class="stat-summary">${[['play', 'Mais pontos marcados', forPoints.map(r => teamName(t, r.teamId)).join('<br>'), `${mostPoints} pontos`], ['chart', 'Melhor saldo', forDiff.map(r => teamName(t, r.teamId)).join('<br>'), `${bestDiff > 0 ? '+' : ''}${bestDiff} pontos`], ['check', 'Partidas disputadas', `${completed(t)} jogos`, 'Total de jogos']].map(([image, label, name, note]) => `<div class="highlight-card">${icon(image)}<label>${label}</label><strong>${name}</strong><p>${note}</p></div>`).join('')}</div>`;
  }
  function renderBracket(t) {
    if (!t.bracketGenerated) return `${eliminationNotice(t)}${empty('Chaveamento não gerado', t.format === 'groups' && t.matches.length ? 'O chaveamento será definido depois dos grupos. Os classificados avançam conforme a posição na tabela.' : 'Os confrontos aparecem aqui depois que o campeonato começar.', t.matches.length ? 'Ver classificação' : 'Preparar campeonato', t.matches.length ? 'standings' : 'players', 'bracket')}`;
    const knockout = t.matches.filter(m => m.stage === 'knockout'), rounds = [...new Set(knockout.map(m => m.round))], third = t.matches.find(m => m.stage === 'third');
    return `<div class="section-heading"><div><h2>Chaveamento</h2></div></div>${E.podium(t).first ? renderPodium(t) : ''}<div class="bracket-scroll" tabindex="0" aria-label="Chaveamento, role na horizontal para ver todas as fases"><div class="bracket">${rounds.map(round => `<section class="bracket-round"><h3>${E.roundName(t, knockout.find(m => m.round === round))}</h3><div class="round-matches">${knockout.filter(m => m.round === round).map(m => matchCard(t, m, { compact: true })).join('')}</div></section>`).join('')}</div></div>${third ? `<section class="third-place"><h3>Terceiro lugar</h3>${matchCard(t, third)}</section>` : '<p class="table-note">A disputa de terceiro lugar ocorre quando há semifinais.</p>'}`;
  }

  // Os diálogos usam formulários nativos, com validação e foco acessíveis.
  function openModal(title, body) {
    const modal = $('#modal');
    if (modal.open) modal.close();
    $('#modal-content').innerHTML = `<div class="modal-header"><h2 id="modal-title">${title}</h2><button class="icon-button" data-action="close" aria-label="Fechar janela">${icon('close')}</button></div><div class="modal-body">${body}</div>`;
    modal.showModal();
    const input = modal.querySelector('[autofocus]');
    if (input) setTimeout(() => input.focus(), 60);
  }
  const modalActions = (label, image = '') => `<div class="modal-actions">${button('Cancelar', 'close', 'quiet')}<button class="button button-primary" type="submit">${image ? icon(image) : ''}${label}</button></div>`;
  function options(values, selected) { return values.map(([value, label]) => `<option value="${value}" ${String(value) === String(selected) ? 'selected' : ''}>${label}</option>`).join(''); }
  function openActivityChoice() {
    openModal('O que vamos organizar?', `<div class="activity-choices"><button class="activity-choice" data-action="new-pickup">${icon('shuffle')}<span><strong>Pelada rápida</strong><small>Futebol, society ou futsal. Sorteie os times e jogue.</small></span></button><button class="activity-choice" data-action="new-football">${icon('trophy')}<span><strong>Campeonato de futebol</strong><small>Futebol, society ou futsal, com grupos e mata-mata.</small></span></button><button class="activity-choice" data-action="new-ftv">${icon('users')}<span><strong>Campeonato de futevôlei</strong><small>Duplas, modelos Prata e Ouro e regras personalizadas.</small></span></button></div>`);
  }
  function openSettings(t = null) {
  let selectedTemplate = t?.template || 'custom';
  const initial = E.clone(t?.settings || E.getTemplate(selectedTemplate).settings);
  const modeOptions = [['free','Sorteio livre'],['twoLists','Sorteio entre duas listas'],['manual','Montagem manual'], ...(initial.pairingMode === 'balanced' ? [['balanced','Experientes separados (legado)']] : [])];
  const ruleFields = settings => Object.entries(E.PHASES).map(([key, label]) => {
    const r = settings.phaseRules[key];
    return `<details class="phase-rule" data-phase="${key}"><summary><span>${label}</span><small>${ruleLabel(r)}</small></summary><div class="form-grid"><div class="field"><label for="phase-${key}-bestOf">Formato</label><select id="phase-${key}-bestOf" name="${key}-bestOf">${options([[1,'Set único'],[3,'Melhor de três']], r.bestOf)}</select></div><div class="field"><label for="phase-${key}-points">Pontos por set</label><input id="phase-${key}-points" name="${key}-points" type="number" min="1" max="99" value="${r.points}" required></div><div class="field third-set-field" ${r.bestOf === 1 ? 'hidden' : ''}><label for="phase-${key}-thirdSetPoints">Pontos do 3º set</label><input id="phase-${key}-thirdSetPoints" name="${key}-thirdSetPoints" type="number" min="1" max="99" value="${r.thirdSetPoints}" required></div><div class="field"><label for="phase-${key}-winBy">Vantagem mínima</label><input id="phase-${key}-winBy" name="${key}-winBy" type="number" min="1" max="9" value="${r.winBy}" required></div><div class="field"><label for="phase-${key}-cap">Teto dos sets</label><input id="phase-${key}-cap" name="${key}-cap" type="number" min="1" max="9999" value="${r.cap ?? ''}" placeholder="Sem teto"></div></div></details>`;
  }).join('');
  const rankFields = settings => Array.from({length:4}, (_, i) => `<div class="field"><label for="criterion-${i}">${i + 1}º critério</label><select id="criterion-${i}" name="criterion-${i}">${options([['','Não usar'], ...Object.entries(E.CRITERIA)], settings.rankingCriteria[i] || '')}</select></div>`).join('');
  openModal(t ? 'Configurar campeonato' : 'Novo campeonato', `<form id="settings-form"><div class="form-grid"><div class="field field-full"><label for="t-template">Modelo inicial</label><select id="t-template" name="template">${options([['custom','Personalizado'],['silver','Prata'],['gold','Ouro']], selectedTemplate)}</select></div><div class="field field-full"><label for="t-name">Nome do campeonato</label><input id="t-name" name="name" value="${escape(t?.name || '')}" placeholder="Nome do campeonato" minlength="3" maxlength="80" required autofocus></div><div class="field"><label for="t-date">Data</label><input type="date" id="t-date" name="date" value="${escape(t?.date || today())}"></div><div class="field"><label for="t-location">Local</label><input id="t-location" name="location" maxlength="80" value="${escape(t?.location || '')}" placeholder="Local"></div><div class="field field-full"><label for="t-format">Formato</label><select id="t-format" name="format">${options([['groups','Grupos + fase final'],['knockout','Mata-mata direto']], t?.format || 'groups')}</select></div><div class="field field-full"><label for="t-pairing">Formação das duplas</label><select id="t-pairing" name="pairingMode">${options(modeOptions, initial.pairingMode)}</select></div></div><label id="separate-field" class="checkbox-label"><input id="t-separate" name="separateExperienced" type="checkbox" ${initial.separateExperienced ? 'checked' : ''}>Separar experientes nas duplas manuais</label><div id="group-settings"><div class="form-section-title">Grupos e classificação</div><div class="form-grid"><div class="field"><label for="t-groups">Quantidade de grupos</label><select id="t-groups" name="groupCount">${options([['auto','Automática'], ...Array.from({length:64},(_,i)=>[i+1,`${i+1} grupo(s)`])], initial.groupCount)}</select></div><div class="field"><label for="t-qualifiers">Vagas por grupo</label><input id="t-qualifiers" name="qualifiers" type="number" min="1" max="64" value="${initial.qualifiers}" required></div></div><div class="form-grid criteria-fields" id="criteria-fields">${rankFields(initial)}</div></div><div class="form-grid" style="margin-top:18px"><div class="field field-full"><label for="t-crossing">Cruzamento no mata-mata</label><select id="t-crossing" name="crossing">${options([['placement','Por colocação (cruzamento padrão)'],['random','Sorteio livre entre classificados']], initial.crossing)}</select></div></div><label class="checkbox-label"><input id="t-third" name="thirdPlace" type="checkbox" ${initial.thirdPlace ? 'checked' : ''}>Disputar terceiro lugar quando houver semifinais</label><div class="form-section-title">Pontuação por fase</div><div id="phase-rules">${ruleFields(initial)}</div><p id="settings-error" class="inline-error" role="alert"></p>${modalActions(t ? 'Salvar regras' : 'Criar campeonato','check')}</form>`);
  const form = $('#settings-form');
  function readRule(key) {
    const n = field => Number(form.elements[`${key}-${field}`].value);
    return { points:n('points'), bestOf:n('bestOf'), thirdSetPoints:n('thirdSetPoints'), winBy:n('winBy'), cap:form.elements[`${key}-cap`].value === '' ? null : n('cap') };
  }
  function updateFields() {
    const isGroups = $('#t-format').value === 'groups';
    $('#group-settings').hidden = !isGroups;
    $('#separate-field').hidden = $('#t-pairing').value !== 'manual';
    const count = $('#t-groups').value === 'auto' ? (t?.players.length ? (t.players.length >= 12 ? 2 : 1) : null) : Number($('#t-groups').value);
    const qualified = isGroups ? (count ? count * Number($('#t-qualifiers').value) : null) : (t?.players.length ? t.players.length / 2 : null);
    const phases = new Set(['final']);
    if (isGroups) phases.add('group');
    if (qualified === null || qualified > 2) { phases.add('semi'); if ($('#t-third').checked) phases.add('third'); }
    if (qualified === null || qualified > 4) phases.add('quarter');
    if (qualified === null || qualified > 8) phases.add('round16');
    for (const key of Object.keys(E.PHASES)) {
      const detail = form.querySelector(`[data-phase="${key}"]`), rule = readRule(key);
      detail.hidden = !phases.has(key);
      detail.querySelector('.third-set-field').hidden = rule.bestOf !== 3;
      detail.querySelector('summary small').textContent = ruleLabel(rule);
    }
    const selects = [...form.querySelectorAll('[name^="criterion-"]')];
    for (const select of selects) for (const option of select.options) option.disabled = !!option.value && option.value !== select.value && selects.some(other => other !== select && other.value === option.value);
    $('#settings-error').textContent = '';
  }
  form.onchange = event => {
    if (event.target.id === 't-template') {
      const previous = E.getTemplate(selectedTemplate), preset = E.getTemplate(event.target.value);
      if (!$('#t-name').value || $('#t-name').value === previous.name) $('#t-name').value = preset.name;
      selectedTemplate = event.target.value;
      $('#t-format').value = preset.format; $('#t-pairing').value = preset.settings.pairingMode;
      $('#t-separate').checked = preset.settings.separateExperienced;
      $('#t-groups').value = String(preset.settings.groupCount); $('#t-qualifiers').value = preset.settings.qualifiers;
      $('#t-crossing').value = preset.settings.crossing; $('#t-third').checked = preset.settings.thirdPlace;
      $('#phase-rules').innerHTML = ruleFields(preset.settings); $('#criteria-fields').innerHTML = rankFields(preset.settings);
    }
    updateFields();
  };
  form.addEventListener('invalid', event => { const details = event.target.closest('details'); if (details) { details.hidden = false; details.open = true; } }, true);
  updateFields();
  form.onsubmit = event => {
    event.preventDefault();
    try {
      if (corruptData !== null) throw new Error('Resolva o aviso de recuperação antes de criar um campeonato.');
      const fields = new FormData(form);
      const data = { name:fields.get('name'), date:fields.get('date'), location:fields.get('location'), format:fields.get('format'), template:selectedTemplate, settings:{ pairingMode:fields.get('pairingMode'), separateExperienced:fields.has('separateExperienced'), groupCount:fields.get('groupCount') === 'auto' ? 'auto' : Number(fields.get('groupCount')), qualifiers:Number(fields.get('qualifiers')), thirdPlace:fields.has('thirdPlace'), crossing:fields.get('crossing'), rankingCriteria:Array.from({length:4},(_,i)=>fields.get(`criterion-${i}`)).filter(Boolean), phaseRules:Object.fromEntries(Object.keys(E.PHASES).map(key=>[key,readRule(key)])) } };
      const checked = E.createTournament(data);
      if (t) {
        const current = state.tournaments.find(item => item.id === t.id);
        const pairingChanges = current.settings.pairingMode !== checked.settings.pairingMode || current.settings.separateExperienced !== checked.settings.separateExperienced;
        const groupChanges = current.format !== checked.format || current.settings.groupCount !== checked.settings.groupCount || current.settings.qualifiers !== checked.settings.qualifiers;
        if ((pairingChanges && current.teams.length || groupChanges && current.groups.length) && !confirm(pairingChanges ? 'Alterar a regra de duplas vai remover as duplas e os grupos atuais. Continuar?' : 'Alterar esta configuração vai remover os grupos atuais. As duplas serão preservadas. Continuar?')) return;
        if (commit(current, copy => E.configureTournament(copy,data),'Regras salvas.')) $('#modal').close();
      } else {
        if (state.tournaments.length >= 200) throw new Error('O limite é de 200 campeonatos. Exporte um backup e remova campeonatos antigos.');
        state.tournaments.push(checked); persist(); $('#modal').close(); go(checked,'participantes'); showToast('Campeonato criado.');
      }
    } catch (error) { $('#settings-error').textContent = error.message; }
  };
}

  function openDraw(t, kind = 'teams') {
  try {
    const candidate = E.clone(t);
    if (kind === 'teams') E.drawTeams(candidate);
    else if (kind === 'groups') E.drawGroups(candidate);
    else E.generateKnockout(candidate);
    const preview = kind === 'teams' ? teamsPreview(candidate) : kind === 'groups' ? groupCards(candidate) : `<div class="matches-list">${candidate.matches.filter(m=>m.stage==='knockout' && m.round===0).map(m=>`<div class="team-card"><small>${escape(E.roundName(candidate,m))}</small><p class="draw-match">${m.teamA ? teamName(candidate,m.teamA) : 'Avanço automático'}<span>×</span>${m.teamB ? teamName(candidate,m.teamB) : 'Avanço automático'}</p></div>`).join('')}</div>`;
    openModal({teams:'Conferir sorteio das duplas',groups:'Conferir sorteio dos grupos',knockout:'Conferir sorteio dos confrontos'}[kind], `<form id="draw-confirm-form">${preview}<div class="modal-actions">${button('Cancelar','close','quiet')}<button type="button" class="button button-quiet" id="draw-again">Refazer sorteio</button><button class="button button-primary" type="submit">Confirmar ${kind === 'teams' ? 'duplas' : kind === 'groups' ? 'grupos' : 'confrontos'}</button></div></form>`);
    $('#draw-again').onclick = () => openDraw(t,kind);
    $('#draw-confirm-form').onsubmit = event => {
      event.preventDefault();
      const current = state.tournaments.find(item=>item.id===t.id);
      if (commit(current, copy => { E.validateStore({version:E.VERSION,tournaments:[candidate]}); Object.assign(copy,E.clone(candidate)); },'Sorteio confirmado.')) {
        $('#modal').close();
        if (kind === 'knockout') go(t,'chave');
        else document.querySelector(kind === 'teams' ? '.teams-section' : '.groups-section')?.scrollIntoView({behavior:'instant',block:'start'});
      }
    };
  } catch (error) { showToast(error.message,true); }
}

  function openGroups(t) {
  try {
    const capacities = E.groupCapacities(t);
    const groups = t.groups.length ? t.groups.map(g=>g.teamIds) : capacities.map(size=>Array(size).fill(''));
    openModal('Montar grupos', `<form id="groups-form"><div class="manual-teams-list">${groups.map((ids,i)=>`<fieldset class="manual-pair"><legend>Grupo ${String.fromCharCode(65+i)}</legend><div class="group-fields">${ids.map((id,j)=>`<div class="field"><label for="group-${i}-${j}">Dupla ${j+1}</label><select id="group-${i}-${j}" name="group-${i}-${j}" required><option value="">Escolha uma dupla</option>${t.teams.map(team=>`<option value="${team.id}" ${id === team.id ? 'selected' : ''}>${teamName(t,team.id)}</option>`).join('')}</select></div>`).join('')}</div></fieldset>`).join('')}</div><p id="groups-error" class="inline-error" role="alert"></p>${modalActions('Salvar grupos','check')}</form>`);
    const form = $('#groups-form');
    form.onchange = () => { const selects=[...form.querySelectorAll('select')]; for(const select of selects)for(const option of select.options)option.disabled=!!option.value && option.value !== select.value && selects.some(other=>other!==select && other.value===option.value); $('#groups-error').textContent=''; };
    form.onchange();
    form.onsubmit = event => {
      event.preventDefault();
      try {
        const fields=new FormData(form), assignments=groups.map((ids,i)=>ids.map((_,j)=>fields.get(`group-${i}-${j}`)));
        E.setGroups(E.clone(t),assignments);
        if(commit(t,copy=>E.setGroups(copy,assignments),'Grupos salvos.'))$('#modal').close();
      } catch(error){$('#groups-error').textContent=error.message;}
    };
  } catch(error){showToast(error.message,true);}
}
  function openScore(t, id) {
    const m = t.matches.find(match => match.id === id), rules = E.rulesFor(t, m);
    const count = rules.bestOf === 3 ? 3 : 1;
    openModal(m.resolved ? 'Corrigir resultado' : 'Registrar placar', `<form id="score-form"><div class="score-form-header"><small>${escape(E.roundName(t, m))}</small><p>Informe o placar de cada set disputado.</p></div><div class="score-team-labels"><span>${teamName(t, m.teamA)}</span><span>×</span><span>${teamName(t, m.teamB)}</span></div>${Array.from({ length: count }, (_, i) => `<div class="set-row"><input type="number" name="a${i}" min="0" ${rules.cap === null ? '' : `max="${rules.cap}"`} step="1" inputmode="numeric" ${i === 0 ? 'autofocus' : ''} ${i < (rules.bestOf === 3 ? 2 : 1) ? 'required' : ''} placeholder="–" value="${m.scores[i]?.[0] ?? ''}" aria-label="Set ${i + 1}, pontos de ${teamName(t, m.teamA, false).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))}"><span>SET ${i + 1}</span><input type="number" name="b${i}" min="0" ${rules.cap === null ? '' : `max="${rules.cap}"`} step="1" inputmode="numeric" ${i < (rules.bestOf === 3 ? 2 : 1) ? 'required' : ''} placeholder="–" value="${m.scores[i]?.[1] ?? ''}" aria-label="Set ${i + 1}, pontos de ${escape(teamName(t, m.teamB, false))}"></div>`).join('')}${rules.bestOf === 3 ? `<p class="set-help">3º set: até ${rules.thirdSetPoints} pontos. Se terminar em 2 × 0, deixe o terceiro set vazio.</p>` : ''}<div class="score-rules">${rules.bestOf === 1 ? 'Um set' : '1º e 2º sets'} até <strong>${rules.points} pontos</strong>${rules.bestOf === 3 ? `; 3º set até <strong>${rules.thirdSetPoints} pontos</strong>` : ''}, com <strong>${rules.winBy} ponto(s) de vantagem</strong>${rules.cap === null ? ', sem teto.' : `. Teto de <strong>${rules.cap}</strong>; no teto, um ponto de diferença.`}</div>${m.resolved ? '<div class="notice warning"><span>Corrigir um resultado pode apagar resultados dependentes nas próximas fases. Você será avisado antes da alteração.</span></div>' : ''}<p id="score-error" class="inline-error" role="alert"></p>${modalActions('Confirmar resultado', 'check')}</form>`);
    $('#score-form').onsubmit = event => {
      event.preventDefault();
      try {
        const fields = new FormData(event.target), scores = [];
        for (let i = 0; i < count; i++) {
          const a = fields.get(`a${i}`), b = fields.get(`b${i}`);
          if (a === '' && b === '') continue;
          if (a === '' || b === '') throw new Error(`Preencha os dois placares do set ${i + 1}.`);
          scores.push([Number(a), Number(b)]);
        }
        E.validateScores(scores, rules);
        const current = state.tournaments.find(item => item.id === t.id), game = current.matches.find(item => item.id === id);
        const changed = JSON.stringify(game.scores) !== JSON.stringify(scores), impact = E.correctionImpact(current, game);
        if (changed && impact && !confirm(game.stage === 'group' ? 'Alterar este resultado vai remover todo o mata-mata e seus resultados. Os outros jogos dos grupos serão preservados. Continuar?' : `Alterar este resultado vai apagar ${impact} resultado(s) dependente(s) nas próximas fases. Continuar?`)) return;
        if (commit(current, copy => E.recordScore(copy, id, scores), 'Resultado registrado.')) $('#modal').close();
      } catch (error) { $('#score-error').textContent = error.message; }
    };
  }
  function openBulk(t) {
    openModal('Adicione a galera de uma vez', `<form id="bulk-form"><div class="field"><label for="bulk-names">Um jogador por linha</label><textarea id="bulk-names" name="names" required autofocus placeholder="Gabriel Silva&#10;Lucas Santos&#10;Rafael Souza" maxlength="12000"></textarea><small>Depois, marque os experientes na lista de participantes.</small></div><p id="bulk-error" class="inline-error" role="alert"></p>${modalActions('Adicionar jogadores', 'users')}</form>`);
    $('#bulk-form').onsubmit = event => {
      event.preventDefault();
      try {
        const names = new FormData(event.target).get('names').split(/\r?\n/).map(n => n.trim()).filter(Boolean);
        if (!names.length) throw new Error('Informe pelo menos um jogador.');
        const copy = E.clone(t); names.forEach(name => E.addPlayer(copy, name));
        if (t.teams.length && !confirm('Adicionar jogadores vai desfazer as duplas atuais. Continuar?')) return;
        state.tournaments[state.tournaments.findIndex(item => item.id === t.id)] = copy; persist(); render(); $('#modal').close(); showToast(`${names.length} jogador(es) adicionado(s).`);
      } catch (error) { $('#bulk-error').textContent = error.message; }
    };
  }

  function openManualTeams(t) {
    const pairs = t.teams.length ? t.teams.map(team => team.playerIds) : Array.from({ length: t.players.length / 2 }, () => ['', '']);
    openModal('Monte as duplas do seu jeito', `<form id="manual-teams-form"><p class="manual-intro">Escolha dois jogadores por dupla.</p><label class="checkbox-label"><input id="manual-separate" type="checkbox" ${t.settings.separateExperienced ? 'checked' : ''}>Separar experientes</label><p id="manual-progress" class="manual-progress" aria-live="polite"></p><div class="manual-teams-list">${pairs.map((pair, i) => `<fieldset class="manual-pair"><legend>Dupla ${String(i + 1).padStart(2, '0')}</legend><div class="form-grid">${pair.map((id, side) => `<div class="field"><label for="manual-${i}-${side}">Jogador ${side + 1}</label><select id="manual-${i}-${side}" name="pair-${i}-${side}" data-manual-pair="${i}" required><option value="">Escolha o jogador</option>${t.players.map(player => `<option value="${player.id}" ${player.id === id ? 'selected' : ''}>${escape(player.name)}${player.experienced ? ' (experiente)' : ''}</option>`).join('')}</select></div>`).join('')}</div></fieldset>`).join('')}</div><p id="manual-error" class="inline-error" role="alert"></p>${modalActions('Salvar duplas', 'check')}</form>`);
    const form = $('#manual-teams-form');
    function updateChoices() {
      const selects = [...form.querySelectorAll('select')];
      for (const select of selects) {
        const partner = selects.find(other => other !== select && other.dataset.manualPair === select.dataset.manualPair);
        const partnerExperienced = t.players.find(player => player.id === partner.value)?.experienced;
        for (const option of select.options) {
          if (!option.value || option.value === select.value) { option.disabled = false; continue; }
          const alreadyUsed = selects.some(other => other !== select && other.value === option.value);
          const twoExperienced = $('#manual-separate').checked && partnerExperienced && t.players.find(player => player.id === option.value)?.experienced;
          option.disabled = alreadyUsed || !!twoExperienced;
        }
      }
      $('#manual-progress').textContent = `${selects.filter(select => select.value).length} de ${t.players.length} jogadores em duplas`;
      $('#manual-error').textContent = '';
    }
    form.onchange = updateChoices;
    updateChoices();
    form.onsubmit = event => {
      event.preventDefault();
      try {
        const fields = new FormData(form);
        const selected = pairs.map((_, i) => [fields.get(`pair-${i}-0`), fields.get(`pair-${i}-1`)]);
        const current = state.tournaments.find(item => item.id === t.id);
        // Valida tudo antes de substituir as duplas já salvas.
        const separateExperienced = $('#manual-separate').checked;
        E.setManualTeams(E.clone(current), selected, { separateExperienced });
        if (commit(current, copy => E.setManualTeams(copy, selected, { separateExperienced }), 'Duplas salvas.')) {
          $('#modal').close();
          document.querySelector('.teams-grid')?.scrollIntoView({ behavior: 'instant', block: 'center' });
        }
      } catch (error) { $('#manual-error').textContent = error.message; }
    };
  }
  function openTieBreak(t, groupId) {
    const rows = E.standings(t, groupId), ties = E.unresolvedTies(t, groupId);
    openModal('Definir o desempate', `<form id="tie-form"><p style="font-size:.8rem;color:var(--muted);margin-bottom:18px">Combine um critério com a galera, como um sorteio ou jogo extra, e informe a ordem apenas das duplas empatadas. Os demais critérios continuam valendo.</p>${ties.map((ids, groupIndex) => `<div class="form-section-title">Empate ${groupIndex + 1}</div><div class="form-grid">${ids.map((id, i) => `<div class="field field-full"><label for="tie-${groupIndex}-${i}">${rows.findIndex(row => row.teamId === ids[0]) + i + 1}º lugar</label><select id="tie-${groupIndex}-${i}" name="tie-${groupIndex}-${i}">${ids.map(option => `<option value="${option}" ${id === option ? 'selected' : ''}>${teamName(t, option)}</option>`).join('')}</select></div>`).join('')}</div>`).join('')}<p id="tie-error" class="inline-error" role="alert"></p>${modalActions('Salvar desempate')}</form>`);
    $('#tie-form').onsubmit = event => {
      event.preventDefault();
      try {
        const fields = new FormData(event.target), order = rows.map(row => row.teamId);
        ties.forEach((ids, groupIndex) => {
          const selected = ids.map((_, i) => fields.get(`tie-${groupIndex}-${i}`));
          if (new Set(selected).size !== ids.length) throw new Error('Escolha cada dupla uma única vez em cada empate.');
          const offset = rows.findIndex(row => row.teamId === ids[0]); selected.forEach((id, i) => { order[offset + i] = id; });
        });
        if (commit(t, copy => E.setTieBreak(copy, groupId, order), 'Desempate registrado.')) $('#modal').close();
      } catch (error) { $('#tie-error').textContent = error.message; }
    };
  }
  function download(filename, text, type = 'application/json') {
    const url = URL.createObjectURL(new Blob([text], { type })), link = document.createElement('a');
    link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function openBackup() {
    openModal('Backup', `<p>Exporte os campeonatos e as peladas ou restaure um backup.</p><div class="backup-actions">${button('<span>Exportar backup<small>Baixar os dados em um arquivo JSON.</small></span>', 'export', 'quiet', '', 'download')}${button('<span>Restaurar backup<small>Substituir os dados deste navegador por um backup.</small></span>', 'import', 'quiet', '', 'upload')}</div><div class="notice warning">${icon('info')}<span>Celular e notebook não sincronizam automaticamente. Exporte no aparelho atual e restaure no outro para continuar de onde parou. Limpar os dados do navegador apaga o salvamento local.</span></div>`);
  }
  function openRecovery() {
    openModal('Recuperar os dados salvos', `<p>O conteúdo salvo não pôde ser carregado. Baixe uma cópia antes de restaurar um backup ou começar novamente.</p><div class="backup-actions">${button('Baixar conteúdo original', 'export-raw', 'quiet', '', 'download')}${button('Restaurar um backup válido', 'import', 'quiet', '', 'upload')}${button('Apagar conteúdo e começar de novo', 'reset-corrupt', 'danger', '', 'trash')}</div>`);
  }
  function openGuide() {
    openModal('Como usar', `<div class="steps"><div class="step"><span class="step-number">1</span><div><strong>Escolha o encontro</strong><p>Use Criar para um campeonato de futevôlei ou futebol. Para um racha, escolha Pelada rápida e a modalidade: futebol, society ou futsal.</p></div></div><div class="step"><span class="step-number">2</span><div><strong>Defina os participantes</strong><p>No futevôlei, cadastre os jogadores e forme as duplas. No futebol, cadastre times prontos ou jogadores avulsos. Nas peladas, escolha os jogadores por time e cadastre os nomes; a quantidade de times é automática.</p></div></div><div class="step"><span class="step-number">3</span><div><strong>Confira o sorteio</strong><p>Você pode sortear ou montar manualmente. Nas peladas, o sorteio é livre; marque os goleiros para distribuí-los. Para quem chega antes jogar primeiro, ative Priorizar ordem de chegada e registre as presenças. Os nomes que excedem as vagas ficam nos reservas. Defina os grupos quando houver.</p></div></div><div class="step"><span class="step-number">4</span><div><strong>Jogue e registre</strong><p>Depois de começar, registre os sets no futevôlei ou os gols no futebol. Empates valem nos grupos e peladas; no mata-mata do futebol, informe os pênaltis. Na pelada, adicione os jogos conforme a galera for jogando.</p></div></div><div class="step"><span class="step-number">5</span><div><strong>Guarde os resultados</strong><p>Você pode corrigir placares; o sistema avisa antes de apagar resultados dependentes. Use Backup para guardar os dados ou levar a outro aparelho.</p></div></div></div>`);
  }

  document.addEventListener('submit', event => {
    if (event.target.id !== 'player-form') return;
    event.preventDefault(); const { tournament: t } = route(); const form = new FormData(event.target), name = form.get('name');
    try {
      const copy = E.clone(t); E.addPlayer(copy, name, form.has('experienced'));
      if (t.teams.length && !confirm('Adicionar um jogador vai desfazer as duplas atuais. Continuar?')) return;
      state.tournaments[state.tournaments.findIndex(item => item.id === t.id)] = copy; persist(); render(); $('#player-name')?.focus();
    } catch (error) { $('#player-error').textContent = error.message; }
  });
  document.addEventListener('change', event => {
    if (event.target.id === 'pairing-mode') {
      const { tournament: t } = route();
      const mode = event.target.value;
      if (t.teams.length && !confirm('Alterar a formação vai remover as duplas e os grupos atuais. Continuar?')) { render(); return; }
      commit(t, copy => E.configureTournament(copy, { name:copy.name, date:copy.date, location:copy.location, format:copy.format, template:copy.template, settings:{...copy.settings,pairingMode:mode} }), 'Formação atualizada.');
      return;
    }
    const id = event.target.dataset.playerExperienced;
    if (!id) return;
    const { tournament: t } = route();
    if (t.teams.length && !confirm('Alterar os experientes vai desfazer as duplas atuais. Continuar?')) { event.target.checked = !event.target.checked; return; }
    commit(t, copy => { const player = copy.players.find(p => p.id === id); player.experienced = event.target.checked; E.resetDraw(copy); });
  });
  document.addEventListener('click', event => {
    const target = event.target.closest('[data-action]'); if (!target || target.disabled) return;
    const action = target.dataset.action, id = target.dataset.id, { tournament: t } = route();
    if (corruptData !== null && !['backup', 'recover', 'export', 'export-raw', 'import', 'reset-corrupt', 'guide', 'close', 'home'].includes(action)) { openRecovery(); return; }
    if (isFootball(t) && football.handle(action,t,id)) return;
    switch (action) {
      case 'home': location.hash = '/'; break;
      case 'new': openActivityChoice(); break;
      case 'new-ftv': openSettings(); break;
      case 'new-football': football.openSettings('tournament'); break;
      case 'new-pickup': football.openSettings('pickup'); break;
      case 'settings': openSettings(t); break;
      case 'close': $('#modal').close(); break;
      case 'guide': openGuide(); break;
      case 'rules': openModal('As regras deste campeonato', `${rulesPanel(t)}<p class="table-note">As regras e os participantes ficam definidos depois do início para manter os resultados consistentes.</p>`); break;
      case 'players': go(t, 'participantes'); break;
      case 'standings': go(t, 'classificacao'); break;
      case 'bulk': openBulk(t); break;
      case 'manual-teams': openManualTeams(t); break;
      case 'draw-groups': openDraw(t,'groups'); break;
      case 'manual-groups': openGroups(t); break;
      case 'remove-player':
        if (!confirm(`Remover ${t.players.find(p => p.id === id).name}?${t.teams.length ? ' As duplas atuais serão desfeitas.' : ''}`)) break;
        commit(t, copy => { copy.players = copy.players.filter(p => p.id !== id); E.resetDraw(copy); }, 'Jogador removido.'); break;
      case 'draw':
        if (t.teams.length && !confirm('Sortear novamente vai substituir todas as duplas atuais. Continuar?')) break;
        openDraw(t, 'teams'); break;
      case 'start':
        if (!confirm('Começar o campeonato? Os jogadores, as duplas e as regras ficarão definidos.')) break;
        if (commit(t, E.startTournament, 'Campeonato iniciado.')) { filter = 'pending'; go(t, 'jogos'); } break;
      case 'score': openScore(t, id); break;
      case 'filter': filter = id; render(); break;
      case 'generate': if(t.settings.crossing === 'random') openDraw(t,'knockout'); else if (commit(t, E.generateKnockout, 'Mata-mata gerado.')) go(t, 'chave'); break;
      case 'tiebreak': openTieBreak(t, id); break;
      case 'delete':
        if (!confirm(`Excluir “${t.name}” e todos os seus resultados? Essa ação não pode ser desfeita. Exporte um backup se quiser guardar os dados.`)) break;
        state.tournaments = state.tournaments.filter(item => item.id !== t.id); persist(); location.hash = '/'; showToast('Campeonato excluído.'); break;
      case 'backup': openBackup(); break;
      case 'export': download(`feras-backup-${today()}.json`, JSON.stringify(state, null, 2)); showToast('Backup exportado.'); break;
      case 'import': $('#import-file').click(); break;
      case 'recover': openRecovery(); break;
      case 'export-raw': download(`feras-recuperacao-${today()}.json`, corruptData || ''); break;
      case 'reset-corrupt':
        if (!confirm('Apagar os dados que não puderam ser carregados? Baixe uma cópia de recuperação antes.')) break;
        corruptData = null; state = { version: E.VERSION, tournaments: [] }; persist(); $('#modal').close(); location.hash = '/'; render(); break;
    }
  });
  $('#import-file').addEventListener('change', async event => {
    const file = event.target.files[0]; event.target.value = ''; if (!file) return;
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('O backup deve ter no máximo 8 MB.');
      const imported = E.validateStore(JSON.parse(await file.text()));
      if (!confirm(`Restaurar ${imported.tournaments.length} encontro(s)? Isso substituirá TODOS os dados atuais deste navegador. Exporte um backup antes se quiser preservá-los.`)) return;
      state = imported; corruptData = null; persist(); $('#modal').close(); location.hash = '/'; render(); showToast('Backup restaurado.');
    } catch (error) { showToast(error instanceof SyntaxError ? 'Esse arquivo não é um JSON válido.' : error.message, true); }
  });
  window.addEventListener('hashchange', () => { render(); window.scrollTo({ top: 0, behavior: 'instant' }); });
  window.addEventListener('storage', event => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    // Evita sobrescrever silenciosamente mudanças feitas em outra aba.
    if ($('#modal').open) $('#modal').close();
    try { state = event.newValue ? E.validateStore(JSON.parse(event.newValue)) : { version: E.VERSION, tournaments: [] }; corruptData = null; storageProblem = ''; render(); showToast('Dados atualizados a partir de outra aba.'); }
    catch { corruptData = event.newValue; storageProblem = 'Os dados foram alterados em outra aba e não puderam ser lidos. Baixe uma cópia para recuperação.'; renderStorage(); }
  });
  render();
})();
