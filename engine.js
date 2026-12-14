/* FEED THE DARK ― No Hero Leaves: engine.js (v0.1)
基盤は統一ノードエンジン（Unified Node Engine）v1.9 の意味論を JS に移植したもの。
NONO GAMES 共通コア socialCore.js は使わない（企画ブリーフ PREMISE）。
データ正本: muscle-feed-nono-adjusted-v1.9/data/feed_the_dark_game_data.json（数値は正本どおり）
アプリ層ルールは nono-side-determinations-2026-12-14.md の FEED THE DARK 分に従う。
勝敗・勇者前進などのゲームループはデータ／設計書に定義がないため実装側の設計（BUILD-NOTES 参照）。
ブラウザ (window.FeedTheDarkEngine) と Node (module.exports) の両対応。 */
(function (global) {
"use strict";

var SAVE_KEY = "feed_the_dark_save_v1";
var VERSION = "0.1";

function deepClone(o) { return JSON.parse(JSON.stringify(o)); }
function round4(v) { return Number(Number(v).toFixed(4)); }
function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

/* ---------- 正本データ（feed_the_dark_game_data.json、調整版 v1.9） ---------- */
var GAME_DATA = {
  "core": {
    "appId": "feed_the_dark",
    "title": "FEED THE DARK ― No Hero Leaves",
    "saveKey": "feed_the_dark_save_v1",
    "coreVersion": "1.9",
    "domain": "dungeon_defense",
    "activeNodeId": "node_B2_01",
    "stepCount": 0,
    "globals": {
      "selectedDepth": 2,
      "heroPartyId": "party_expedition_crown",
      "heroPartySize": 9,
      "heroRosterSummary": "指揮官/王室ヴァンガード/宮廷大魔導士/精鋭レンジャー/王室聖職者/重装盾兵/密偵アサシン/王室槍兵/王室戦闘錬金術師",
      "heroNodeId": "node_B1_01",
      "heroStamina": 1.0,
      "heroStaminaGainOnForage": 0.15,
      "heroStaminaDrainPerStep": 0.08,
      "heroStaminaTrapPenalty": 0.18,
      "maxDepth": 3,
      "feedDecayPerStep": 0.04,
      "feedDepletedThreshold": 0.1,
      "feedCrystalStage1Min": 0.1,
      "feedCrystalStage2Min": 0.5,
      "feedCrystalStage3Min": 0.9,
      "feedAttractionThreshold": 0.6,
      "feedAttractionDangerBoost": 0.08,
      "trapDartWallDanger": 0.45,
      "trapFloorSpikesDanger": 0.65,
      "trapPitfallSpikesDanger": 0.8,
      "trapFrostRuneDanger": 0.88,
      "evoStageGoblin": "goblin_scout->hobgoblin_raider->dire_goblin_warlord",
      "evoStageOrc": "orc_brute->orc_berserker->crimson_ogre_chieftain",
      "evoStageMimic": "mimic_chest->abyssal_coffer->dread_vault_fiend",
      "evoStageLich": "lich_warden->soul_archlich->abyss_sovereign"
    }
  },
  "nodes": [
    { "id": "node_B1_01", "label": "B1F 迎撃回廊", "kind": "corridor", "layer": 1,
      "metrics": { "traffic": 3, "danger": 0.45, "feed": 0.4, "evoStage": 1 },
      "state": { "trap": "dart_wall", "monster": "goblin_scout", "evolved": false, "crystalStage": "stage_1" },
      "tags": ["wireframe", "entry_lane"] },
    { "id": "node_B2_01", "label": "B2F 魔素餌場ノード", "kind": "chamber", "layer": 2,
      "metrics": { "traffic": 5, "danger": 0.72, "feed": 0.8, "evoStage": 1 },
      "state": { "trap": "floor_spikes", "monster": "orc_brute", "evolved": false, "crystalStage": "stage_2" },
      "tags": ["wireframe", "feed_node", "mana_residue"] },
    { "id": "node_B2_02", "label": "B2F 迂回深淵路", "kind": "sub", "layer": 2,
      "metrics": { "traffic": 2, "danger": 0.35, "feed": 0.65, "evoStage": 1 },
      "state": { "trap": null, "monster": "mimic_chest", "evolved": false, "crystalStage": "stage_2" },
      "tags": ["wireframe", "feed_node"] },
    { "id": "node_B3_01", "label": "B3F 深淵中枢", "kind": "core_sanctum", "layer": 3,
      "metrics": { "traffic": 6, "danger": 0.85, "feed": 0.9, "evoStage": 1 },
      "state": { "trap": "frost_rune", "monster": "lich_warden", "evolved": false, "crystalStage": "stage_2" },
      "tags": ["wireframe", "sanctum", "feed_node"] },
    { "id": "ref_expedition_crown_roster", "label": "EXPEDITION CROWN 隊員9名構成（1x9）", "kind": "roster_ref", "layer": 0,
      "metrics": { "headcount": 9, "baseStamina": 1.0 },
      "state": {
        "m1_commander": "指揮官（司令官）:統率・士気維持",
        "m2_vanguard": "王室ヴァンガード（パラディン）:先陣突破・聖盾",
        "m3_high_mage": "宮廷大魔導士（ハイメイジ）:広域魔法・魔力探知",
        "m4_ranger": "精鋭レンジャー（斥候隊長）:罠索敵・ルート先導",
        "m5_cleric": "王室聖職者（ビショップ）:回復・状態浄化",
        "m6_shield_bearer": "重装盾兵（アイアンウォール）:重装甲防御・消耗軽減",
        "m7_rogue": "密偵アサシン（ローグ）:罠解除・奇襲",
        "m8_spearman": "王室槍兵（ハルバディア）:中衛制圧・迎撃",
        "m9_alchemist": "王室戦闘錬金術師（アルケミスト）:補給調合・耐性付与"
      },
      "tags": ["expedition_crown", "9_members", "reference"] },
    { "id": "ref_feed_and_evolution_rules", "label": "Feed段階・自然消費・枯渇・誘引・罠・進化表", "kind": "rules_ref", "layer": 0,
      "metrics": { "depletedMax": 0.09, "crystalStage1Min": 0.1, "crystalStage2Min": 0.5, "crystalStage3Min": 0.9, "decayPerStep": 0.04, "attractFeedThreshold": 0.6 },
      "state": {
        "depletedEffect": "クリスタル枯渇状態となり魔物誘引停止・進化不可・勇者隊の補給源消失で警戒度上昇",
        "attractionRule": "feed>=0.60で周囲ノードから魔物・残骸が誘引されtrafficとdangerが上昇",
        "trapsCatalog": "dart_wall(軽微/牽制), floor_spikes(中量/刺突), pitfall_spikes(高威力/落穴), frost_rune(重度/減速・冷気)",
        "evoGoblin": "1段階:goblin_scout -> 2段階:hobgoblin_raider -> 3段階:dire_goblin_warlord",
        "evoOrc": "1段階:orc_brute -> 2段階:orc_berserker -> 3段階:crimson_ogre_chieftain",
        "evoMimic": "1段階:mimic_chest -> 2段階:abyssal_coffer -> 3段階:dread_vault_fiend",
        "evoLich": "1段階:lich_warden -> 2段階:soul_archlich -> 3段階:abyss_sovereign"
      },
      "tags": ["feed_rules", "traps", "evolution", "reference"] }
  ],
  "edges": [
    { "from": "node_B1_01", "to": "node_B2_01", "relation": "vertical", "weight": 1.0 },
    { "from": "node_B2_01", "to": "node_B2_02", "relation": "corridor", "weight": 0.8 },
    { "from": "node_B2_01", "to": "node_B3_01", "relation": "vertical", "weight": 1.0 },
    { "from": "node_B2_02", "to": "node_B3_01", "relation": "corridor", "weight": 0.7 }
  ],
  "actions": {
    "place_trap": { "label": "罠設置", "effects": [
      { "target": "metrics.danger", "op": "add", "value": 0.15 },
      { "target": "metrics.danger", "op": "clamp", "value": [0, 1.0] },
      { "target": "state.trap", "op": "set", "value": "pitfall_spikes" },
      { "target": "inference.vectors.trap警戒", "op": "add", "value": 0.1 } ] },
    "place_trap_dart_wall": { "label": "罠設置（ダーツウォール）", "effects": [
      { "target": "state.trap", "op": "set", "value": "dart_wall" },
      { "target": "metrics.danger", "op": "set", "value": 0.45 },
      { "target": "inference.vectors.trap警戒", "op": "add", "value": 0.1 } ] },
    "place_trap_floor_spikes": { "label": "罠設置（フロアスパイク）", "effects": [
      { "target": "state.trap", "op": "set", "value": "floor_spikes" },
      { "target": "metrics.danger", "op": "set", "value": 0.65 },
      { "target": "inference.vectors.trap警戒", "op": "add", "value": 0.1 } ] },
    "place_trap_pitfall_spikes": { "label": "罠設置（落穴スパイク）", "effects": [
      { "target": "state.trap", "op": "set", "value": "pitfall_spikes" },
      { "target": "metrics.danger", "op": "set", "value": 0.8 },
      { "target": "inference.vectors.trap警戒", "op": "add", "value": 0.1 } ] },
    "place_trap_frost_rune": { "label": "罠設置（フロストルーン）", "effects": [
      { "target": "state.trap", "op": "set", "value": "frost_rune" },
      { "target": "metrics.danger", "op": "set", "value": 0.88 },
      { "target": "inference.vectors.trap警戒", "op": "add", "value": 0.1 } ] },
    "expand_corridor": { "label": "通路拡張", "effects": [
      { "target": "edges", "op": "set", "value": "add_bypass" },
      { "target": "inference.vectors.bypass選好", "op": "add", "value": 0.12 } ] },
    "evolve_monster": { "label": "個体進化（段階進行）", "effects": [
      { "target": "metrics.evoStage", "op": "add", "value": 1 },
      { "target": "metrics.evoStage", "op": "clamp", "value": [1, 3] },
      { "target": "state.evolved", "op": "set", "value": true },
      { "target": "state.monster", "op": "set", "value": "evolved_stage_next" },
      { "target": "metrics.feed", "op": "add", "value": -0.35 },
      { "target": "metrics.feed", "op": "clamp", "value": [0, 1.5] },
      { "target": "metrics.danger", "op": "add", "value": 0.2 },
      { "target": "metrics.danger", "op": "clamp", "value": [0, 1.0] } ] },
    "feed_node": { "label": "餌場投入（魔素残骸）", "effects": [
      { "target": "metrics.feed", "op": "add", "value": 0.3 },
      { "target": "metrics.feed", "op": "clamp", "value": [0, 1.5] },
      { "target": "inference.vectors.forage補給", "op": "add", "value": 0.08 } ] },
    "focus_next": { "label": "次ノードへ焦点移動", "effects": [
      { "target": "activeNodeId", "op": "advance_node", "value": "corridor" } ] }
  },
  "inference": { "vectors": { "trap警戒": 0.3, "bypass選好": 0.2, "forage補給": 0.5 }, "biases": { "alertThreshold": 0.75 } }
};

var HERO_ROSTER = [
  { id: "commander", name: "指揮官", role: "司令官：統率・士気維持" },
  { id: "vanguard", name: "王室ヴァンガード", role: "パラディン：先陣突破・聖盾" },
  { id: "high_mage", name: "宮廷大魔導士", role: "ハイメイジ：広域魔法・魔力探知" },
  { id: "ranger", name: "精鋭レンジャー", role: "斥候隊長：罠索敵・ルート先導" },
  { id: "cleric", name: "王室聖職者", role: "ビショップ：回復・状態浄化" },
  { id: "shield_bearer", name: "重装盾兵", role: "アイアンウォール：重装甲防御・消耗軽減" },
  { id: "rogue", name: "密偵アサシン", role: "ローグ：罠解除・奇襲" },
  { id: "spearman", name: "王室槍兵", role: "ハルバディア：中衛制圧・迎撃" },
  { id: "alchemist", name: "王室戦闘錬金術師", role: "アルケミスト：補給調合・耐性付与" }
];

var TRAP_CATALOG = { dart_wall: 0.45, floor_spikes: 0.65, pitfall_spikes: 0.8, frost_rune: 0.88 };
var TRAP_ACTION = { place_trap_dart_wall: "dart_wall", place_trap_floor_spikes: "floor_spikes", place_trap_pitfall_spikes: "pitfall_spikes", place_trap_frost_rune: "frost_rune" };
var ACTION_ORDER = ["place_trap_dart_wall", "place_trap_floor_spikes", "place_trap_pitfall_spikes", "place_trap_frost_rune", "place_trap", "expand_corridor", "evolve_monster", "feed_node", "focus_next"];
var CORE_NODE_ID = "node_B3_01";

/* ---------- validateDocument（TS 版の移植） ---------- */
var VALID_DOMAINS = { workout: 1, dungeon_defense: 1 };
var VALID_RELATIONS = { next: 1, swap: 1, corridor: 1, vertical: 1, bypass: 1 };
var VALID_OPS = { add: 1, clamp: 1, set: 1, swap_edge: 1, advance_node: 1 };
function isPlainObject(v) { return typeof v === "object" && v !== null && !Array.isArray(v); }
function isPrimitive(v) { return v === null || typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)); }

function validateDocument(input) {
  var errors = [];
  function push(p, m) { errors.push({ path: p, message: m }); }
  if (!isPlainObject(input)) return { valid: false, errors: [{ path: "$", message: "Document root must be a plain object." }] };
  var core = input.core, nodeIds = {};
  if (!isPlainObject(core)) push("$.core", "Required object 'core' is missing.");
  else {
    if (typeof core.appId !== "string" || !core.appId) push("$.core.appId", "Must be a non-empty string.");
    if (core.coreVersion !== "1.9") push("$.core.coreVersion", "Must equal '1.9'.");
    if (!VALID_DOMAINS[core.domain]) push("$.core.domain", "Must be one of: 'workout', 'dungeon_defense'.");
    if (typeof core.activeNodeId !== "string" || !core.activeNodeId) push("$.core.activeNodeId", "Must be a non-empty string.");
    if (typeof core.stepCount !== "number" || !Number.isInteger(core.stepCount) || core.stepCount < 0) push("$.core.stepCount", "Must be an integer >= 0.");
    if (!isPlainObject(core.globals)) push("$.core.globals", "Must be an object.");
    else for (var k in core.globals) if (!isPrimitive(core.globals[k])) push("$.core.globals." + k, "Must be number, string, boolean, or null.");
  }
  if (!Array.isArray(input.nodes)) push("$.nodes", "Required array 'nodes' is missing.");
  else input.nodes.forEach(function (node, idx) {
    var p = "$.nodes[" + idx + "]";
    if (!isPlainObject(node)) { push(p, "Node entry must be an object."); return; }
    if (typeof node.id !== "string" || !node.id) push(p + ".id", "Must be a non-empty string.");
    else if (nodeIds[node.id]) push(p + ".id", "Duplicate node id '" + node.id + "'.");
    else nodeIds[node.id] = 1;
    if (typeof node.label !== "string") push(p + ".label", "Must be a string.");
    if (typeof node.kind !== "string") push(p + ".kind", "Must be a string.");
    if (!isPlainObject(node.metrics)) push(p + ".metrics", "Must be a numeric record.");
    else for (var mk in node.metrics) if (typeof node.metrics[mk] !== "number" || !Number.isFinite(node.metrics[mk])) push(p + ".metrics." + mk, "Metric value must be a finite number.");
    if (node.state !== undefined) {
      if (!isPlainObject(node.state)) push(p + ".state", "Must be an object if provided.");
      else for (var sk in node.state) if (!isPrimitive(node.state[sk])) push(p + ".state." + sk, "State value must be primitive.");
    }
    if (!Array.isArray(node.tags) || !node.tags.every(function (t) { return typeof t === "string"; })) push(p + ".tags", "Must be an array of strings.");
  });
  if (isPlainObject(core) && typeof core.activeNodeId === "string" && Object.keys(nodeIds).length && !nodeIds[core.activeNodeId])
    push("$.core.activeNodeId", "Node '" + core.activeNodeId + "' does not exist in nodes.");
  if (!Array.isArray(input.edges)) push("$.edges", "Required array 'edges' is missing.");
  else input.edges.forEach(function (edge, idx) {
    var p = "$.edges[" + idx + "]";
    if (!isPlainObject(edge)) { push(p, "Edge entry must be an object."); return; }
    if (typeof edge.from !== "string" || !nodeIds[edge.from]) push(p + ".from", "Unknown source node '" + String(edge.from) + "'.");
    if (typeof edge.to !== "string" || !nodeIds[edge.to]) push(p + ".to", "Unknown target node '" + String(edge.to) + "'.");
    if (!VALID_RELATIONS[edge.relation]) push(p + ".relation", "Unsupported relation '" + String(edge.relation) + "'.");
    if (edge.weight !== undefined && (typeof edge.weight !== "number" || !Number.isFinite(edge.weight))) push(p + ".weight", "Must be a finite number if provided.");
  });
  if (!isPlainObject(input.actions)) push("$.actions", "Required object 'actions' is missing.");
  else for (var actKey in input.actions) {
    var actDef = input.actions[actKey], p2 = "$.actions." + actKey;
    if (!isPlainObject(actDef)) { push(p2, "Action definition must be an object."); continue; }
    if (typeof actDef.label !== "string") push(p2 + ".label", "Must be a string.");
    if (!Array.isArray(actDef.effects)) push(p2 + ".effects", "Must be an array.");
    else actDef.effects.forEach(function (ef, i) {
      var ep = p2 + ".effects[" + i + "]";
      if (!isPlainObject(ef)) { push(ep, "Effect must be an object."); return; }
      if (typeof ef.target !== "string" || !ef.target) push(ep + ".target", "Must be a non-empty target path.");
      if (!VALID_OPS[ef.op]) push(ep + ".op", "Unsupported op '" + String(ef.op) + "'.");
      if (!("value" in ef)) push(ep + ".value", "Required field 'value' is missing.");
    });
  }
  if (!isPlainObject(input.inference)) push("$.inference", "Required object 'inference' is missing.");
  else ["vectors", "biases"].forEach(function (field) {
    var rec = input.inference[field];
    if (!isPlainObject(rec)) push("$.inference." + field, "Must be a numeric record.");
    else for (var kk in rec) if (typeof rec[kk] !== "number" || !Number.isFinite(rec[kk])) push("$.inference." + field + "." + kk, "Inference value must be a finite number.");
  });
  return { valid: errors.length === 0, errors: errors };
}

/* ---------- applyAction（TS 版の移植：純粋な状態遷移、stepCount+1） ---------- */
function resolveTarget(doc, activeNode, targetPath) {
  var parts = targetPath.split(".");
  if (parts[0] === "metrics" || parts[0] === "state") {
    if (!activeNode[parts[0]]) activeNode[parts[0]] = {};
    return { container: activeNode[parts[0]], key: parts.slice(1).join(".") };
  }
  if (parts[0] === "inference" && (parts[1] === "vectors" || parts[1] === "biases"))
    return { container: doc.inference[parts[1]], key: parts.slice(2).join(".") };
  if (parts[0] === "globals") return { container: doc.core.globals, key: parts.slice(1).join(".") };
  if (targetPath === "activeNodeId") return { container: doc.core, key: "activeNodeId" };
  if (targetPath === "edges") return { container: doc, key: "edges" };
  throw new Error("Unsupported target path: " + targetPath);
}

function applyAction(doc, actionKey) {
  var action = doc.actions[actionKey];
  if (!action) throw new Error("Unknown action '" + actionKey + "'.");
  var next = deepClone(doc);
  var activeNode = null;
  for (var i = 0; i < next.nodes.length; i++) if (next.nodes[i].id === next.core.activeNodeId) activeNode = next.nodes[i];
  if (!activeNode) throw new Error("Active node '" + next.core.activeNodeId + "' not found.");
  action.effects.forEach(function (effect) {
    if (effect.op === "swap_edge" || effect.op === "advance_node") {
      var relation = String(effect.value);
      var cand = next.edges.filter(function (e) { return e.from === next.core.activeNodeId && e.relation === relation; })
        .sort(function (a, b) { return (b.weight != null ? b.weight : 1) - (a.weight != null ? a.weight : 1); })[0];
      if (cand) next.core.activeNodeId = cand.to;
      return;
    }
    if (effect.target === "edges" && effect.op === "set" && effect.value === "add_bypass") {
      var fallback = null;
      for (var j = 0; j < next.nodes.length; j++) if (next.nodes[j].id !== activeNode.id) { fallback = next.nodes[j]; break; }
      if (fallback && !next.edges.some(function (e) { return e.from === activeNode.id && e.to === fallback.id && e.relation === "bypass"; }))
        next.edges.push({ from: activeNode.id, to: fallback.id, relation: "bypass", weight: 0.9 });
      return;
    }
    var r = resolveTarget(next, activeNode, effect.target);
    if (effect.op === "add") {
      var cur = typeof r.container[r.key] === "number" ? r.container[r.key] : 0;
      r.container[r.key] = round4(cur + Number(effect.value));
    } else if (effect.op === "set") r.container[r.key] = effect.value;
    else if (effect.op === "clamp") {
      var cur2 = typeof r.container[r.key] === "number" ? r.container[r.key] : effect.value[0];
      r.container[r.key] = clamp(cur2, effect.value[0], effect.value[1]);
    }
  });
  next.core.stepCount += 1;
  return next;
}

/* ---------- アプリ層ヘルパー ---------- */
function playableNodes(doc) { return doc.nodes.filter(function (n) { return n.kind !== "roster_ref" && n.kind !== "rules_ref"; }); }
function getNode(doc, id) { for (var i = 0; i < doc.nodes.length; i++) if (doc.nodes[i].id === id) return doc.nodes[i]; return null; }
function crystalStageFor(feed) {
  if (feed < 0.1) return "depleted";
  if (feed < 0.5) return "stage_1";
  if (feed < 0.9) return "stage_2";
  return "stage_3";
}
function refreshCrystalStages(doc) { playableNodes(doc).forEach(function (n) { if (typeof n.metrics.feed === "number") n.state.crystalStage = crystalStageFor(n.metrics.feed); }); }
function effectiveDanger(node, globals) {
  var d = node.metrics.danger;
  if (node.metrics.feed >= globals.feedAttractionThreshold) d = round4(d + globals.feedAttractionDangerBoost);
  return d;
}
function evoChains(globals) {
  function parse(s) { return String(s).split("->").map(function (x) { return x.trim(); }); }
  return [parse(globals.evoStageGoblin), parse(globals.evoStageOrc), parse(globals.evoStageMimic), parse(globals.evoStageLich)];
}
function evolvedMonsterName(prevMonster, newStage, globals) {
  var chains = evoChains(globals);
  for (var i = 0; i < chains.length; i++) if (chains[i].indexOf(prevMonster) >= 0) return chains[i][clamp(newStage, 1, 3) - 1];
  return prevMonster;
}
function fmt(v) { return String(round4(v)); }

/* BFS: from から goal への最短距離（辺数） */
function bfsDistances(doc, goalId) {
  // 逆向き BFS（goal から辿れる距離）
  var dist = {}; dist[goalId] = 0;
  var queue = [goalId];
  while (queue.length) {
    var cur = queue.shift();
    doc.edges.forEach(function (e) {
      if (e.to === cur && dist[e.from] === undefined) { dist[e.from] = dist[cur] + 1; queue.push(e.from); }
    });
  }
  return dist;
}
function chooseNextNode(doc, heroNodeId) {
  if (heroNodeId === CORE_NODE_ID) return null;
  var dist = bfsDistances(doc, CORE_NODE_ID);
  var myDist = dist[heroNodeId];
  if (myDist === undefined) return null;
  var cands = doc.edges.filter(function (e) { return e.from === heroNodeId && dist[e.to] === myDist - 1; });
  if (!cands.length) return null;
  cands.sort(function (a, b) {
    var na = getNode(doc, a.to), nb = getNode(doc, b.to);
    return na.metrics.danger - nb.metrics.danger;
  });
  return cands[0].to;
}

/* ---------- ゲーム状態 ---------- */
var MONSTER_JA = { goblin_scout: "ゴブリン・スカウト", hobgoblin_raider: "ホブゴブリン・レイダー", dire_goblin_warlord: "ダイアゴブリン将軍", orc_brute: "オーク・ブルート", orc_berserker: "オーク・バーサーカー", crimson_ogre_chieftain: "緋のオーガ酋長", mimic_chest: "ミミック・チェスト", abyssal_coffer: "深淵の宝箱", dread_vault_fiend: "恐怖の金庫魔", lich_warden: "リッチ・ウォーデン", soul_archlich: "ソウル・アークリッチ", abyss_sovereign: "深淵の君主" };
var TRAP_JA_LOG = { dart_wall: "ダーツウォール", floor_spikes: "フロアスパイク", pitfall_spikes: "落穴スパイク", frost_rune: "フロストルーン" };
function monsterJa(id) { return MONSTER_JA[id] || id; }
function log(state, msg) { state.logs.push(msg); }

function resolveEntry(state, nodeId) {
  var doc = state.doc, g = doc.core.globals, node = getNode(doc, nodeId);
  log(state, "勇者隊が " + node.label + " に突入。");
  if (node.state.trap) {
    state.heroStamina = round4(clamp(state.heroStamina - g.heroStaminaTrapPenalty, 0, 1));
    doc.core.globals.heroStamina = state.heroStamina;
    log(state, "罠 " + (TRAP_JA_LOG[node.state.trap] || node.state.trap) + " 発動：勇者隊の体力 -" + fmt(g.heroStaminaTrapPenalty) + " → " + fmt(state.heroStamina));
    if (state.heroStamina <= 0) return;
  } else log(state, "罠なし。");
  var eff = effectiveDanger(node, g);
  var dmg = round4(eff * 0.10);
  state.heroStamina = round4(clamp(state.heroStamina - dmg, 0, 1));
  doc.core.globals.heroStamina = state.heroStamina;
  log(state, "戦闘：実効危険度 " + fmt(eff) + (node.metrics.feed >= g.feedAttractionThreshold ? "（誘引 +0.08 込み）" : "") + " ×0.10 = -" + fmt(dmg) + " → 勇者隊の体力 " + fmt(state.heroStamina));
}

function checkEnd(state) {
  if (state.status !== "running") return true;
  if (state.heroStamina <= 0) {
    state.status = "finished"; state.outcome = "victory";
    log(state, "勇者隊は壊滅／撤退した。No Hero Leaves ― 勝利。");
    return true;
  }
  return false;
}

function createGame() {
  var doc = deepClone(GAME_DATA);
  refreshCrystalStages(doc);
  var state = {
    appId: "feed_the_dark", version: VERSION, doc: doc,
    status: "running", outcome: null,
    heroNodeId: doc.core.globals.heroNodeId, heroStamina: doc.core.globals.heroStamina,
    sinceAdvance: 0, logs: []
  };
  log(state, "FEED THE DARK 開始。勇者隊9名が B1F から侵入。");
  resolveEntry(state, state.heroNodeId);
  checkEnd(state);
  return { state: state };
}

function setActiveNode(engine, nodeId) {
  var s = engine.state;
  if (!getNode(s.doc, nodeId)) return false;
  var n = getNode(s.doc, nodeId);
  if (n.kind === "roster_ref" || n.kind === "rules_ref") return false;
  s.doc.core.activeNodeId = nodeId;
  return true;
}

function canDoAction(state, actionKey) {
  if (state.status !== "running") return { ok: false, reason: "finished" };
  if (!state.doc.actions[actionKey]) return { ok: false, reason: "unknown_action" };
  if (actionKey === "evolve_monster") {
    var node = getNode(state.doc, state.doc.core.activeNodeId);
    if (!node || node.metrics.feed < state.doc.core.globals.feedDepletedThreshold) return { ok: false, reason: "feed_depleted" };
  }
  return { ok: true };
}

/* 1手番：順序固定 ― (1)補給 (2)feed decay (3)stamina drain (4)アクション (5)前進判定 */
function doAction(engine, actionKey) {
  var s = engine.state;
  var chk = canDoAction(s, actionKey);
  if (!chk.ok) {
    if (chk.reason === "feed_depleted") log(s, "進化不可：対象の部屋の魔素が枯渇（0.10未満）。ターンは消費しない。");
    return false;
  }
  var doc = s.doc, g = doc.core.globals;
  var turnNo = doc.core.stepCount + 1;
  log(s, "― 手番 " + turnNo + "：" + doc.actions[actionKey].label + "（対象 " + getNode(doc, doc.core.activeNodeId).label + "）");
  // (1) 補給：勇者滞在ノードの feed >= 0.6
  var heroNode = getNode(doc, s.heroNodeId);
  if (heroNode && heroNode.metrics.feed >= g.feedAttractionThreshold) {
    s.heroStamina = round4(clamp(s.heroStamina + g.heroStaminaGainOnForage, 0, 1));
    log(s, "補給：滞在する部屋の魔素 " + fmt(heroNode.metrics.feed) + " >= 0.60 → 勇者隊の体力 +" + fmt(g.heroStaminaGainOnForage) + " → " + fmt(s.heroStamina));
  } else log(s, "補給なし（滞在する部屋の魔素 " + (heroNode ? fmt(heroNode.metrics.feed) : "-") + " < 0.60）。");
  // (2) feed decay 全ノード
  playableNodes(doc).forEach(function (n) { n.metrics.feed = round4(Math.max(0, n.metrics.feed - g.feedDecayPerStep)); });
  refreshCrystalStages(doc);
  log(s, "魔素の自然消費：全部屋 -" + fmt(g.feedDecayPerStep));
  // (3) stamina drain
  s.heroStamina = round4(clamp(s.heroStamina - g.heroStaminaDrainPerStep, 0, 1));
  doc.core.globals.heroStamina = s.heroStamina;
  log(s, "消耗：勇者隊の体力 -" + fmt(g.heroStaminaDrainPerStep) + " → " + fmt(s.heroStamina));
  if (checkEnd(s)) return true;
  // (4) アクション（エンジン applyAction）
  var prevActive = getNode(doc, doc.core.activeNodeId);
  var prevDanger = prevActive.metrics.danger, prevMonster = prevActive.state.monster;
  var newDoc = applyAction(doc, actionKey);
  s.doc = newDoc; doc = newDoc; g = doc.core.globals;
  var active = getNode(doc, doc.core.activeNodeId);
  // focus_next 等でアクティブが移った場合は元の対象で補正しない
  var targetNode = getNode(doc, prevActive.id);
  if (TRAP_ACTION[actionKey]) {
    var trapId = TRAP_ACTION[actionKey];
    var cat = TRAP_CATALOG[trapId];
    targetNode.state.trap = trapId;
    targetNode.metrics.danger = Math.max(prevDanger, cat);
    log(s, "罠設置：" + (TRAP_JA_LOG[trapId] || trapId) + "、危険度は現行とカタログの大きい方（現行 " + fmt(prevDanger) + "／カタログ " + fmt(cat) + "）= " + fmt(targetNode.metrics.danger));
  } else if (actionKey === "place_trap") {
    log(s, "罠設置（汎用）：落穴スパイク、危険度 " + fmt(targetNode.metrics.danger));
  } else if (actionKey === "evolve_monster") {
    var newName = evolvedMonsterName(prevMonster, targetNode.metrics.evoStage, g);
    targetNode.state.monster = newName;
    log(s, "進化：" + monsterJa(prevMonster) + " → " + monsterJa(newName) + "（段階 " + targetNode.metrics.evoStage + "）、魔素 " + fmt(targetNode.metrics.feed) + "、危険度 " + fmt(targetNode.metrics.danger));
  } else if (actionKey === "expand_corridor") {
    log(s, "通路拡張：辺は現在 " + doc.edges.length + " 本。");
  } else if (actionKey === "feed_node") {
    log(s, "餌場投入：" + targetNode.label + " の魔素 → " + fmt(targetNode.metrics.feed) + "（" + (crystalStageFor(targetNode.metrics.feed) === "depleted" ? "枯渇" : "結晶" + crystalStageFor(targetNode.metrics.feed).replace("stage_", "段階")) + "）");
  } else if (actionKey === "focus_next") {
    log(s, "焦点移動：アクティブは " + active.label + "。");
  }
  refreshCrystalStages(doc);
  doc.core.globals.heroStamina = s.heroStamina;
  // (5) 前進判定：3手番ごと
  s.sinceAdvance += 1;
  if (s.sinceAdvance >= 3 && s.status === "running") {
    s.sinceAdvance = 0;
    var nextId = chooseNextNode(doc, s.heroNodeId);
    if (nextId) {
      s.heroNodeId = nextId;
      doc.core.globals.heroNodeId = nextId;
      log(s, "勇者隊が前進 → " + getNode(doc, nextId).label);
      resolveEntry(s, nextId);
      if (!checkEnd(s) && nextId === CORE_NODE_ID) {
        s.status = "finished"; s.outcome = "defeat";
        log(s, "深淵中枢を制圧された ― 敗北。");
      }
    }
  }
  return true;
}

function outcomeLabel(state) {
  if (state.outcome === "victory") return "勝利 ― No Hero Leaves";
  if (state.outcome === "defeat") return "敗北 ― 中枢制圧";
  return "";
}
function outcomeDetail(state) {
  if (state.outcome === "victory") return "勇者隊の stamina が尽きました（手番 " + state.doc.core.stepCount + "）。誰一人として帰しませんでした。";
  if (state.outcome === "defeat") return "勇者隊が B3F 深淵中枢に到達し、制圧されました（手番 " + state.doc.core.stepCount + "、heroStamina " + fmt(state.heroStamina) + "）。";
  return "";
}
/* 深度別アラート：層ごとの最高 danger と枯渇有無 */
function depthAlerts(state) {
  var doc = state.doc, out = [];
  [1, 2, 3].forEach(function (layer) {
    var ns = playableNodes(doc).filter(function (n) { return n.layer === layer; });
    if (!ns.length) return;
    var maxD = Math.max.apply(null, ns.map(function (n) { return n.metrics.danger; }));
    var depleted = ns.some(function (n) { return n.metrics.feed < 0.1; });
    out.push({ layer: layer, maxDanger: maxD, depleted: depleted, label: "B" + layer + "F" });
  });
  return out;
}


/* 推論（非言語・小型MLP）：数値ベクトルから各所の判定と勇者隊の実力を確率で出す。
   重みは固定JSONカートリッジ。ルール側の実効値とは独立した「天空の眼の読み」であり、
   表示はこの確率をもとに面白く出すためのもの（実ダメージ計算には使わない）。 */
var INFERENCE_WEIGHTS = {
  hidden: [
    [2.2, -1.8, 0.0, -0.8, 0.0, 0.0],
    [0.0, 0.9, 1.6, 0.0, 0.0, -1.2],
    [0.0, 1.1, 0.0, 1.9, 0.0, -1.4],
    [0.0, -0.7, 0.0, 0.0, 1.5, 0.0],
    [0.0, 0.8, 0.0, 0.0, 0.0, -0.6],
    [0.9, 0.0, -0.9, 0.0, 0.0, 0.0]
  ],
  bias: [0, 0, 0, 0, 0.2, 0],
  out: {
    breakthrough: [1.5, 0.0, -0.9, 0.0, -0.5, 0.0],
    trapEvade: [0.0, -1.1, 0.0, 0.0, 0.0, 1.3],
    heroWin: [1.4, 0.0, -1.2, 0.0, 0.0, 0.0],
    drain: [-0.3, 0.2, 0.35, 0.0, 0.0, 0.0]
  },
  outBias: { breakthrough: 0.4, trapEvade: 0.2, heroWin: 0.3, drain: 0.25 }
};
function sigmoid(x) { return 1 / (1 + Math.exp(-x)); }
function clamp01(x) { return Math.max(0, Math.min(1, x)); }
/* 入力ベクトルは [stamina, danger, trapDanger, evoStage/3, feed正規化, stamina] の6次元。
   hidden 6ユニット（余力／罠脅威／魔物脅威／餌場の誘引／深さと消耗／回避余力）→ 出力4種。 */
function inferFeatures(state, node) {
  var trapD = node.state.trap ? (TRAP_CATALOG[node.state.trap] || 0) : 0;
  return [clamp01(state.heroStamina), clamp01(node.metrics.danger), clamp01(trapD),
    clamp01((node.metrics.evoStage || 1) / 3), clamp01(node.metrics.feed / 1.2), clamp01(state.heroStamina)];
}
function inferHidden(x) {
  return INFERENCE_WEIGHTS.hidden.map(function (row, i) {
    var sum = INFERENCE_WEIGHTS.bias[i];
    row.forEach(function (w, j) { sum += w * x[j]; });
    return Math.tanh(sum);
  });
}
function inferNode(state, node) {
  var h = inferHidden(inferFeatures(state, node));
  var o = INFERENCE_WEIGHTS.out, b = INFERENCE_WEIGHTS.outBias;
  var lin = function (key) { return b[key] + o[key].reduce(function (acc, w, j) { return acc + w * h[j]; }, 0); };
  return {
    breakthrough: sigmoid(lin("breakthrough")),
    trapEvade: sigmoid(lin("trapEvade")),
    heroWin: sigmoid(lin("heroWin")),
    drain: clamp01(lin("drain"))
  };
}
/* 勇者隊の実力推論：全ノード平均 danger を相手取った総合読み */
function inferParty(state) {
  var ns = playableNodes(state.doc);
  var avg = ns.reduce(function (a, n) { return a + n.metrics.danger; }, 0) / Math.max(1, ns.length);
  var pseudo = { state: { trap: null }, metrics: { danger: avg, evoStage: 1, feed: 0.5 }, layer: 2 };
  var r = inferNode(state, pseudo);
  return { threat: r.heroWin, breakthrough: r.breakthrough, drain: r.drain };
}
function threatGrade(threat) {
  if (threat >= 0.75) return "甚大";
  if (threat >= 0.55) return "大";
  if (threat >= 0.4) return "中";
  if (threat >= 0.25) return "小";
  return "僅少";
}

var api = {
  SAVE_KEY: SAVE_KEY, VERSION: VERSION, GAME_DATA: GAME_DATA,
  HERO_ROSTER: HERO_ROSTER, TRAP_CATALOG: TRAP_CATALOG, ACTION_ORDER: ACTION_ORDER,
  validateDocument: validateDocument, applyAction: applyAction,
  createGame: createGame, doAction: doAction, setActiveNode: setActiveNode, canDoAction: canDoAction,
  getNode: getNode, playableNodes: playableNodes, crystalStageFor: crystalStageFor,
  effectiveDanger: effectiveDanger, evolvedMonsterName: evolvedMonsterName,
  chooseNextNode: chooseNextNode, depthAlerts: depthAlerts,
  outcomeLabel: outcomeLabel, outcomeDetail: outcomeDetail, deepClone: deepClone,
  inferNode: inferNode, inferParty: inferParty, threatGrade: threatGrade, INFERENCE_WEIGHTS: INFERENCE_WEIGHTS
};
if (typeof module !== "undefined" && module.exports) module.exports = api;
global.FeedTheDarkEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
