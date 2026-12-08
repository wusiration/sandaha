const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');

function createElement() {
  const classes = new Set();
  const children = new Proxy([], {
    get(target, property) {
      if (typeof property === 'symbol') return target[property];
      if (/^[0-9]+$/.test(property) && !target[property]) target[property] = createElement();
      return target[property];
    },
  });
  const element = {
    children,
    style: { setProperty() {} },
    classList: {
      add(...names) { names.forEach(name => classes.add(name)); },
      remove(...names) { names.forEach(name => classes.delete(name)); },
      toggle(name, force) {
        const enabled = force === undefined ? !classes.has(name) : force;
        if (enabled) classes.add(name); else classes.delete(name);
        return enabled;
      },
      contains(name) { return classes.has(name); },
    },
    appendChild(child) { children.push(child); return child; },
    prepend(child) { children.unshift(child); return child; },
    querySelector() { return createElement(); },
    querySelectorAll() { return []; },
    setAttribute() {},
    addEventListener() {},
    get lastElementChild() { return children[children.length - 1] || null; },
  };
  let html = '';
  Object.defineProperty(element, 'innerHTML', {
    get() { return html; },
    set(value) { html = value; children.length = 0; },
  });
  return element;
}

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

function extractScripts(html) {
  return [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1]).join('\n');
}

function createGame(source, seed) {
  const elements = new Map();
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, createElement());
      return elements.get(id);
    },
    createElement() { return createElement(); },
    querySelectorAll() { return []; },
    addEventListener() {},
  };
  const math = Object.create(Math);
  math.random = seededRandom(seed);
  const sandbox = {
    console: { log() {}, warn() {}, error() {} },
    document,
    location: { search: '' },
    navigator: {},
    Math: math,
    setTimeout() { return 0; },
    clearTimeout() {},
    setInterval() { return 0; },
    clearInterval() {},
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  const testApi = `
    sleep = () => Promise.resolve();
    globalThis.__test = {
      reset() {
        state = initState();
        state.difficulty = 'hard';
        state.startBidder = 0;
        state.turn = 0;
        replayEvents = [];
        deal();
      },
      getState: () => state,
      getReplayEvents: () => replayEvents,
      aiBid,
      aiExchangeAndTrump,
      aiTurn,
      aiLead
    };
  `;
  vm.runInContext(extractScripts(source) + testApi, sandbox);
  return sandbox.__test;
}

async function runGame(source, seed) {
  const api = createGame(source, seed);
  api.reset();
  let actions = 0;
  while (api.getState().phase !== 'finished' && actions < 240) {
    const state = api.getState();
    if (state.phase === 'bidding') {
      api.aiBid(state.turn);
    } else if (state.phase === 'exchange') {
      api.aiExchangeAndTrump();
    } else if (state.phase === 'play') {
      if (state.currentTrick.length === 0) await api.aiLead(state.turn);
      else await api.aiTurn(state.turn);
    } else {
      throw new Error(`Unexpected phase ${state.phase}`);
    }
    actions++;
  }
  const state = api.getState();
  assert.strictEqual(state.phase, 'finished', `Seed ${seed} did not finish`);
  assert.ok(Number.isFinite(state.defenderPoints), `Seed ${seed} produced invalid points`);
  return {
    score: state.defenderPoints,
    bid: state.bid,
    dealerWin: state.defenderPoints < state.bid,
    actions,
    adviceCount: api.getReplayEvents().filter(event => event.advice).length,
  };
}

async function runSuite(source, seeds) {
  const started = performance.now();
  const games = [];
  for (const seed of seeds) games.push(await runGame(source, seed));
  const dealerWins = games.filter(game => game.dealerWin).length;
  return {
    games,
    dealerWins,
    averageScore: games.reduce((sum, game) => sum + game.score, 0) / games.length,
    averageActions: games.reduce((sum, game) => sum + game.actions, 0) / games.length,
    adviceCount: games.reduce((sum, game) => sum + game.adviceCount, 0),
    duration: performance.now() - started,
  };
}

(async () => {
  const seeds = Array.from({ length: 64 }, (_, index) => 1000 + index * 17);
  const baselineSource = execFileSync('git', ['show', 'HEAD:index.html'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  const currentSource = fs.readFileSync('index.html', 'utf8');
  const baseline = await runSuite(baselineSource, seeds);
  const current = await runSuite(currentSource, seeds);
  const format = result => `庄家胜 ${result.dealerWins}/${seeds.length}，闲家均分 ${result.averageScore.toFixed(1)}，均动作 ${result.averageActions.toFixed(1)}，耗时 ${result.duration.toFixed(0)}ms`;
  console.log(`基线：${format(baseline)}`);
  console.log(`优化：${format(current)}`);
  console.log(`复盘 AI 分析记录：${current.adviceCount} 条`);
  assert.ok(current.adviceCount > 0, 'Replay advice should be recorded');
  assert.ok(current.averageScore >= baseline.averageScore - 3, `Average defender score regressed by more than 3 points: ${baseline.averageScore} -> ${current.averageScore}`);
  console.log('AI regression checks passed');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
