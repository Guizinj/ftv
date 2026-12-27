/* Regras do campeonato. Sem DOM e sem bibliotecas, para facilitar manutenção e testes. */
(function (root) {
  'use strict';
  const VERSION = 3;
  const PHASES = { group: 'Grupos', round16: 'Oitavas e anteriores', quarter: 'Quartas de final', semi: 'Semifinais', third: 'Terceiro lugar', final: 'Final' };
  const CRITERIA = { wins: 'Vitórias', setDifference: 'Saldo de sets', difference: 'Saldo de pontos', pointsFor: 'Pontos marcados' };
  const BASE_RULE = { points: 18, bestOf: 1, thirdSetPoints: 15, winBy: 2, cap: null };
  const DEFAULTS = { groupCount: 'auto', qualifiers: 2, thirdPlace: true, pairingMode: 'free', separateExperienced: true, rankingCriteria: ['wins', 'difference', 'pointsFor'], crossing: 'placement', phaseRules: Object.fromEntries(Object.keys(PHASES).map(key => [key, { ...BASE_RULE }])) };
  const clone = value => JSON.parse(JSON.stringify(value));
  const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const assert = (test, message) => { if (!test) throw new Error(message); };
  const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

  function shuffle(items) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      let random;
      if (globalThis.crypto?.getRandomValues) {
        const range = i + 1, limit = Math.floor(4294967296 / range) * range;
        const buffer = new Uint32Array(1);
        do { globalThis.crypto.getRandomValues(buffer); } while (buffer[0] >= limit);
        random = buffer[0] % range;
      } else random = Math.floor(Math.random() * (i + 1));
      [result[i], result[random]] = [result[random], result[i]];
    }
    return result;
  }

  function validateRule(rule) {
    assert(rule && integer(rule.points, 1, 99) && integer(rule.thirdSetPoints, 1, 99), 'Escolha de 1 a 99 pontos por set.');
    assert([1, 3].includes(rule.bestOf), 'Escolha um set ou melhor de três.');
    assert(integer(rule.winBy, 1, 9), 'A vantagem deve ser de 1 a 9 pontos.');
    assert(rule.cap === null || integer(rule.cap, Math.max(rule.points, rule.bestOf === 3 ? rule.thirdSetPoints : 0), 9999), 'O teto precisa comportar a pontuação-alvo de todos os sets da fase.');
  }
  function validateSettings(s) {
    assert(s && (s.groupCount === 'auto' || integer(s.groupCount, 1, 64)), 'Quantidade de grupos inválida.');
    assert(integer(s.qualifiers, 1, 64), 'Quantidade de classificados inválida.');
    assert(typeof s.thirdPlace === 'boolean' && typeof s.separateExperienced === 'boolean', 'Configuração de terceiro lugar ou de experientes inválida.');
    assert(['free', 'twoLists', 'manual', 'balanced'].includes(s.pairingMode), 'Modo de formação de duplas inválido.');
    assert(['placement', 'random'].includes(s.crossing), 'Método de cruzamento inválido.');
    assert(Array.isArray(s.rankingCriteria) && s.rankingCriteria.length > 0 && s.rankingCriteria.length <= 4 && new Set(s.rankingCriteria).size === s.rankingCriteria.length && s.rankingCriteria.every(key => Object.hasOwn(CRITERIA, key)), 'Escolha pelo menos um critério de classificação, sem repetições.');
    assert(s.phaseRules && typeof s.phaseRules === 'object', 'Regras por fase ausentes.');
    for (const key of Object.keys(PHASES)) {
      try { validateRule(s.phaseRules[key]); } catch (error) { throw new Error(`${PHASES[key]}: ${error.message}`); }
    }
  }
  function normalizeSettings(input = {}) {
    const result = { ...clone(DEFAULTS), ...input, phaseRules: {} };
    const base = { ...BASE_RULE, points: input.points ?? 18, bestOf: input.bestOf ?? 1, winBy: input.winBy ?? 2 };
    for (const key of Object.keys(PHASES)) result.phaseRules[key] = { ...base, ...(key === 'final' ? { points: input.finalPoints ?? base.points, bestOf: input.finalBestOf ?? base.bestOf } : {}), ...input.phaseRules?.[key] };
    for (const key of ['points', 'bestOf', 'winBy', 'finalPoints', 'finalBestOf']) delete result[key];
    validateSettings(result); return result;
  }
  function getTemplate(name = 'custom') {
    assert(['custom', 'silver', 'gold'].includes(name), 'Modelo de campeonato inválido.');
    const settings = clone(DEFAULTS);
    if (name === 'silver') {
      settings.groupCount = 2; settings.pairingMode = 'twoLists';
      for (const key of Object.keys(PHASES)) settings.phaseRules[key].points = key === 'final' ? 18 : 15;
      settings.phaseRules.group = { ...BASE_RULE, points: 12, cap: 15 };
    } else if (name === 'gold') {
      settings.groupCount = 1; settings.thirdPlace = false; settings.rankingCriteria = ['wins', 'setDifference', 'difference'];
      for (const key of Object.keys(PHASES)) settings.phaseRules[key].bestOf = 3;
    }
    return { name: { custom: '', silver: 'Torneio Prata', gold: 'Torneio Ouro' }[name], format: 'groups', template: name, settings };
  }

  function createTournament(data = {}) {
    const name = (data.name || '').trim();
    assert(name.length >= 3 && name.length <= 80, 'O campeonato precisa de um nome entre 3 e 80 caracteres.');
    assert(['groups', 'knockout'].includes(data.format || 'groups'), 'Formato inválido.');
    const template = data.template || 'custom';
    const preset = getTemplate(template);
    const settings = normalizeSettings(data.settings ? { ...preset.settings, ...data.settings, phaseRules: data.settings.phaseRules || (['points', 'bestOf', 'finalPoints', 'finalBestOf', 'winBy'].some(key => Object.hasOwn(data.settings, key)) ? undefined : preset.settings.phaseRules) } : preset.settings);
    return { id: uid(), name, date: data.date || '', location: (data.location || '').trim().slice(0, 80), format: data.format || 'groups', template, settings, players: [], teams: [], groups: [], groupMethod: null, drawHistory: [], matches: [], tiebreakOrders: {}, bracketGenerated: false, status: 'draft', createdAt: new Date().toISOString(), isDemo: false };
  }

  function configureTournament(t, data) {
    assert(['draft', 'drawn'].includes(t.status), 'As regras ficam definidas quando o campeonato começa.');
    const checked = createTournament(data);
    const changedPairing = t.settings.pairingMode !== checked.settings.pairingMode || t.settings.separateExperienced !== checked.settings.separateExperienced;
    const changedGroups = t.format !== checked.format || t.settings.groupCount !== checked.settings.groupCount || t.settings.qualifiers !== checked.settings.qualifiers;
    if (changedPairing) resetDraw(t);
    else if (changedGroups) { t.groups = []; t.groupMethod = null; }
    for (const key of ['name', 'date', 'location', 'format', 'template', 'settings']) t[key] = checked[key];
  }

  function addPlayer(t, name, experienced = false) {
    assert(['draft', 'drawn'].includes(t.status), 'Os participantes ficam definidos quando os jogos começam.');
    name = name.trim();
    assert(t.players.length < 256, 'O limite deste campeonato é de 256 jogadores.');
    assert(name.length >= 2 && name.length <= 40, 'Use de 2 a 40 caracteres para o nome.');
    assert(!t.players.some(p => p.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR')), 'Esse nome já está na lista. Use um sobrenome para diferenciar.');
    t.players.push({ id: uid(), name, experienced: !!experienced });
    resetDraw(t);
  }

  function resetDraw(t) {
    t.teams = []; t.groups = []; t.groupMethod = null; t.matches = []; t.tiebreakOrders = {}; t.bracketGenerated = false; t.status = 'draft';
  }

  function logDraw(t, type, method, selection) {
    t.drawHistory = [...(t.drawHistory || []), { type, method, at: new Date().toISOString(), selection: clone(selection) }].slice(-50);
  }
  function separatesExperienced(t) { return ['balanced', 'twoLists'].includes(t.settings.pairingMode) || (t.settings.pairingMode === 'manual' && t.settings.separateExperienced); }

  function drawTeams(t) {
    assert(['draft', 'drawn'].includes(t.status), 'O campeonato já começou.');
    assert(t.players.length >= 4, 'Cadastre pelo menos 4 jogadores para formar duas duplas.');
    assert(t.players.length % 2 === 0, 'O número de jogadores precisa ser par. Adicione ou remova um participante.');
    assert(t.settings.pairingMode !== 'manual', 'Escolha sorteio livre ou entre duas listas para sortear as duplas.');
    const experienced = shuffle(t.players.filter(p => p.experienced));
    const others = shuffle(t.players.filter(p => !p.experienced));
    let teams;
    if (t.settings.pairingMode === 'free') {
      const players = shuffle(t.players);
      teams = [];
      while (players.length) teams.push({ id: uid(), playerIds: [players.pop().id, players.pop().id] });
    } else {
      assert(t.settings.pairingMode !== 'twoLists' || experienced.length === others.length, 'As duas listas precisam ter a mesma quantidade de jogadores.');
      assert(experienced.length <= others.length, `Há ${experienced.length} experientes e ${others.length} outros jogadores. É preciso ter pelo menos um outro jogador para cada experiente.`);
      teams = experienced.map(p => ({ id: uid(), playerIds: [p.id, others.pop().id] }));
      while (others.length) teams.push({ id: uid(), playerIds: [others.pop().id, others.pop().id] });
    }
    resetDraw(t); t.teams = shuffle(teams); t.status = 'drawn';
    logDraw(t, 'teams', t.settings.pairingMode, t.teams.map(team => team.playerIds));
    return t.teams;
  }

  function setManualTeams(t, pairs, options = {}) {
    assert(['draft', 'drawn'].includes(t.status), 'As duplas não podem ser alteradas depois que o campeonato começa.');
    assert(t.players.length >= 4, 'Cadastre pelo menos 4 jogadores para formar duas duplas.');
    assert(t.players.length % 2 === 0, 'O número de jogadores precisa ser par para completar todas as duplas.');
    assert(Array.isArray(pairs) && pairs.length === t.players.length / 2, 'Monte uma dupla para cada dois jogadores cadastrados.');
    const players = new Map(t.players.map(player => [player.id, player]));
    const used = new Set();
    for (const [index, pair] of pairs.entries()) {
      assert(Array.isArray(pair) && pair.length === 2 && pair.every(id => players.has(id)), `Selecione os dois jogadores da dupla ${index + 1}.`);
      assert(pair[0] !== pair[1] && pair.every(id => !used.has(id)), 'Cada jogador deve aparecer em uma única dupla.');
      assert(!(options.separateExperienced ?? t.settings.separateExperienced) || pair.filter(id => players.get(id).experienced).length <= 1, `A dupla ${index + 1} tem dois experientes. Escolha outro parceiro.`);
      pair.forEach(id => used.add(id));
    }
    assert(used.size === t.players.length, 'Todos os jogadores precisam estar em uma dupla.');
    const teams = pairs.map(pair => ({ id: uid(), playerIds: [...pair] }));
    resetDraw(t); t.teams = teams; t.status = 'drawn';
    t.settings.pairingMode = 'manual'; t.settings.separateExperienced = options.separateExperienced ?? t.settings.separateExperienced;
    logDraw(t, 'teams', 'manual', pairs);
    return t.teams;
  }

  function getGroupCount(t) { return t.settings.groupCount === 'auto' ? (t.teams.length >= 6 ? 2 : 1) : t.settings.groupCount; }
  function groupCapacities(t) {
    const count = getGroupCount(t), size = Math.floor(t.teams.length / count);
    assert(t.teams.length >= 2, 'Defina as duplas antes de montar os grupos.');
    assert(count * t.settings.qualifiers >= 2, 'O mata-mata precisa de pelo menos duas duplas classificadas.');
    assert(size > t.settings.qualifiers, 'Cada grupo precisa ter mais duplas do que vagas. Diminua a quantidade de grupos ou de classificados nas configurações.');
    return Array.from({ length: count }, (_, i) => size + Number(i < t.teams.length % count));
  }
  function setGroups(t, assignments, method = 'manual') {
    assert(t.format === 'groups', 'Este campeonato não tem fase de grupos.');
    assert(t.status === 'drawn', 'Os grupos só podem ser definidos após as duplas e antes do início.');
    const capacities = groupCapacities(t), used = new Set(), ids = new Set(t.teams.map(team => team.id));
    assert(Array.isArray(assignments) && assignments.length === capacities.length && assignments.flat().length === t.teams.length, 'Distribua todas as duplas entre os grupos.');
    for (const group of assignments) {
      assert(Array.isArray(group) && group.length >= Math.min(...capacities) && group.length <= Math.max(...capacities), 'Os grupos devem ter quantidades equilibradas de duplas.');
      for (const id of group) { assert(ids.has(id) && !used.has(id), 'Escolha cada dupla uma única vez nos grupos.'); used.add(id); }
    }
    assert(used.size === t.teams.length, 'Todas as duplas precisam estar em um grupo.');
    t.groups = assignments.map((teamIds, i) => ({ id: `${t.id}-group-${i}`, name: `Grupo ${String.fromCharCode(65 + i)}`, teamIds: [...teamIds] }));
    t.groupMethod = method; t.tiebreakOrders = {};
    logDraw(t, 'groups', method, assignments);
    return t.groups;
  }
  function drawGroups(t) {
    const capacities = groupCapacities(t), ids = shuffle(t.teams.map(team => team.id));
    return setGroups(t, capacities.map(size => ids.splice(0, size)), 'random');
  }
  function emptyMatch(t, id, data) {
    return { id: `${t.id}-${id}`, stage: 'knockout', round: 0, index: 0, groupId: null, teamA: null, teamB: null, sourceA: null, sourceB: null, scores: [], winner: null, loser: null, resolved: false, bye: false, ...data };
  }

  function startTournament(t) {
    assert(t.status === 'drawn' && t.teams.length >= 2, 'Defina as duplas, por sorteio ou manualmente, antes de começar.');
    validateSettings(t.settings);
    if (t.format === 'groups') {
      groupCapacities(t);
      assert(t.groups.length === getGroupCount(t), 'Defina e confira os grupos antes de começar.');
      t.matches = [];
      // Método do círculo: rodadas completas, com uma folga quando o grupo é ímpar.
      const schedules = t.groups.map(group => {
        const teams = [...group.teamIds];
        if (teams.length % 2) teams.push(null);
        const rounds = [];
        for (let r = 0; r < teams.length - 1; r++) {
          const games = [];
          for (let i = 0; i < teams.length / 2; i++) {
            const a = teams[i], b = teams[teams.length - 1 - i];
            if (a && b) games.push(emptyMatch(t, `g-${group.id}-${r}-${i}`, { stage: 'group', round: r, index: i, groupId: group.id, teamA: a, teamB: b, rules: clone(t.settings.phaseRules.group) }));
          }
          rounds.push(games);
          teams.splice(1, 0, teams.pop());
        }
        return rounds;
      });
      for (let r = 0; r < Math.max(...schedules.map(s => s.length)); r++) {
        for (const schedule of schedules) t.matches.push(...(schedule[r] || []));
      }
    } else {
      const seeds = t.teams.map(team => team.id), selected = t.settings.crossing === 'random' ? shuffle(seeds) : seeds;
      buildBracket(t, selected);
      logDraw(t, 'knockout', t.settings.crossing, selected);
    }
    t.status = 'active';
    updateTournament(t);
  }

  function seedOrder(size) {
    let order = [1, 2];
    while (order.length < size) order = order.flatMap(seed => [seed, order.length * 2 + 1 - seed]);
    return order;
  }

  function buildBracket(t, teamIds) {
    assert(teamIds.length >= 2, 'São necessárias pelo menos duas duplas classificadas.');
    const size = 2 ** Math.ceil(Math.log2(teamIds.length));
    const slots = seedOrder(size).map(seed => teamIds[seed - 1] || null);
    let previous = [];
    for (let round = 0, games = size / 2; games >= 1; round++, games /= 2) {
      const current = [];
      for (let i = 0; i < games; i++) {
        const phase = ['final', 'semi', 'quarter', 'round16'][Math.min(3, Math.log2(size) - round - 1)];
        const match = emptyMatch(t, `ko-${round}-${i}`, { round, index: i, rules: clone(t.settings.phaseRules[phase]) });
        if (!round) { match.teamA = slots[i * 2]; match.teamB = slots[i * 2 + 1]; }
        else { match.sourceA = { matchId: previous[i * 2].id, result: 'winner' }; match.sourceB = { matchId: previous[i * 2 + 1].id, result: 'winner' }; }
        current.push(match); t.matches.push(match);
      }
      previous = current;
    }
    if (t.settings.thirdPlace && size >= 4) {
      const semiRound = Math.log2(size) - 2;
      const semis = t.matches.filter(m => m.stage === 'knockout' && m.round === semiRound);
      t.matches.push(emptyMatch(t, 'third', { stage: 'third', round: semiRound + 1, sourceA: { matchId: semis[0].id, result: 'loser' }, sourceB: { matchId: semis[1].id, result: 'loser' }, rules: clone(t.settings.phaseRules.third) }));
    }
    t.bracketGenerated = true;
    resolveMatches(t);
  }

  function stats(t, matches = t.matches) {
    const rows = t.teams.map(team => ({ teamId: team.id, played: 0, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0, difference: 0, setsFor: 0, setsAgainst: 0, setDifference: 0 }));
    const byId = Object.fromEntries(rows.map(row => [row.teamId, row]));
    for (const m of matches) {
      if (!m.resolved || m.bye || !m.scores.length) continue;
      for (const [teamId, opponentId, side] of [[m.teamA, m.teamB, 0], [m.teamB, m.teamA, 1]]) {
        const row = byId[teamId];
        row.played++; row.wins += Number(m.winner === teamId); row.losses += Number(m.winner === opponentId);
        for (const score of m.scores) {
          row.pointsFor += score[side]; row.pointsAgainst += score[1 - side];
          row.setsFor += Number(score[side] > score[1 - side]); row.setsAgainst += Number(score[side] < score[1 - side]);
        }
        row.difference = row.pointsFor - row.pointsAgainst;
        row.setDifference = row.setsFor - row.setsAgainst;
      }
    }
    return rows.sort((a, b) => compareRows(a, b, t));
  }
  function compareRows(a, b, t) {
    for (const key of t.settings.rankingCriteria) { const difference = b[key] - a[key]; if (difference) return difference; }
    return 0;
  }
  function standings(t, groupId) {
    const group = t.groups.find(g => g.id === groupId);
    assert(group, 'Grupo não encontrado.');
    const order = t.tiebreakOrders[groupId] || [];
    return stats(t, t.matches.filter(m => m.stage === 'group' && m.groupId === groupId)).filter(row => group.teamIds.includes(row.teamId)).sort((a, b) => compareRows(a, b, t) || ((order.indexOf(a.teamId) < 0 || order.indexOf(b.teamId) < 0) ? 0 : order.indexOf(a.teamId) - order.indexOf(b.teamId)));
  }
  function unresolvedTies(t, groupId) {
    const rows = standings(t, groupId), order = t.tiebreakOrders[groupId] || [], ties = [];
    for (let i = 0; i < rows.length;) {
      let j = i + 1;
      while (j < rows.length && compareRows(rows[i], rows[j], t) === 0) j++;
      const ids = rows.slice(i, j).map(r => r.teamId);
      if (ids.length > 1 && !ids.every(id => order.includes(id))) ties.push(ids);
      i = j;
    }
    return ties;
  }
  function setTieBreak(t, groupId, order) {
    const group = t.groups.find(g => g.id === groupId);
    assert(group && Array.isArray(order) && order.length === group.teamIds.length && new Set(order).size === order.length && order.every(id => group.teamIds.includes(id)), 'Escolha cada dupla uma única vez no desempate.');
    assert(!t.bracketGenerated, 'Corrija um resultado do grupo antes de alterar um desempate já utilizado.');
    t.tiebreakOrders[groupId] = [...order];
  }
  function groupStageComplete(t) { const games = t.matches.filter(m => m.stage === 'group'); return games.length > 0 && games.every(m => m.resolved); }
  function generateKnockout(t) {
    assert(t.format === 'groups' && !t.bracketGenerated && groupStageComplete(t), 'Conclua todos os jogos dos grupos antes de gerar as eliminatórias.');
    assert(t.groups.every(g => unresolvedTies(t, g.id).length === 0), 'Há empate na classificação. Resolva o desempate para definir as posições.');
    const ranked = t.groups.map(g => standings(t, g.id).slice(0, t.settings.qualifiers));
    const seeds = [];
    for (let position = 0; position < t.settings.qualifiers; position++) for (const group of ranked) seeds.push(group[position].teamId);
    const selected = t.settings.crossing === 'random' ? shuffle(seeds) : seeds;
    buildBracket(t, selected);
    logDraw(t, 'knockout', t.settings.crossing, selected);
    updateTournament(t);
  }

  function phaseFor(t, m) {
    if (m.stage === 'group') return 'group';
    if (m.stage === 'third') return 'third';
    const remaining = Math.max(...t.matches.filter(game => game.stage === 'knockout').map(game => game.round)) - m.round;
    return ['final', 'semi', 'quarter', 'round16'][Math.min(3, remaining)];
  }
  function rulesFor(t, m) {
    return clone(m.rules || t.settings.phaseRules[phaseFor(t, m)]);
  }
  function validateScores(scores, rules) {
    assert(Array.isArray(scores) && scores.length >= 1 && scores.length <= rules.bestOf, 'Informe os sets disputados.');
    const needed = (rules.bestOf + 1) / 2, wins = [0, 0];
    scores.forEach((score, index) => {
      assert(Array.isArray(score) && score.length === 2 && score.every(n => Number.isSafeInteger(n) && n >= 0), 'Os pontos precisam ser números inteiros não negativos.');
      assert(wins.every(n => n < needed), 'Não há sets depois que uma dupla já venceu a partida.');
      const winner = score[0] > score[1] ? 0 : 1;
      const points = index === 2 ? (rules.thirdSetPoints ?? 15) : rules.points;
      assert(score[0] !== score[1], `O set ${index + 1} não pode terminar empatado.`);
      const expected = Math.min(rules.cap ?? Infinity, Math.max(points, score[1 - winner] + rules.winBy));
      assert(score[winner] === expected && (rules.cap == null || score[winner] <= rules.cap), `O set ${index + 1} deve terminar em ${points} pontos, com ${rules.winBy} ponto(s) de vantagem${rules.cap == null ? ', sem teto' : ` e teto de ${rules.cap} (no teto, um ponto de diferença)`}.`);
      wins[winner]++;
    });
    assert(wins.some(n => n === needed), `A partida precisa de ${needed} set(s) vencido(s) pela mesma dupla.`);
    return wins[0] > wins[1] ? 0 : 1;
  }
  function sourceReady(t, source) { return !source || !!t.matches.find(m => m.id === source.matchId)?.resolved; }
  function matchReady(t, m) { return !m.resolved && !m.bye && !!m.teamA && !!m.teamB && sourceReady(t, m.sourceA) && sourceReady(t, m.sourceB); }
  function resolveMatches(t) {
    for (const m of t.matches) {
      if (m.stage === 'group') continue;
      for (const side of ['A', 'B']) {
        const source = m[`source${side}`];
        if (source) { const parent = t.matches.find(p => p.id === source.matchId); m[`team${side}`] = parent?.resolved ? parent[source.result] : null; }
      }
      if (!m.resolved && sourceReady(t, m.sourceA) && sourceReady(t, m.sourceB) && (!m.teamA || !m.teamB)) {
        m.bye = true; m.resolved = true; m.winner = m.teamA || m.teamB; m.loser = null; m.scores = [];
      }
    }
  }
  function descendants(t, matchId) {
    const ids = new Set([matchId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const m of t.matches) if (!ids.has(m.id) && [m.sourceA, m.sourceB].some(s => s && ids.has(s.matchId))) { ids.add(m.id); changed = true; }
    }
    ids.delete(matchId); return [...ids];
  }
  function correctionImpact(t, m) {
    if (m.stage === 'group' && t.bracketGenerated) return t.matches.filter(other => other.stage !== 'group').length;
    return descendants(t, m.id).filter(id => t.matches.find(other => other.id === id)?.scores.length).length;
  }
  function recordScore(t, matchId, scores) {
    const m = t.matches.find(match => match.id === matchId);
    assert(m && !m.bye && m.teamA && m.teamB && sourceReady(t, m.sourceA) && sourceReady(t, m.sourceB), 'Esse confronto ainda não está disponível.');
    const winnerSide = validateScores(scores, rulesFor(t, m));
    if (JSON.stringify(m.scores) === JSON.stringify(scores)) return;
    if (m.stage === 'group') {
      delete t.tiebreakOrders[m.groupId];
      if (t.bracketGenerated) { t.matches = t.matches.filter(other => other.stage === 'group'); t.bracketGenerated = false; }
    } else {
      const affected = descendants(t, m.id);
      for (const other of t.matches.filter(game => affected.includes(game.id))) {
        other.resolved = false; other.bye = false; other.winner = null; other.loser = null; other.scores = [];
      }
    }
    m.rules = rulesFor(t, m); m.scores = clone(scores); m.thirdSetPoints = m.rules.thirdSetPoints; m.winner = winnerSide === 0 ? m.teamA : m.teamB; m.loser = winnerSide === 0 ? m.teamB : m.teamA; m.resolved = true;
    updateTournament(t);
  }
  function finalMatch(t) { return t.matches.filter(m => m.stage === 'knockout').sort((a, b) => b.round - a.round)[0] || null; }
  function updateTournament(t) {
    resolveMatches(t);
    const final = finalMatch(t), third = t.matches.find(m => m.stage === 'third');
    t.status = final?.resolved && (!third || third.resolved) ? 'finished' : 'active';
  }
  function podium(t) {
    const final = finalMatch(t), third = t.matches.find(m => m.stage === 'third');
    return { first: final?.resolved ? final.winner : null, second: final?.resolved ? final.loser : null, third: third?.resolved && !third.bye ? third.winner : null };
  }
  function roundName(t, m) {
    if (m.stage === 'group') return `${t.groups.find(g => g.id === m.groupId)?.name || 'Grupos'} · Rodada ${m.round + 1}`;
    if (m.stage === 'third') return 'Disputa de 3º lugar';
    const roundsLeft = Math.max(...t.matches.filter(game => game.stage === 'knockout').map(game => game.round)) - m.round;
    return ['Final', 'Semifinal', 'Quartas de final', 'Oitavas de final'][roundsLeft] || `Eliminatórias · ${2 ** (roundsLeft + 1)} duplas`;
  }
  function orderedMatches(t) {
    return [...t.matches].sort((a, b) => {
      if (a.stage === 'group' && b.stage !== 'group') return -1;
      if (b.stage === 'group' && a.stage !== 'group') return 1;
      if (a.stage === 'group') return 0;
      return a.round - b.round || (a.stage === 'third' ? -1 : b.stage === 'third' ? 1 : a.index - b.index);
    });
  }

  function migrateLegacyTournament(t) {
    assert(t && t.settings && Array.isArray(t.matches), 'Campeonato antigo inválido.');
    const s = t.settings;
    assert(integer(s.points, 1, 99) && integer(s.finalPoints, 1, 99) && [1, 3].includes(s.bestOf) && [1, 3].includes(s.finalBestOf) && [1, 2].includes(s.winBy) && ['auto', 1, 2, 4].includes(s.groupCount) && [1, 2, 4].includes(s.qualifiers) && typeof s.thirdPlace === 'boolean', 'Configurações antigas inválidas.');
    t.settings = normalizeSettings({ ...s, pairingMode: 'balanced' });
    t.template = 'custom'; t.drawHistory = []; t.groupMethod = t.groups?.length ? 'legacy' : null;
    for (const m of t.matches) {
      assert(m && (m.thirdSetPoints === undefined || m.thirdSetPoints === 15), 'Pontuação antiga do terceiro set inválida.');
      const rules = clone(t.settings.phaseRules[phaseFor(t, m)]);
      if (m.resolved && !m.bye) rules.thirdSetPoints = m.thirdSetPoints ?? rules.points;
      m.rules = rules;
    }
  }

  function validateStore(input) {
    assert(input && [1, 2, VERSION].includes(input.version) && Array.isArray(input.tournaments) && input.tournaments.length <= 200, 'Backup inválido ou de uma versão não compatível.');
    const value = clone(input);
    if (value.version === 1) value.tournaments.forEach(migrateLegacyTournament);
    value.version = VERSION;
    const ids = new Set();
    const validId = id => typeof id === 'string' && /^[a-zA-Z0-9-]{1,250}$/.test(id);
    for (const t of value.tournaments) {
      assert(t && validId(t.id) && t.id.length <= 100 && !ids.has(t.id), 'Identificador de campeonato inválido ou repetido.'); ids.add(t.id);
      assert(typeof t.name === 'string' && t.name.length >= 3 && t.name.length <= 80 && typeof t.location === 'string' && t.location.length <= 80 && typeof t.date === 'string' && (t.date === '' || /^\d{4}-\d{2}-\d{2}$/.test(t.date)) && typeof t.createdAt === 'string' && !Number.isNaN(Date.parse(t.createdAt)) && typeof t.isDemo === 'boolean', 'Dados do campeonato inválidos.');
      if (t.sport && t.sport !== 'footvolley') {
        const football = root.FootballEngine || (typeof require === 'function' ? require('./football-engine.js') : null);
        assert(football, 'As regras de futebol não puderam ser carregadas.');
        football.validateTournament(t); continue;
      }
      assert(['groups', 'knockout'].includes(t.format) && ['draft', 'drawn', 'active', 'finished'].includes(t.status), 'Formato ou situação inválida.');
      validateSettings(t.settings);
      assert(['custom', 'silver', 'gold'].includes(t.template) && [null, 'manual', 'random', 'legacy'].includes(t.groupMethod), 'Modelo ou método de grupos inválido.');
      assert(Array.isArray(t.drawHistory) && t.drawHistory.length <= 50, 'Histórico de sorteios inválido.');
      for (const entry of t.drawHistory) {
        assert(entry && ['teams', 'groups', 'knockout'].includes(entry.type) && ['free', 'twoLists', 'balanced', 'manual', 'random', 'placement'].includes(entry.method) && typeof entry.at === 'string' && !Number.isNaN(Date.parse(entry.at)) && Array.isArray(entry.selection) && entry.selection.length <= 256 && entry.selection.flat().every(validId), 'Registro de sorteio inválido.');
      }
      assert(Array.isArray(t.players) && t.players.length <= 256 && Array.isArray(t.teams) && Array.isArray(t.groups) && Array.isArray(t.matches) && t.matches.length <= 20000, 'Participantes ou jogos inválidos.');
      assert(t.tiebreakOrders && typeof t.tiebreakOrders === 'object' && !Array.isArray(t.tiebreakOrders) && typeof t.bracketGenerated === 'boolean', 'Estrutura de classificação inválida.');
      const players = new Map();
      for (const p of t.players) { assert(p && validId(p.id) && !players.has(p.id) && typeof p.name === 'string' && p.name.trim().length >= 2 && p.name.length <= 40 && typeof p.experienced === 'boolean', 'Jogador inválido no backup.'); players.set(p.id, p); }
      const teams = new Set(), assigned = new Set();
      for (const team of t.teams) {
        assert(team && validId(team.id) && !teams.has(team.id) && Array.isArray(team.playerIds) && team.playerIds.length === 2 && team.playerIds.every(id => players.has(id) && !assigned.has(id)) && team.playerIds[0] !== team.playerIds[1], 'Dupla inválida ou jogador repetido.');
        const experienced = team.playerIds.filter(id => players.get(id).experienced).length;
        assert(!separatesExperienced(t) || experienced <= 1, 'Há dois experientes na mesma dupla no backup.');
        assert(t.settings.pairingMode !== 'twoLists' || experienced === 1, 'Cada dupla deve ter um jogador de cada lista.');
        teams.add(team.id); team.playerIds.forEach(id => assigned.add(id));
      }
      assert(t.status === 'draft' ? teams.size === 0 : (teams.size >= 2 && assigned.size === players.size), 'Quantidade de duplas inconsistente.');
      const groups = new Set(), grouped = new Set();
      for (const g of t.groups) {
        assert(g && validId(g.id) && !groups.has(g.id) && typeof g.name === 'string' && g.name.length <= 40 && Array.isArray(g.teamIds) && g.teamIds.length >= 2 && g.teamIds.every(id => teams.has(id) && !grouped.has(id)) && new Set(g.teamIds).size === g.teamIds.length, 'Grupo inválido.');
        groups.add(g.id); g.teamIds.forEach(id => grouped.add(id));
      }
      if (t.groups.length) {
        assert(t.format === 'groups' && t.groups.length === getGroupCount(t) && grouped.size === teams.size && t.groupMethod !== null, 'Grupos incompletos ou incompatíveis com a configuração.');
        const capacities = groupCapacities(t);
        assert(t.groups.every(g => g.teamIds.length >= Math.min(...capacities) && g.teamIds.length <= Math.max(...capacities)), 'Os grupos precisam ter quantidades equilibradas de duplas.');
      }
      for (const [groupId, order] of Object.entries(t.tiebreakOrders)) {
        const group = t.groups.find(g => g.id === groupId);
        assert(group && Array.isArray(order) && order.length === group.teamIds.length && new Set(order).size === order.length && order.every(id => group.teamIds.includes(id)), 'Desempate inválido no backup.');
      }
      const games = new Map();
      for (const m of t.matches) {
        assert(m && validId(m.id) && !games.has(m.id) && ['group', 'knockout', 'third'].includes(m.stage) && integer(m.round, 0, 20) && integer(m.index, 0, 256), 'Partida inválida.');
        assert((m.teamA === null || teams.has(m.teamA)) && (m.teamB === null || teams.has(m.teamB)) && (!m.teamA || m.teamA !== m.teamB), 'Duplas da partida inválidas.');
        assert(typeof m.resolved === 'boolean' && typeof m.bye === 'boolean' && Array.isArray(m.scores) && m.scores.length <= 3, 'Resultado inválido.');
        for (const side of ['A', 'B']) {
          const source = m[`source${side}`];
          if (source !== null) { assert(source && ['winner', 'loser'].includes(source.result) && games.has(source.matchId), 'Cruzamento inválido ou circular.'); const parent = games.get(source.matchId); assert(m[`team${side}`] === (parent.resolved ? parent[source.result] : null), 'Cruzamento com resultado inconsistente.'); }
        }
        if (m.stage === 'group') { const g = t.groups.find(group => group.id === m.groupId); assert(g && g.teamIds.includes(m.teamA) && g.teamIds.includes(m.teamB) && !m.bye && m.sourceA === null && m.sourceB === null, 'Confronto de grupo inválido.'); }
        validateRule(m.rules);
        assert(m.thirdSetPoints === undefined || m.thirdSetPoints === m.rules.thirdSetPoints, 'Pontuação do terceiro set incompatível com a regra da partida.');
        if (m.resolved) assert(sourceReady(t, m.sourceA) && sourceReady(t, m.sourceB), 'Resultado com confronto anterior pendente.');
        if (m.resolved && !m.bye) { const winner = validateScores(m.scores, m.rules); assert(m.teamA && m.teamB && m.winner === (winner === 0 ? m.teamA : m.teamB) && m.loser === (winner === 0 ? m.teamB : m.teamA), 'Vencedor incompatível com o placar.'); }
        else if (m.bye) assert(m.resolved && (!m.teamA || !m.teamB) && m.winner === (m.teamA || m.teamB) && m.loser === null && m.scores.length === 0, 'Avanço automático inválido.');
        else assert(m.scores.length === 0 && m.winner === null && m.loser === null, 'Partida pendente com resultado inválido.');
        games.set(m.id, m);
      }
      if (['draft', 'drawn'].includes(t.status)) assert(t.matches.length === 0 && (t.status === 'drawn' || t.groups.length === 0) && !t.bracketGenerated, 'Preparação com jogos já gerados.');
      else {
        assert(t.matches.length > 0 && (t.format !== 'groups' || grouped.size === teams.size), 'Campeonato sem jogos ou grupos completos.');
        if (t.format === 'groups') {
          const groupGames = t.matches.filter(m => m.stage === 'group');
          const pairs = groupGames.map(m => `${m.groupId}:${[m.teamA, m.teamB].sort().join(':')}`);
          assert(new Set(pairs).size === pairs.length && pairs.length === t.groups.reduce((sum, g) => sum + g.teamIds.length * (g.teamIds.length - 1) / 2, 0), 'Jogos dos grupos repetidos ou incompletos.');
        }
        const check = clone(t); updateTournament(check);
        assert(check.status === t.status && check.matches.every((m, i) => m.resolved === t.matches[i].resolved && m.bye === t.matches[i].bye), 'Situação do campeonato inconsistente.');
      }
    }
    return clone(value);
  }

  const api = { VERSION, DEFAULTS, PHASES, CRITERIA, clone, uid, shuffle, createTournament, configureTournament, normalizeSettings, getTemplate, validateRule, addPlayer, resetDraw, drawTeams, setManualTeams, separatesExperienced, getGroupCount, groupCapacities, setGroups, drawGroups, startTournament, standings, stats, unresolvedTies, setTieBreak, groupStageComplete, generateKnockout, phaseFor, rulesFor, validateScores, matchReady, recordScore, correctionImpact, descendants, finalMatch, podium, roundName, orderedMatches, validateStore };
  root.FTVEngine = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
