/* FEED THE DARK ― No Hero Leaves: engine.js (v1.3.0)
v1.3.0 追加（2026-12-15 ユーザー決定）: エンドレスモード。最終ステージ（超上級）を
クリアした後は、同じダンジョンでゴールなく勇者隊と相対し続ける（終わりはコア破壊のみ）。
エンドレスでは学習の要約が退けた回数とともに緩やかに深まり続ける（罠知識の上限上昇と
部屋記憶の効きの強化。明細は増やさず固定長のまま）。通常ステージの学習上限・12条件は不変。
v1.2.0 追加（2026-12-15 ユーザー決定）: (1) 勇者隊の学習の可視化
（knowledgeSummary: 学習データの読み出し専用要約、仕組み自体は不変）。
(2) 村への襲撃（隊の合間の出来事）: 退けた後に襲撃の成果として魔素ストック収入。
収入は育ち具合（進化段階・召喚）から決定的に算出し上限を持つ。収入分は補充量を
減らして相殺した（stockRefill 初級4→2／中級5→3／上級7→4／超上級9→5）。
v1.1.0 追加（2026-12-15 ユーザー指示）: 超上級15層（4段階目）、盤面グリッド8×8化に伴う
マス単位の飾り配置（数値不変の箱庭要素）。数値・学習・推論の確定仕様は v1.0.0 から不変。
基盤は統一ノードエンジン（Unified Node Engine）v1.9 のデータ骨格。
NONO GAMES 共通コア socialCore.js は使わない（企画ブリーフ PREMISE）。
データ正本: muscle-feed-nono-adjusted-v1.9/data/feed_the_dark_game_data.json
  （罠カタログ・進化系統4種×3段階・結晶閾値・誘引・勇者隊9名は正本どおり。
    部屋・辺はレベル（階層数）に応じて正本の骨格から拡張生成する）
確定仕様（2026-12-15 ユーザー決定、設計案 feed-the-dark-redesign-proposal.md）:
  - 物語: 魔物が村を襲い、勇者隊の目的はダンジョン・コアの破壊。
    コア破壊＝魔素停止・崩落＝敗北。プレイヤーはダンジョン側。
  - レベル＝階層そのもの: 初級3層／中級5層／上級10層。タイトルにレベル選択なし。
    勇者隊を3隊退けると人間側が諦めてクリア→次のステージ（レベル）が開く。
  - 魔素は魔物の糧、勇者隊には毒。入室ごとに魔素比例の毒ダメージ
    （魔素0.6以上は濃い毒で係数増）。旧「補給で回復」は廃止。
  - 整備は手番外。魔素ストック（予算）で制限する。手番が進むのは進軍フェーズのみ。
  - 推論AI（非言語・小型MLP、重み固定・決定的）は表示と勇者隊の進路選択の両方に使う。
  - 勇者隊は体力では強くならない（毎隊1.0）。学習の知識で強くなる:
    観測を累積し、波ごとに要約（罠知識・部屋の危険記憶＝固定長）へ畳み、
    古い明細はローテートで落とす。知識は推論の入力に加わる。
  - 進化は系統内。系統外の姿（ドラゴン・悪魔・魔石ゴーレム）は召喚。
  - ダメージにはレベル係数 (5÷階層数)^0.85 を掛ける（初級×約1.55／中級×1.0／上級×約0.55）。
    階層数で正規化しないと初級が成立せず上級が静観クリアになる（2026-12-15 実測メモ）。
  - レベル係数と魔素ストック（初期 初級6／中級8／上級12、補充 4／5／7）は
    ユーザー承認済みの確定仕様（2026-12-15）。仮置きではない。
ブラウザ (window.FeedTheDarkEngine) と Node (module.exports) の両対応。 */
(function (global) {
"use strict";

var SAVE_KEY = "feed_the_dark_save_v2";       // 新形式へ切り替え（旧 v1 は破棄）
var OLD_SAVE_KEY = "feed_the_dark_save_v1";
var VERSION = "1.3.0";

function deepClone(o) { return JSON.parse(JSON.stringify(o)); }
function round4(v) { return Number(Number(v).toFixed(4)); }
function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function clamp01(x) { return Math.max(0, Math.min(1, x)); }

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
      "tags": ["wireframe", "sanctum", "feed_node"] }
  ],
  "edges": [
    { "from": "node_B1_01", "to": "node_B2_01", "relation": "vertical", "weight": 1.0 },
    { "from": "node_B2_01", "to": "node_B2_02", "relation": "corridor", "weight": 0.8 },
    { "from": "node_B2_01", "to": "node_B3_01", "relation": "vertical", "weight": 1.0 },
    { "from": "node_B2_02", "to": "node_B3_01", "relation": "corridor", "weight": 0.7 }
  ],
  "actions": {},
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

/* ---------- 正本由来の定数 ---------- */
var TRAP_CATALOG = { dart_wall: 0.45, floor_spikes: 0.65, pitfall_spikes: 0.8, frost_rune: 0.88 };
var TRAP_JA = { dart_wall: "ダーツウォール", floor_spikes: "フロアスパイク", pitfall_spikes: "落穴スパイク", frost_rune: "フロストルーン" };
var EVO_CHAINS = {
  goblin: ["goblin_scout", "hobgoblin_raider", "dire_goblin_warlord"],
  orc: ["orc_brute", "orc_berserker", "crimson_ogre_chieftain"],
  mimic: ["mimic_chest", "abyssal_coffer", "dread_vault_fiend"],
  lich: ["lich_warden", "soul_archlich", "abyss_sovereign"]
};
var FAMILY_JA = { goblin: "ゴブリン系", orc: "オーク系", mimic: "ミミック系", lich: "リッチ系" };
var MONSTER_JA = { goblin_scout: "ゴブリン・スカウト", hobgoblin_raider: "ホブゴブリン・レイダー", dire_goblin_warlord: "ダイアゴブリン将軍", orc_brute: "オーク・ブルート", orc_berserker: "オーク・バーサーカー", crimson_ogre_chieftain: "緋のオーガ酋長", mimic_chest: "ミミック・チェスト", abyssal_coffer: "深淵の宝箱", dread_vault_fiend: "恐怖の金庫魔", lich_warden: "リッチ・ウォーデン", soul_archlich: "ソウル・アークリッチ", abyss_sovereign: "深淵の君主" };
function monsterJa(id) { return MONSTER_JA[id] || id; }
function crystalStageFor(feed) {
  if (feed < 0.1) return "depleted";
  if (feed < 0.5) return "stage_1";
  if (feed < 0.9) return "stage_2";
  return "stage_3";
}
function crystalJa(st) { return st === "depleted" ? "枯渇" : "結晶段階" + st.replace("stage_", ""); }

/* ---------- レベルと数値（データとして明示） ---------- */
/* stockInit はユーザー承認済みの確定値（2026-12-15）。
   stockRefill は v1.2.0 で村への襲撃収入と相殺するため削減した
   （初級4→2／中級5→3／上級7→4／超上級9→5。襲撃収入は育ち具合で 0〜上限5）。 */
var LEVELS = [
  { id: "beginner",     name: "初級", floors: 3,  roomsPerFloor: [1, 2, 1],                   stockInit: 6,  stockRefill: 2 },
  { id: "intermediate", name: "中級", floors: 5,  roomsPerFloor: [1, 2, 2, 1, 1],             stockInit: 8,  stockRefill: 3 },
  { id: "advanced",     name: "上級", floors: 10, roomsPerFloor: [1, 2, 1, 2, 1, 2, 1, 2, 1, 1], stockInit: 12, stockRefill: 4 },
  /* 超上級15層: 1室と2室の交互を延長し、最深はコアの1室。厳密な交互では22室になるため、
     深層（13〜15層）を1室に寄せて指定どおり計21室とした（2026-12-15 調整として明記）。
     ストック初期は層数比例（15）。係数は既存式 (5÷15)^0.85 ≒ 0.393 をそのまま適用。 */
  { id: "super",        name: "超上級", floors: 15, roomsPerFloor: [1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 1, 1], stockInit: 15, stockRefill: 5 }
];
/* レベル係数: 毒・罠・戦闘・基礎消耗の全ダメージに一律。
   物語上は「コアの魔素が階層数に分散する／少ない階層ほど濃い」。 */
function levelCoef(floors) { return Math.pow(5 / floors, 0.85); }

var BALANCE = {
  baseDrain: 0.01,          // 入室ごとの基礎消耗
  poisonCoef: 0.08,         // 毒 = 魔素 × poisonCoef（0.6以上は濃い毒で ×densePoisonMult）
  densePoisonMult: 2.0,     // 魔素0.6以上の濃い毒の係数増
  densePoisonAt: 0.6,       // 正本 feedAttractionThreshold と同値
  trapCoef: 0.20,           // 罠 = カタログ危険度 × trapCoef（学習で減少）
  learnTrapPerLevel: 0.20,  // 罠知識1段階ごとに罠ダメージ −20%（上限3段階）
  attractionBoost: 0.08,    // 魔素0.6以上で危険度 +0.08（正本）
  feedDecayPerWave: 0.05,   // 波の合間に全部屋の魔素が減る
  feedPerStock: 0.30,       // 魔素ストック1で魔素 +0.30
  feedCap: 1.2,
  evolveCost: 2,            // 進化のストック代償（魔素 −0.35 は正本どおり）
  evolveFeedCost: 0.35,
  summonCost: 6,            // 召喚のストック代償（大きな代償）
  summonFeedAt: 0.9,        // 召喚は魔素が満ちた部屋（結晶段階3）でのみ
  summonFeedAfter: 0.3,     // 召喚後、部屋の魔素はここまで落ちる
  trapCost: { dart_wall: 1, floor_spikes: 2, pitfall_spikes: 3, frost_rune: 4 },
  partiesToClear: 3,        // 3隊退けると人間側が諦める＝クリア
  /* 村への襲撃（v1.2.0）: 隊を退けた後の合間に、育ち具合から決定的に算出する収入。
     進化1段階（stage-1）につき raidPerStage、召喚個体1体につき raidPerSummon、上限 raidCap。
     未育成（全室 stage1・召喚なし）では 0 になり、静観方針には一切の追い風にならない。 */
  raidPerStage: 1,
  raidPerSummon: 2,
  raidCap: 5,
  /* 襲撃への人間側の反応（v1.2.0）: 襲撃の成果が大きい（raidAlertAt 以上）と、
     村の生き残りの報告で人間側が警戒し、最も育った部屋の危険記憶が raidAlertMemory だけ濃くなる。
     学習の仕組み自体は変えず、roomMemory への小さな加筆1点のみで表す。 */
  raidAlertAt: 3,
  raidAlertMemory: 0.15,
  /* エンドレスモード（v1.3.0）: 最終ステージをクリアした後、ゴールなく相対し続ける。
     学習の要約は退けた回数（endlessRepelled）とともに緩やかに深まる:
       - 罠知識の上限: 通常 TRAP_KNOW_CAP（3）。エンドレスでは endlessTrapCapEvery 隊ごとに +1、
         endlessTrapCapMax まで。罠ダメージの軽減率は trapFactorFloor を床とする。
       - 部屋の危険記憶: 要約時の取り込みが endlessMemGainPer ずつ強くなり（上限 endlessMemGainMax）、
         通らなかった部屋の忘却が endlessMemDecayPer ずつ弱くなる（上限 endlessMemDecayMax）。
     いずれも明細（observations）を増やさない、要約の数値だけが育つ形。体力は毎隊1.0で不変。 */
  endlessTrapCapEvery: 4,
  endlessTrapCapMax: 8,
  endlessMemGainPer: 0.015,
  endlessMemGainMax: 0.30,
  endlessMemDecayPer: 0.005,
  endlessMemDecayMax: 0.09,
  trapFactorFloor: 0.05,
  /* エンドレスのペーシング（v1.3.0 のバランス調整）: 固定配置が20〜40隊で突破される窓に
     収めるため、エンドレスでのみ学習の増分と魔素の薄れを緩やかにする。要約の上限は
     回とともに上がり続けるので、知識は単調に深まり、いずれ必ず突破される。
     通常ステージの学習速度・減衰は従来どおり（12条件は不変）。 */
  endlessTrapKnowPace: 0.05,  // エンドレスで罠知識が1波に深まる量（通常は1）
  endlessFeedDecay: 0.004     // エンドレスで波の合間に薄れる魔素（通常は feedDecayPerWave 0.05）
};
/* 魔物の戦闘力（入室ダメージ）と危険度（表示・推論用 0..1） */
var MONSTER_POWER = {
  goblin: [0.030, 0.048, 0.068],
  orc:    [0.042, 0.062, 0.085],
  mimic:  [0.034, 0.052, 0.075],
  lich:   [0.052, 0.072, 0.095]
};
var MONSTER_DANGER = {
  goblin: [0.35, 0.50, 0.65],
  orc:    [0.48, 0.62, 0.78],
  mimic:  [0.38, 0.54, 0.70],
  lich:   [0.58, 0.72, 0.88]
};
var SUMMONS = {
  dragon: { name: "ドラゴン",     power: 0.120, danger: 0.92, desc: "炎を吐く上位個体。魔素の満ちた部屋にのみ呼び出せる。" },
  demon:  { name: "悪魔",         power: 0.130, danger: 0.95, desc: "深淵の悪魔。最強の守り手だが代償も最大。" },
  golem:  { name: "魔石ゴーレム", power: 0.115, danger: 0.90, desc: "魔素を宿した岩の巨人。堅牢な壁になる。" }
};
var DECORS = {
  torch: "松明", rock: "岩山", fence: "柵", magic_circle: "魔法陣",
  gate: "門", door: "扉", stairs: "階段", water: "水路", lava: "溶岩", swamp: "毒沼"
};

/* ---------- validateDocument（正本データの健全性確認用に維持） ---------- */
function isPlainObject(v) { return typeof v === "object" && v !== null && !Array.isArray(v); }
function validateDocument(input) {
  var errors = [];
  function push(p, m) { errors.push({ path: p, message: m }); }
  if (!isPlainObject(input)) return { valid: false, errors: [{ path: "$", message: "Document root must be a plain object." }] };
  var core = input.core, nodeIds = {};
  if (!isPlainObject(core)) push("$.core", "Required object 'core' is missing.");
  else {
    if (typeof core.appId !== "string" || !core.appId) push("$.core.appId", "Must be a non-empty string.");
    if (core.coreVersion !== "1.9") push("$.core.coreVersion", "Must equal '1.9'.");
    if (core.domain !== "dungeon_defense" && core.domain !== "workout") push("$.core.domain", "Must be one of: 'workout', 'dungeon_defense'.");
    if (!isPlainObject(core.globals)) push("$.core.globals", "Must be an object.");
  }
  if (!Array.isArray(input.nodes)) push("$.nodes", "Required array 'nodes' is missing.");
  else input.nodes.forEach(function (node, idx) {
    var p = "$.nodes[" + idx + "]";
    if (!isPlainObject(node)) { push(p, "Node entry must be an object."); return; }
    if (typeof node.id !== "string" || !node.id) push(p + ".id", "Must be a non-empty string.");
    else if (nodeIds[node.id]) push(p + ".id", "Duplicate node id '" + node.id + "'.");
    else nodeIds[node.id] = 1;
    if (typeof node.label !== "string") push(p + ".label", "Must be a string.");
    if (!isPlainObject(node.metrics)) push(p + ".metrics", "Must be a numeric record.");
  });
  if (!Array.isArray(input.edges)) push("$.edges", "Required array 'edges' is missing.");
  else input.edges.forEach(function (edge, idx) {
    var p = "$.edges[" + idx + "]";
    if (!isPlainObject(edge)) { push(p, "Edge entry must be an object."); return; }
    if (!nodeIds[edge.from]) push(p + ".from", "Unknown source node '" + String(edge.from) + "'.");
    if (!nodeIds[edge.to]) push(p + ".to", "Unknown target node '" + String(edge.to) + "'.");
  });
  if (!isPlainObject(input.inference)) push("$.inference", "Required object 'inference' is missing.");
  return { valid: errors.length === 0, errors: errors };
}

/* ---------- 部屋生成（正本の骨格を階層数分へ拡張） ---------- */
var FAMILY_CYCLE = ["goblin", "orc", "mimic", "lich"];
var ROOM_NAMES_SINGLE = ["迎撃回廊", "骸骨の間", "結晶洞", "囁きの間", "黒曜石の間", "沈黙の礼拝堂", "骨の橋", "闇の階段室", "崩落坑", "魔素の泉"];
var ROOM_NAMES_SAFE = ["静寂の回廊", "乾いた坑道", "迂回路", "古い抜け道", "石積みの小部屋"];
var ROOM_NAMES_RICH = ["魔素餌場", "濃霧の洞", "結晶の茂み", "魔素溜まり", "毒霧の間"];

function buildRooms(levelIdx) {
  var lv = LEVELS[levelIdx];
  var rooms = [], idx = 0, safeIdx = 0, richIdx = 0, singleIdx = 0;
  for (var f = 1; f <= lv.floors; f++) {
    var count = lv.roomsPerFloor[f - 1];
    var isCoreFloor = f === lv.floors;
    for (var s = 0; s < count; s++) {
      var route = count === 2 ? (s === 0 ? "safe" : "rich") : "single";
      var room = {
        id: "r" + f + "_" + (s + 1),
        floor: f, slot: s, route: route,
        name: "", family: FAMILY_CYCLE[idx % 4], stage: 1,
        summoned: null, trap: null, feed: 0.4, decor: null,
        isCore: isCoreFloor
      };
      if (isCoreFloor) {
        room.name = "深淵中枢"; room.family = "lich"; room.feed = 0.9; room.trap = "frost_rune";
      } else if (route === "safe") {
        room.name = ROOM_NAMES_SAFE[safeIdx++ % ROOM_NAMES_SAFE.length];
        room.feed = 0.25;
      } else if (route === "rich") {
        room.name = ROOM_NAMES_RICH[richIdx++ % ROOM_NAMES_RICH.length];
        room.feed = 0.75; room.trap = "floor_spikes";
      } else {
        room.name = ROOM_NAMES_SINGLE[singleIdx++ % ROOM_NAMES_SINGLE.length];
        room.feed = round4(Math.min(0.7, 0.4 + 0.04 * (f - 1)));
        if (f === 1) room.trap = "dart_wall";
      }
      rooms.push(room); idx++;
    }
  }
  return rooms;
}
function roomLabel(room) { return "B" + room.floor + "F " + room.name; }
function getRoom(state, roomId) {
  for (var i = 0; i < state.rooms.length; i++) if (state.rooms[i].id === roomId) return state.rooms[i];
  return null;
}
function roomsOnFloor(state, floor) { return state.rooms.filter(function (r) { return r.floor === floor; }); }
function coreRoom(state) { return state.rooms[state.rooms.length - 1]; }
function monsterNameOf(room) {
  if (room.summoned) return SUMMONS[room.summoned].name;
  return monsterJa(EVO_CHAINS[room.family][room.stage - 1]);
}
function dangerOf(room) {
  var d = room.summoned ? SUMMONS[room.summoned].danger : MONSTER_DANGER[room.family][room.stage - 1];
  if (room.feed >= BALANCE.densePoisonAt) d += BALANCE.attractionBoost;
  return round4(clamp01(d));
}
function powerOf(room) {
  return room.summoned ? SUMMONS[room.summoned].power : MONSTER_POWER[room.family][room.stage - 1];
}

/* ---------- 学習（知識）: 累積→要約→ローテート、固定長 ---------- */
var OBS_CAP = 24;             // 明細リングバッファ上限（ローテート）
var TRAP_KNOW_CAP = 3;        // 罠知識の要約上限
function freshKnowledge(rooms) {
  var mem = {};
  rooms.forEach(function (r) { mem[r.id] = 0; });
  return {
    trapKnow: { dart_wall: 0, floor_spikes: 0, pitfall_spikes: 0, frost_rune: 0 },
    roomMemory: mem,          // 部屋ごとの危険記憶（固定長ベクトル）
    observations: []          // 直近の明細（上限 OBS_CAP、古いものから落とす）
  };
}
/* エンドレスで退けた累計（通常ステージでは常に0。要約の深化はこの数だけが駆動する） */
function endlessCount(state) { return state.endless ? (state.endlessRepelled || 0) : 0; }
/* 罠知識の要約上限: 通常は TRAP_KNOW_CAP で頭打ち。エンドレスでは回とともに緩やかに上がる */
function trapKnowCap(state) {
  if (!state.endless) return TRAP_KNOW_CAP;
  return Math.min(BALANCE.endlessTrapCapMax,
    TRAP_KNOW_CAP + Math.floor(endlessCount(state) / BALANCE.endlessTrapCapEvery));
}
function knowledgeFactor(state, room) {
  var k = state.knowledge;
  var trapPart = room.trap ? (k.trapKnow[room.trap] || 0) / trapKnowCap(state) : 0;
  var memPart = clamp01(k.roomMemory[room.id] || 0);
  return clamp01(0.5 * trapPart + 0.5 * memPart);
}
/* 波の終わりに観測を要約へ畳む（定期サマリー）
   エンドレスでは、退けた回数に応じて取り込みが強く・忘却が弱くなる（要約の深化）。
   通常ステージでは深化量が0で、従来と完全に同じ計算になる。 */
function summarizeKnowledge(state, waveObs) {
  var k = state.knowledge;
  var n = endlessCount(state);
  var memGain = 0.65 + Math.min(BALANCE.endlessMemGainMax, BALANCE.endlessMemGainPer * n);
  var memDecay = 0.9 + Math.min(BALANCE.endlessMemDecayMax, BALANCE.endlessMemDecayPer * n);
  var cap = trapKnowCap(state);
  var trapsSeen = {};
  waveObs.forEach(function (o) {
    if (o.trap) trapsSeen[o.trap] = 1;
    var old = k.roomMemory[o.roomId] || 0;
    k.roomMemory[o.roomId] = round4(clamp01(0.55 * old + memGain * clamp01(o.damage)));
    k.observations.push(o);
  });
  var knowStep = state.endless ? BALANCE.endlessTrapKnowPace : 1;
  Object.keys(trapsSeen).forEach(function (t) {
    k.trapKnow[t] = round4(Math.min(cap, (k.trapKnow[t] || 0) + knowStep));
  });
  // 通らなかった部屋の記憶は薄れる（エンドレスでは薄れにくくなる）
  var visited = {};
  waveObs.forEach(function (o) { visited[o.roomId] = 1; });
  Object.keys(k.roomMemory).forEach(function (id) {
    if (!visited[id]) k.roomMemory[id] = round4((k.roomMemory[id] || 0) * memDecay);
  });
  // ローテート: 明細は上限を超えた分を古い順に落とす
  while (k.observations.length > OBS_CAP) k.observations.shift();
}

/* ---------- 学習の可視化（v1.2.0、読み出し専用） ----------
   勇者隊が持ち帰った知識を、プレイヤーが読める短い要約へ変換する。
   学習データ（trapKnow／roomMemory）を読むだけで、学習の仕組み自体は変えない。
   内部IDは出さず、部屋は日本語名（B○F ○○）で示す。 */
var ROOM_MEMORY_SHOW_AT = 0.25;   // この値以上の部屋だけ「危険と記憶」として出す
function knowledgeSummary(state) {
  var k = state.knowledge;
  var traps = [];
  Object.keys(TRAP_JA).forEach(function (t) {
    var lv = k.trapKnow[t] || 0;
    if (lv <= 0) return;
    var text = lv >= 3 ? TRAP_JA[t] + "を完全に見破っている（効きが落ちる）"
      : lv >= 2 ? TRAP_JA[t] + "を見破りつつある（効きが鈍い）"
      : TRAP_JA[t] + "の手口を覚え始めた";
    traps.push({ trapId: t, level: lv, label: text });
  });
  var rooms = state.rooms
    .filter(function (r) { return (k.roomMemory[r.id] || 0) >= ROOM_MEMORY_SHOW_AT; })
    .sort(function (a, b) { return (k.roomMemory[b.id] || 0) - (k.roomMemory[a.id] || 0); })
    .slice(0, 3)
    .map(function (r) {
      return { roomId: r.id, memory: round4(k.roomMemory[r.id] || 0),
               label: roomLabel(r) + "を危険と記憶" };
    });
  return { traps: traps, rooms: rooms, empty: traps.length === 0 && rooms.length === 0 };
}

/* ---------- 村への襲撃（v1.2.0、隊の合間の出来事） ----------
   物語の前提（魔物が近隣の村々を襲っている）を仕組みに入れたもの。
   成果（魔素ストック収入）はダンジョンの育ち具合から決定的に算出し、上限を持つ。
   育ち具合 = 進化段階の積み上げ（stage-1 の合計）と召喚個体の数。乱数は使わない。 */
function raidIncome(state) {
  var growth = 0;
  state.rooms.forEach(function (r) {
    growth += (r.stage - 1) * BALANCE.raidPerStage;
    if (r.summoned) growth += BALANCE.raidPerSummon;
  });
  return Math.min(BALANCE.raidCap, growth);
}
/* 襲撃への人間側の反応: 成果が大きいと、最も育った部屋の危険記憶が少し濃くなる。
   戻り値は反応した部屋（なければ null）。学習データへの加筆はこの1点のみ。 */
function raidAlert(state) {
  var best = null;
  state.rooms.forEach(function (r) {
    var score = (r.summoned ? 10 : 0) + r.stage;
    if (!best || score > best.score) best = { room: r, score: score };
  });
  if (!best || best.score <= 1) return null;   // 育った個体がいなければ報告もない
  var k = state.knowledge;
  k.roomMemory[best.room.id] = round4(clamp01((k.roomMemory[best.room.id] || 0) + BALANCE.raidAlertMemory));
  return best.room;
}

/* ---------- 推論（非言語・小型MLP） ----------
   入力6次元: [体力, 危険度, 罠危険度, 進化段階/3, 魔素/1.2, 知識]
   魔素は勇者にとって毒である前提で隠れユニットの意味を見直した。
   知識が増えると罠脅威の見積もりが下がり、回避余力が上がる。
   出力: 突破確率／罠回避／戦闘の有利不利（heroWin）／想定消耗（drain）。
   表示と勇者隊の進路選択の両方に使う（読みと実際の進軍が一致する）。 */
var INFERENCE_WEIGHTS = {
  hidden: [
    [ 2.2, -1.8,  0.0, -0.8,  0.0,  0.0],   // 余力
    [ 0.0,  0.9,  1.6,  0.0,  0.0, -1.2],   // 罠脅威（知識で下がる）
    [ 0.0,  1.1,  0.0,  1.9,  0.0, -0.6],   // 魔物脅威
    [ 0.0,  0.0,  0.0,  0.0,  1.8,  0.0],   // 毒の濃さ
    [ 0.0,  0.8,  0.0,  0.0,  0.0,  0.0],   // 深さと消耗
    [ 0.9,  0.0, -0.9,  0.0,  0.0,  0.8]    // 回避余力（知識で上がる）
  ],
  bias: [0, 0, 0, -0.4, 0.2, 0],
  out: {
    breakthrough: [ 1.5,  0.0, -0.9, -0.6, -0.5,  0.0],
    trapEvade:    [ 0.0, -1.1,  0.0,  0.0,  0.0,  1.3],
    heroWin:      [ 1.4,  0.0, -1.2, -0.5,  0.0,  0.0],
    drain:        [-0.25, 0.22, 0.30, 0.38, 0.10, 0.0]
  },
  outBias: { breakthrough: 0.4, trapEvade: 0.2, heroWin: 0.3, drain: 0.22 }
};
function sigmoid(x) { return 1 / (1 + Math.exp(-x)); }
function inferFeatures(state, room, stamina) {
  var trapD = room.trap ? (TRAP_CATALOG[room.trap] || 0) : 0;
  var stage = room.summoned ? 3 : room.stage;
  return [clamp01(stamina), clamp01(dangerOf(room)), clamp01(trapD),
    clamp01(stage / 3), clamp01(room.feed / 1.2), knowledgeFactor(state, room)];
}
function inferNode(state, room, stamina) {
  if (stamina === undefined) stamina = state.heroStamina;
  var x = inferFeatures(state, room, stamina);
  var h = INFERENCE_WEIGHTS.hidden.map(function (row, i) {
    var sum = INFERENCE_WEIGHTS.bias[i];
    row.forEach(function (w, j) { sum += w * x[j]; });
    return Math.tanh(sum);
  });
  var o = INFERENCE_WEIGHTS.out, b = INFERENCE_WEIGHTS.outBias;
  var lin = function (key) { return b[key] + o[key].reduce(function (acc, w, j) { return acc + w * h[j]; }, 0); };
  return {
    breakthrough: sigmoid(lin("breakthrough")),
    trapEvade: sigmoid(lin("trapEvade")),
    heroWin: sigmoid(lin("heroWin")),
    drain: clamp01(lin("drain"))
  };
}
/* 勇者隊の実力推論: 予想進路の平均危険度を相手取った総合読み */
function inferParty(state) {
  var route = predictRoute(state);
  var rooms = route.map(function (id) { return getRoom(state, id); });
  var avgDanger = rooms.reduce(function (a, r) { return a + dangerOf(r); }, 0) / Math.max(1, rooms.length);
  var avgFeed = rooms.reduce(function (a, r) { return a + r.feed; }, 0) / Math.max(1, rooms.length);
  var pseudo = { id: "_party", floor: 1, slot: 0, route: "single", name: "", family: "orc", stage: 2,
    summoned: null, trap: null, feed: avgFeed, decor: null, isCore: false };
  // 危険度を平均に寄せるため family/stage を固定し、feed だけ実値を使う近似
  var r = inferNode(state, pseudo, 1.0);
  var threat = clamp01(r.heroWin * (1.15 - avgDanger * 0.5));
  return { threat: threat, breakthrough: r.breakthrough, drain: r.drain, avgDanger: round4(avgDanger) };
}
function threatGrade(threat) {
  if (threat >= 0.75) return "甚大";
  if (threat >= 0.55) return "大";
  if (threat >= 0.4) return "中";
  if (threat >= 0.25) return "小";
  return "僅少";
}

/* ---------- ダメージ計算 ---------- */
/* 入室ダメージの内訳（レベル係数適用前）。学習は罠ダメージを減らす。 */
function entryDamageParts(state, room) {
  var k = state.knowledge;
  var poison = room.feed * BALANCE.poisonCoef;
  if (room.feed >= BALANCE.densePoisonAt) poison *= BALANCE.densePoisonMult;
  var trap = 0;
  if (room.trap) {
    var know = k.trapKnow[room.trap] || 0;
    // 軽減率は床つき（通常は知識最大3で 0.4 止まりのため床に触れない。エンドレスの深化専用）
    var factor = Math.max(BALANCE.trapFactorFloor, 1 - BALANCE.learnTrapPerLevel * know);
    trap = TRAP_CATALOG[room.trap] * BALANCE.trapCoef * factor;
  }
  var battle = powerOf(room);
  return {
    base: BALANCE.baseDrain,
    poison: round4(poison),
    trap: round4(trap),
    battle: round4(battle),
    total: round4(BALANCE.baseDrain + poison + trap + battle)
  };
}
function entryDamage(state, room) {
  return round4(entryDamageParts(state, room).total * levelCoef(state.floors));
}

/* ---------- 進路選択（推論＋知識） ----------
   各階で候補部屋を推論の想定消耗＋危険記憶で評価し、最小の部屋を選ぶ。
   天空の眼の表示（突破確率・予想進路）と同じ計算を使う。 */
function routeScore(state, room, stamina) {
  var inf = inferNode(state, room, stamina);
  var mem = clamp01(state.knowledge.roomMemory[room.id] || 0);
  return inf.drain + 0.5 * mem;
}
function chooseRoomOnFloor(state, floor, stamina) {
  var cands = roomsOnFloor(state, floor);
  var best = cands[0], bestScore = routeScore(state, best, stamina);
  for (var i = 1; i < cands.length; i++) {
    var sc = routeScore(state, cands[i], stamina);
    if (sc < bestScore - 1e-12) { best = cands[i]; bestScore = sc; }
  }
  return best;
}
function predictRoute(state) {
  var route = [], stamina = 1.0;
  for (var f = 1; f <= state.floors; f++) {
    var room = chooseRoomOnFloor(state, f, stamina);
    route.push(room.id);
    stamina = clamp01(stamina - entryDamage(state, room));
    if (stamina <= 0) break;
  }
  return route;
}

/* ---------- ゲーム状態 ---------- */
function fmt(v) { return String(round4(v)); }
function log(state, msg) { state.logs.push(msg); if (state.logs.length > 400) state.logs.splice(0, state.logs.length - 400); }

function createGame(levelIdx) {
  if (levelIdx === undefined) levelIdx = 0;
  var lv = LEVELS[levelIdx];
  var rooms = buildRooms(levelIdx);
  var state = {
    appId: "feed_the_dark", version: VERSION,
    levelIdx: levelIdx, floors: lv.floors,
    rooms: rooms,
    stock: lv.stockInit,
    partiesRepelled: 0, partyNo: 1,
    endless: false,           // エンドレスモード突入済みか（v1.3.0）
    endlessRepelled: 0,       // エンドレスで退けた隊の累計（タイトル表示・学習深化の駆動）
    heroStamina: 1.0, heroRoomId: null,
    knowledge: freshKnowledge(rooms),
    decorCells: {},           // マス単位の飾り（v1.1.0、数値不変）"階:列:行" -> decorId
    phase: "prep",            // prep | marching | cleared | gameover | allclear
    undoStack: [],
    logs: []
  };
  log(state, lv.name + "（" + lv.floors + "層）のダンジョン。魔物たちが村を襲い、人間側はコア破壊に勇者隊を送り込んできた。");
  log(state, "整備は手番外。魔素ストック " + state.stock + " で罠と餌場を整え、勇者隊を迎え撃とう。");
  return state;
}

/* ---------- 整備（手番外・魔素ストック制・戻す最大20手） ---------- */
var UNDO_CAP = 20;
function pushUndo(state) {
  state.undoStack.push({ rooms: deepClone(state.rooms), stock: state.stock,
    decorCells: deepClone(state.decorCells || {}) });
  while (state.undoStack.length > UNDO_CAP) state.undoStack.shift();
}
function undo(state) {
  if (state.phase !== "prep" || !state.undoStack.length) return { ok: false, reason: "nothing" };
  var snap = state.undoStack.pop();
  state.rooms = snap.rooms; state.stock = snap.stock;
  state.decorCells = snap.decorCells || {};
  log(state, "整備を1手戻した。魔素ストック " + state.stock + "。");
  return { ok: true };
}
function editGuard(state, room) {
  if (state.phase !== "prep") return { ok: false, reason: "phase" };
  if (!room) return { ok: false, reason: "no_room" };
  return null;
}
function placeTrap(state, roomId, trapId) {
  var room = getRoom(state, roomId);
  var g = editGuard(state, room); if (g) return g;
  if (!TRAP_CATALOG[trapId]) return { ok: false, reason: "no_trap" };
  if (room.trap === trapId) return { ok: false, reason: "same" };
  var cost = BALANCE.trapCost[trapId];
  var refund = room.trap ? Math.floor(BALANCE.trapCost[room.trap] / 2) : 0;
  if (state.stock + refund < cost) return { ok: false, reason: "stock", cost: cost };
  pushUndo(state);
  state.stock += refund - cost;
  room.trap = trapId;
  log(state, roomLabel(room) + " に " + TRAP_JA[trapId] + " を貼った（ストック " + state.stock + "）。");
  return { ok: true, cost: cost - refund };
}
function removeTrap(state, roomId) {
  var room = getRoom(state, roomId);
  var g = editGuard(state, room); if (g) return g;
  if (!room.trap) return { ok: false, reason: "no_trap" };
  pushUndo(state);
  var refund = Math.floor(BALANCE.trapCost[room.trap] / 2);
  log(state, roomLabel(room) + " の " + TRAP_JA[room.trap] + " を外した（ストック +" + refund + "）。");
  room.trap = null; state.stock += refund;
  return { ok: true, refund: refund };
}
function feedRoom(state, roomId) {
  var room = getRoom(state, roomId);
  var g = editGuard(state, room); if (g) return g;
  if (state.stock < 1) return { ok: false, reason: "stock", cost: 1 };
  if (room.feed >= BALANCE.feedCap) return { ok: false, reason: "cap" };
  pushUndo(state);
  state.stock -= 1;
  room.feed = round4(Math.min(BALANCE.feedCap, room.feed + BALANCE.feedPerStock));
  log(state, roomLabel(room) + " に魔素を与えた（魔素 " + fmt(room.feed) + "／" + crystalJa(crystalStageFor(room.feed)) + "）。");
  return { ok: true, cost: 1 };
}
function evolveRoom(state, roomId) {
  var room = getRoom(state, roomId);
  var g = editGuard(state, room); if (g) return g;
  if (room.summoned) return { ok: false, reason: "summoned" };
  if (room.stage >= 3) return { ok: false, reason: "max_stage" };
  if (room.feed < 0.1) return { ok: false, reason: "feed_depleted" };
  if (state.stock < BALANCE.evolveCost) return { ok: false, reason: "stock", cost: BALANCE.evolveCost };
  pushUndo(state);
  var prevName = monsterNameOf(room);
  state.stock -= BALANCE.evolveCost;
  room.stage += 1;
  room.feed = round4(Math.max(0, room.feed - BALANCE.evolveFeedCost));
  log(state, roomLabel(room) + " の " + prevName + " が " + monsterNameOf(room) + " へ進化した（段階" + room.stage + "）。");
  return { ok: true, cost: BALANCE.evolveCost };
}
function summonRoom(state, roomId, summonId) {
  var room = getRoom(state, roomId);
  var g = editGuard(state, room); if (g) return g;
  if (!SUMMONS[summonId]) return { ok: false, reason: "no_summon" };
  if (room.feed < BALANCE.summonFeedAt) return { ok: false, reason: "feed_not_full" };
  if (state.stock < BALANCE.summonCost) return { ok: false, reason: "stock", cost: BALANCE.summonCost };
  pushUndo(state);
  var prevName = monsterNameOf(room);
  state.stock -= BALANCE.summonCost;
  room.summoned = summonId;
  room.feed = BALANCE.summonFeedAfter;
  log(state, roomLabel(room) + " に " + SUMMONS[summonId].name + " を召喚した（" + prevName + " と交代）。");
  return { ok: true, cost: BALANCE.summonCost };
}
function setDecor(state, roomId, decorId) {
  var room = getRoom(state, roomId);
  var g = editGuard(state, room); if (g) return g;
  if (decorId !== null && !DECORS[decorId]) return { ok: false, reason: "no_decor" };
  if (room.decor === decorId) return { ok: false, reason: "same" };
  pushUndo(state);
  room.decor = decorId;
  log(state, roomLabel(room) + (decorId ? " に " + DECORS[decorId] + " を置いた。" : " の飾りを取り除いた。"));
  return { ok: true, cost: 0 };
}
/* ---------- マス単位の飾り（v1.1.0） ----------
   盤面グリッドは DECOR_GRID × DECOR_GRID のマス。飾りは階ごとにマスへ置く箱庭要素で、
   数値には一切影響しない（確定仕様どおり）。座標変換（アイソメトリック）は画面側の責務。 */
var DECOR_GRID = 8;
function decorCellKey(floor, cx, cy) { return floor + ":" + cx + ":" + cy; }
function getDecorCells(state) {
  if (!state.decorCells) state.decorCells = {};   // v1.0.0 セーブには無いので遅延生成
  return state.decorCells;
}
function setDecorCell(state, floor, cx, cy, decorId) {
  if (state.phase !== "prep") return { ok: false, reason: "phase" };
  if (decorId !== null && !DECORS[decorId]) return { ok: false, reason: "no_decor" };
  if (!(cx >= 0 && cx < DECOR_GRID && cy >= 0 && cy < DECOR_GRID)) return { ok: false, reason: "no_cell" };
  var cells = getDecorCells(state);
  var key = decorCellKey(floor, cx, cy);
  if ((cells[key] || null) === decorId) return { ok: false, reason: "same" };
  pushUndo(state);
  if (decorId === null) delete cells[key]; else cells[key] = decorId;
  log(state, "B" + floor + "F の盤面に" + (decorId ? " " + DECORS[decorId] + " を置いた。" : "あった飾りを取り除いた。"));
  return { ok: true, cost: 0 };
}

/* ---------- 進軍フェーズ（手番が進むのはここだけ） ----------
   勇者隊は階ごとに推論＋知識で進路を選び、入室ダメージを受ける。
   体力が尽きれば退けたことになり、コア部屋を生きて抜ければコア破壊。 */
function marchWave(state) {
  if (state.phase !== "prep") return null;
  var coef = levelCoef(state.floors);
  var stamina = 1.0;
  var steps = [], obs = [];
  log(state, "― 第" + state.partyNo + "隊が侵入してきた（体力 1.00）。");
  var outcome = null;
  for (var f = 1; f <= state.floors; f++) {
    var room = chooseRoomOnFloor(state, f, stamina);
    var parts = entryDamageParts(state, room);
    var dmg = round4(parts.total * coef);
    stamina = round4(stamina - dmg);
    var lines = [];
    lines.push("勇者隊が " + roomLabel(room) + " に突入。");
    if (parts.poison > 0) lines.push("魔素の毒（魔素 " + fmt(room.feed) + (room.feed >= BALANCE.densePoisonAt ? "・濃い毒" : "") + "）：体力 -" + fmt(round4(parts.poison * coef)));
    if (room.trap) {
      var know = state.knowledge.trapKnow[room.trap] || 0;
      lines.push("罠 " + TRAP_JA[room.trap] + " 発動" + (know > 0 ? "（学習で手口を見切られ、効きが鈍い）" : "") + "：体力 -" + fmt(round4(parts.trap * coef)));
    }
    lines.push(monsterNameOf(room) + " と戦闘：体力 -" + fmt(round4(parts.battle * coef)));
    lines.push("消耗 -" + fmt(round4(parts.base * coef)) + "／残り体力 " + fmt(Math.max(0, stamina)));
    lines.forEach(function (l) { log(state, l); });
    steps.push({ roomId: room.id, floor: f, parts: parts, damage: dmg, staminaAfter: stamina, lines: lines });
    obs.push({ roomId: room.id, trap: room.trap, feed: room.feed, damage: dmg, party: state.partyNo });
    state.heroRoomId = room.id;
    if (stamina <= 0) { outcome = "repelled"; break; }
    if (room.isCore) { outcome = "coreDestroyed"; break; }
  }
  state.heroStamina = Math.max(0, stamina);
  summarizeKnowledge(state, obs);
  if (outcome === "repelled") {
    state.partiesRepelled += 1;
    if (state.endless) {
      state.endlessRepelled = (state.endlessRepelled || 0) + 1;
      log(state, "第" + state.partyNo + "隊を退けた（エンドレス " + state.endlessRepelled + "隊目）。誰一人帰さなかった。彼らの知識はまた深まった。");
    } else {
      log(state, "第" + state.partyNo + "隊を退けた（" + state.partiesRepelled + "／" + BALANCE.partiesToClear + "隊）。誰一人帰さなかった。");
    }
    /* 村への襲撃（隊の合間）: 成果は育ち具合から決定的に算出し、ストック収入になる。
       成果が大きければ人間側が警戒し、最も育った部屋の危険記憶が少し濃くなる。 */
    var raid = raidIncome(state);
    if (raid > 0) {
      state.stock += raid;
      log(state, "― 魔物たちが近隣の村々を襲撃した。育った魔物たちの働きで、魔素ストック +" + raid + "（襲撃の成果／現在 " + state.stock + "）。");
      if (raid >= BALANCE.raidAlertAt) {
        var alertRoom = raidAlert(state);
        if (alertRoom) log(state, "村の生き残りの報告で人間側が警戒している。" + roomLabel(alertRoom) + " の危険な記憶が濃くなった。");
      }
    } else {
      log(state, "― 魔物たちが近隣の村へ出たが、まだ育った個体がおらず、目立った成果はなかった。");
    }
    /* 人間側の知識の要約（学習の可視化）: 次の隊が何を持って来るかを短く出す */
    var ks = knowledgeSummary(state);
    if (!ks.empty) {
      var kLines = ks.traps.map(function (t) { return t.label; })
        .concat(ks.rooms.map(function (r) { return r.label; }));
      log(state, "人間側の知識: " + kLines.join("／"));
    }
    if (!state.endless && state.partiesRepelled >= BALANCE.partiesToClear) {
      state.phase = state.levelIdx >= LEVELS.length - 1 ? "allclear" : "cleared";
      log(state, "人間側は諦めた。このダンジョンは守り抜かれた。");
    } else {
      state.phase = "prep";
      state.partyNo += 1;
      var refill = LEVELS[state.levelIdx].stockRefill;
      state.stock += refill;
      var decay = state.endless ? BALANCE.endlessFeedDecay : BALANCE.feedDecayPerWave;
      state.rooms.forEach(function (r) { r.feed = round4(Math.max(0, r.feed - decay)); });
      log(state, "魔素ストック +" + refill + "（補充／現在 " + state.stock + "）。魔素は少し薄れた。次の隊は、学んだ知識を持って来る。");
    }
  } else {
    state.phase = "gameover";
    log(state, "コアが破壊された。魔素の発生が止まり、ダンジョンは普通の洞窟に戻って崩落していく。");
  }
  state.undoStack = [];
  return { outcome: outcome, steps: steps, staminaAfter: stamina };
}
function nextStage(state) {
  if (state.phase !== "cleared") return null;
  return createGame(state.levelIdx + 1);
}
/* エンドレスモード（v1.3.0）: 最終ステージ（超上級）をクリアした後、
   同じダンジョンでゴールなく相対し続ける。終わりはコア破壊（崩落）のみ。
   退けた回数は endlessRepelled に累計し、学習の要約はその回数で深まり続ける。 */
function enterEndless(state) {
  if (!state || state.phase !== "allclear" || state.levelIdx < LEVELS.length - 1) return null;
  state.endless = true;
  state.endlessRepelled = state.endlessRepelled || 0;
  state.phase = "prep";
  state.partyNo = BALANCE.partiesToClear + 1;
  state.heroStamina = 1.0;
  state.heroRoomId = null;
  state.undoStack = [];
  log(state, "― 人間側は一度は諦めた。だが、ダンジョンが残る限り、懲りずに勇者隊は送り込まれてくる。エンドレス防衛の始まりだ。回を重ねるごとに、彼らは賢くなっていく。");
  return state;
}
function outcomeLabel(state) {
  if (state.phase === "cleared") return LEVELS[state.levelIdx].name + " クリア";
  if (state.phase === "allclear") return "全ステージ クリア";
  if (state.phase === "gameover") return "崩落 ― コア破壊";
  return "";
}
function outcomeDetail(state) {
  if (state.phase === "cleared")
    return "勇者隊を" + BALANCE.partiesToClear + "隊退け、人間側は諦めました。次のステージ「" + LEVELS[state.levelIdx + 1].name + "（" + LEVELS[state.levelIdx + 1].floors + "層）」が開きます。";
  if (state.phase === "allclear")
    return LEVELS[state.levelIdx].name + LEVELS[state.levelIdx].floors + "層でも勇者隊を" + BALANCE.partiesToClear + "隊退け、人間側は完全に諦めました。モンスター達は生き延びました。このままエンドレスで、ゴールなく守り続けることもできます。";
  if (state.phase === "gameover" && state.endless)
    return "エンドレスで " + (state.endlessRepelled || 0) + " 隊を退け続けましたが、第" + state.partyNo + "隊にコアを破壊されました。学習を深めた勇者隊の前に、ダンジョンは崩落し、モンスターの発生もなくなりました。";
  if (state.phase === "gameover")
    return "第" + state.partyNo + "隊にコアを破壊されました。魔素は止み、ダンジョンは崩落し、モンスターの発生もなくなりました。";
  return "";
}
/* 深度別アラート: 層ごとの最高危険度と魔素枯渇 */
function depthAlerts(state) {
  var out = [];
  for (var f = 1; f <= state.floors; f++) {
    var ns = roomsOnFloor(state, f);
    var maxD = Math.max.apply(null, ns.map(dangerOf));
    var depleted = ns.some(function (r) { return r.feed < 0.1; });
    out.push({ floor: f, maxDanger: maxD, depleted: depleted, label: "B" + f + "F" });
  }
  return out;
}
/* セーブ用に undo を除いた複製 */
function serialize(state) {
  var s = deepClone(state);
  s.undoStack = [];
  return s;
}
function isValidSave(s) {
  // v1.3.0 は v1.0.0／v1.1.0／v1.1.1／v1.2.0 のセーブを引き継ぐ（エンドレス関連の項目は未保存なら未突入として扱う）。旧 v1 形式は引き継がない。
  return !!s && s.appId === "feed_the_dark" && (s.version === VERSION || s.version === "1.2.0" || s.version === "1.1.1" || s.version === "1.1.0" || s.version === "1.0.0") &&
    Array.isArray(s.rooms) && typeof s.levelIdx === "number" && !!LEVELS[s.levelIdx] &&
    !!s.knowledge && typeof s.stock === "number";
}

var api = {
  SAVE_KEY: SAVE_KEY, OLD_SAVE_KEY: OLD_SAVE_KEY, VERSION: VERSION, GAME_DATA: GAME_DATA,
  HERO_ROSTER: HERO_ROSTER, TRAP_CATALOG: TRAP_CATALOG, TRAP_JA: TRAP_JA,
  EVO_CHAINS: EVO_CHAINS, FAMILY_JA: FAMILY_JA, MONSTER_JA: MONSTER_JA, monsterJa: monsterJa,
  LEVELS: LEVELS, BALANCE: BALANCE, SUMMONS: SUMMONS, DECORS: DECORS,
  levelCoef: levelCoef, validateDocument: validateDocument,
  createGame: createGame, nextStage: nextStage, enterEndless: enterEndless, marchWave: marchWave,
  endlessCount: endlessCount, trapKnowCap: trapKnowCap,
  placeTrap: placeTrap, removeTrap: removeTrap, feedRoom: feedRoom,
  evolveRoom: evolveRoom, summonRoom: summonRoom, setDecor: setDecor, undo: undo,
  DECOR_GRID: DECOR_GRID, decorCellKey: decorCellKey, getDecorCells: getDecorCells, setDecorCell: setDecorCell,
  getRoom: getRoom, roomsOnFloor: roomsOnFloor, coreRoom: coreRoom,
  roomLabel: roomLabel, monsterNameOf: monsterNameOf, dangerOf: dangerOf, powerOf: powerOf,
  crystalStageFor: crystalStageFor, crystalJa: crystalJa,
  entryDamageParts: entryDamageParts, entryDamage: entryDamage,
  predictRoute: predictRoute, chooseRoomOnFloor: chooseRoomOnFloor, routeScore: routeScore,
  inferNode: inferNode, inferParty: inferParty, threatGrade: threatGrade,
  knowledgeFactor: knowledgeFactor, knowledgeSummary: knowledgeSummary,
  raidIncome: raidIncome, raidAlert: raidAlert, depthAlerts: depthAlerts,
  outcomeLabel: outcomeLabel, outcomeDetail: outcomeDetail,
  serialize: serialize, isValidSave: isValidSave, deepClone: deepClone
};
if (typeof module !== "undefined" && module.exports) module.exports = api;
global.FeedTheDarkEngine = api;
})(typeof window !== "undefined" ? window : globalThis);
