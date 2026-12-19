'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {
  extractConversationId,
  parseTranscriptContent,
  readTranscriptStats
} = require('../common/transcript-reader.cjs');

test('extractConversationId parses uuid from various url and key formats', () => {
  const uuid = '01ed90cd-c026-4190-bfd8-5bb6444c0719';
  assert.equal(extractConversationId(`/c/${uuid}`), uuid);
  assert.equal(extractConversationId(`/c/${uuid}?section=123`), uuid);
  assert.equal(extractConversationId(`https://127.0.0.1:28256/c/${uuid}#anchor`), uuid);
  assert.equal(extractConversationId(uuid), uuid);
  assert.equal(extractConversationId(''), '');
  assert.equal(extractConversationId('default'), '');
  assert.equal(extractConversationId('/'), '');
  assert.equal(extractConversationId('new'), '');
  assert.equal(extractConversationId('invalid-key'), '');
  assert.equal(extractConversationId(null), '');
  assert.equal(readTranscriptStats('default'), null);
});

test('parseTranscriptContent extracts turns, code characters, images and apiTokens', () => {
  const sampleJsonl = [
    JSON.stringify({
      step_index: 0,
      type: 'USER_INPUT',
      content: '<USER_REQUEST>How do I configure this plugin?</USER_REQUEST>',
      media: [{ mime_type: 'image/png', uri: '/path/to/diagram.png' }]
    }),
    JSON.stringify({
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      content: 'Here is the setup code:\n```javascript\nconst a = 1;\nconsole.log(a);\n```',
      input_tokens: 1200,
      cache_read_tokens: 3400
    }),
    JSON.stringify({
      step_index: 2,
      type: 'USER_INPUT',
      content: 'Can you show me more details?'
    }),
    JSON.stringify({
      step_index: 3,
      type: 'PLANNER_RESPONSE',
      content: 'Sure! All configured properly.',
      input_tokens: 1500,
      cache_read_tokens: 4200
    })
  ].join('\n');

  const parsed = parseTranscriptContent(sampleJsonl);
  assert.ok(parsed);
  assert.equal(parsed.turns, 2);
  assert.equal(parsed.imageCount, 1);
  assert.equal(parsed.imageTokens, 258);
  assert.equal(parsed.apiTokens, 5700); // 1500 + 4200
  assert.ok(parsed.chars > 100);
  assert.ok(parsed.codeChars > 20);
  assert.equal(parsed.blocks.length, 4); // 2 USER_INPUT + 2 PLANNER_RESPONSE
});

test('parseTranscriptContent includes output_tokens, thinking, tool_calls and GENERIC tool outputs', () => {
  const sampleJsonl = [
    JSON.stringify({
      step_index: 0,
      type: 'USER_INPUT',
      content: 'Inspect the project logs'
    }),
    JSON.stringify({
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      input_tokens: 5000,
      cache_read_tokens: 1000,
      output_tokens: 350,
      thinking: 'Analyzing the environment logs...',
      tool_calls: [{ name: 'run_command', args: { CommandLine: 'npm test' } }]
    }),
    JSON.stringify({
      step_index: 2,
      type: 'GENERIC',
      content: 'Test output: 10 passed, 0 failed\n```output\nAll tests green\n```'
    }),
    JSON.stringify({
      step_index: 3,
      type: 'PLANNER_RESPONSE',
      input_tokens: 6500,
      cache_read_tokens: 1000,
      output_tokens: 200,
      content: 'Everything is clean!'
    }),
    JSON.stringify({
      step_index: 4,
      type: 'USER_INPUT',
      content: 'Great, what about disk space?'
    })
  ].join('\n');

  const parsed = parseTranscriptContent(sampleJsonl);
  assert.ok(parsed);
  assert.equal(parsed.turns, 2);
  // Last PLANNER_RESPONSE was step 3: 6500 + 1000 + 200 = 7700
  assert.equal(parsed.apiTokens, 7700);
  // Step 4 is a USER_INPUT after step 3: pendingChars should be > 0
  assert.ok(parsed.pendingChars > 0);
  assert.equal(parsed.pendingTurns, 1);
  assert.ok(parsed.chars > 200);
});

test('readTranscriptStats reads from disk and formats complete state', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-test-brain-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const convId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
  const logsDir = path.join(tmpDir, convId, '.system_generated', 'logs');
  fs.mkdirSync(logsDir, { recursive: true });

  const sampleJsonl = [
    JSON.stringify({
      step_index: 0,
      type: 'USER_INPUT',
      content: 'Hello Antigravity'
    }),
    JSON.stringify({
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      content: 'Hello! How can I help you?',
      input_tokens: 500,
      cache_read_tokens: 1000
    })
  ].join('\n');

  fs.writeFileSync(path.join(logsDir, 'transcript.jsonl'), sampleJsonl, 'utf8');

  const stats = readTranscriptStats(`/c/${convId}`, { brainDir: tmpDir });
  assert.ok(stats);
  assert.equal(stats.conversationId, convId);
  assert.equal(stats.maxTurns, 1);
  assert.equal(stats.apiTokens, 1500);
  assert.ok(stats.maxChars > 30);
  assert.equal(stats.systemTokens, 1500);
  assert.equal(stats.blocks.length, 2);

  // Non-existent conversation returns null
  assert.equal(readTranscriptStats('/c/non-existent-conv-id', { brainDir: tmpDir }), null);
});

test('readTranscriptStats prefers transcript_full.jsonl when available', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-test-brain-full-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const convId = 'f1e2d3c4-b5a6-7890-1234-56789abcdef0';
  const logsDir = path.join(tmpDir, convId, '.system_generated', 'logs');
  fs.mkdirSync(logsDir, { recursive: true });

  const truncatedJsonl = [
    JSON.stringify({
      step_index: 0,
      type: 'USER_INPUT',
      content: 'Short'
    })
  ].join('\n');

  const fullJsonl = [
    JSON.stringify({
      step_index: 0,
      type: 'USER_INPUT',
      content: 'Very long untruncated transcript full content with lots of characters'
    })
  ].join('\n');

  fs.writeFileSync(path.join(logsDir, 'transcript.jsonl'), truncatedJsonl, 'utf8');
  fs.writeFileSync(path.join(logsDir, 'transcript_full.jsonl'), fullJsonl, 'utf8');

  const stats = readTranscriptStats(`/c/${convId}`, { brainDir: tmpDir });
  assert.ok(stats);
  assert.ok(stats.maxChars > 50, 'uses full content rather than truncated content');
});

test('extractConversationId resolves conversation UUID by matching title or prompt in brain directory', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-test-brain-search-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const convId = '98765432-10ab-cdef-1234-567890abcdef';
  const logsDir = path.join(tmpDir, convId, '.system_generated', 'logs');
  fs.mkdirSync(logsDir, { recursive: true });

  const sampleJsonl = [
    JSON.stringify({
      step_index: 0,
      type: 'USER_INPUT',
      content: '<USER_REQUEST>Fix architecture issue in payment gateway</USER_REQUEST>'
    })
  ].join('\n');

  fs.writeFileSync(path.join(logsDir, 'transcript.jsonl'), sampleJsonl, 'utf8');

  // Lookup by 'conv:Fix architecture issue' without knowing the UUID
  const foundId = extractConversationId('conv:Fix architecture issue', { brainDir: tmpDir });
  assert.equal(foundId, convId, 'resolves exact UUID from conversation title or prompt');

  const stats = readTranscriptStats('conv:Fix architecture issue', { brainDir: tmpDir });
  assert.ok(stats, 'readTranscriptStats loads stats successfully through title/prompt query');
  assert.equal(stats.conversationId, convId);
});

test('parseTranscriptContent extracts granular inputTokens, cacheReadTokens, and outputTokens', () => {
  const jsonl = [
    JSON.stringify({
      step_index: 0,
      type: 'USER_INPUT',
      content: 'Run benchmark'
    }),
    JSON.stringify({
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      input_tokens: 3120,
      cache_read_tokens: 15400,
      output_tokens: 450,
      content: 'Benchmark executed successfully.'
    })
  ].join('\n');

  const parsed = parseTranscriptContent(jsonl);
  assert.ok(parsed);
  assert.equal(parsed.inputTokens, 3120);
  assert.equal(parsed.cacheReadTokens, 15400);
  assert.equal(parsed.outputTokens, 450);
  assert.equal(parsed.apiTokens, 18970); // 3120 + 15400 + 450
});

test('parseTranscriptContent accounts for SYSTEM_MESSAGE in characters, code blocks and pending counters', () => {
  const jsonl = [
    JSON.stringify({
      step_index: 0,
      source: 'SYSTEM',
      type: 'SYSTEM_MESSAGE',
      content: 'You are an AI assistant.\n```system_rules\nrule 1: stay accurate\n```'
    }),
    JSON.stringify({
      step_index: 1,
      type: 'USER_INPUT',
      content: 'Hello'
    })
  ].join('\n');

  const parsed = parseTranscriptContent(jsonl);
  assert.ok(parsed);
  assert.ok(parsed.chars > 50);
  assert.ok(parsed.codeChars > 20);
  assert.equal(parsed.blocks.length, 2);
  assert.ok(parsed.blocks[0][0].startsWith('s:step-0'));
  assert.ok(parsed.pendingChars > 50);
});

test('readTranscriptStats exposes granular token breakdown and file mtime from disk', (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ag-test-stats-granular-'));
  t.after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

  const convId = '55555555-4444-3333-2222-111111111111';
  const logsDir = path.join(tmpDir, convId, '.system_generated', 'logs');
  fs.mkdirSync(logsDir, { recursive: true });

  const sampleJsonl = [
    JSON.stringify({
      step_index: 0,
      type: 'USER_INPUT',
      content: 'Compute metrics'
    }),
    JSON.stringify({
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      input_tokens: 2500,
      cache_read_tokens: 12000,
      output_tokens: 300,
      content: 'Done!'
    })
  ].join('\n');

  const fullPath = path.join(logsDir, 'transcript_full.jsonl');
  fs.writeFileSync(fullPath, sampleJsonl, 'utf8');

  const stats = readTranscriptStats(`/c/${convId}`, { brainDir: tmpDir });
  assert.ok(stats);
  assert.equal(stats.apiTokens, 14800);
  assert.equal(stats.inputTokens, 2500);
  assert.equal(stats.cacheReadTokens, 12000);
  assert.equal(stats.outputTokens, 300);
  assert.ok(typeof stats.mtime === 'number' && stats.mtime > 0);
});

test('transcript parsing retains global counters without computing per-turn footprints',()=>{
 const content=[
  {type:'USER_INPUT',content:'First task'},
  {type:'PLANNER_RESPONSE',content:'Answer',input_tokens:1000,cache_read_tokens:5000,output_tokens:200},
  {type:'CHECKPOINT',content:'Compaction marker'},
  {type:'USER_INPUT',content:'Continue'},
  {type:'PLANNER_RESPONSE',content:'Final answer',input_tokens:1500,cache_read_tokens:2000,output_tokens:300}
 ].map(JSON.stringify).join('\n');
 const result=parseTranscriptContent(content);
 assert.equal(result.turns,2);assert.equal(result.apiTokens,3800);assert.equal(result.inputTokens,1500);
 assert.equal(result.cacheReadTokens,2000);assert.equal(result.outputTokens,300);assert.equal(result.turnsList,undefined);
 assert.ok(!JSON.stringify(result).includes('footprint'));
});

test('unchanged transcript files are cached and changed files invalidate their snapshot', (t) => {
  const os = require('node:os');
  const fs = require('node:fs');
  const path = require('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agpa-transcript-cache-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const id = '11111111-2222-3333-4444-555555555555';
  const logs = path.join(dir, id, '.system_generated', 'logs');
  fs.mkdirSync(logs, {recursive:true});
  const file = path.join(logs, 'transcript.jsonl');
  fs.writeFileSync(file, JSON.stringify({type:'USER_INPUT',content:'first question'})+'\n');
  const original = fs.readFileSync;
  let reads = 0;
  const spy = t.mock.method(fs,'readFileSync',function(name,...args){
    if (name === file) reads++;
    return original.call(this,name,...args);
  });
  const first = readTranscriptStats('/c/'+id,{brainDir:dir});
  const again = readTranscriptStats('/c/'+id,{brainDir:dir});
  assert.equal(reads,1);
  assert.equal(first.maxChars,again.maxChars);
  fs.appendFileSync(file,JSON.stringify({type:'USER_INPUT',content:'second longer question'})+'\n');
  const next = readTranscriptStats('/c/'+id,{brainDir:dir});
  assert.equal(reads,2);
  assert.ok(next.maxChars > first.maxChars);
  spy.mock.restore();
});

test('parseTranscriptContent records checkpoints and ignores even steep token drops without a checkpoint', () => {
  const content = [
    { type: 'USER_INPUT', content: 'Turn one prompt' },
    { type: 'PLANNER_RESPONSE', content: 'Initial answer', input_tokens: 1000, cache_read_tokens: 4000, output_tokens: 200 },
    { type: 'USER_INPUT', content: 'Turn two heavy task' },
    { type: 'PLANNER_RESPONSE', content: 'Step 1', input_tokens: 5000, cache_read_tokens: 245000, output_tokens: 800 },
    { type: 'CHECKPOINT', content: '# Resuming from a compaction' },
    { type: 'PLANNER_RESPONSE', content: 'Step 2 after compaction', input_tokens: 18000, cache_read_tokens: 0, output_tokens: 250 },
    { type: 'USER_INPUT', content: 'Turn three minor cache miss' },
    { type: 'PLANNER_RESPONSE', content: 'Normal cache miss drop', input_tokens: 95000, cache_read_tokens: 0, output_tokens: 200 },
    { type: 'PLANNER_RESPONSE', content: 'Normal slight decrease', input_tokens: 76000, cache_read_tokens: 0, output_tokens: 150 },
    { type: 'USER_INPUT', content: 'Turn four follow-up using a different model' },
    { type: 'PLANNER_RESPONSE', content: 'Smaller reported context', input_tokens: 14000, cache_read_tokens: 0, output_tokens: 150 }
  ].map(JSON.stringify).join('\n');

  const parsed = parseTranscriptContent(content);
  assert.equal(parsed.turns, 4);
  assert.equal(parsed.turnsList, undefined);
  assert.ok(!JSON.stringify(parsed).includes('footprint'));
  assert.equal(parsed.compactions.length, 1);
  assert.deepEqual(parsed.compactions[0], {
    turn: 2,
    count: 1,
    promptKey: 'turn two heavy task',
    nextPromptKey: 'turn three minor cache miss',
    responseTail: 'step 2 after compaction'
  });
  assert.equal(parsed.apiTokens, 14150);
});

test('a manual checkpoint without a subsequent response keeps the last measured total', () => {
  const summary = '# Resuming from a compaction\n' + 'a'.repeat(4000);
  const content = [
    { type: 'USER_INPUT', content: 'Explain OBS setup' },
    { type: 'PLANNER_RESPONSE', content: 'Long explanation', input_tokens: 3000, cache_read_tokens: 29000, output_tokens: 1151 },
    { type: 'USER_INPUT', content: '<USER_REQUEST> /compact </USER_REQUEST>' },
    { type: 'CHECKPOINT', content: summary }
  ].map(JSON.stringify).join('\n');

  const parsed = parseTranscriptContent(content);
  assert.equal(parsed.turns, 2);
  assert.equal(parsed.compactions.length, 1);
  assert.equal(parsed.compactions[0].turn, 2);
  assert.equal(parsed.compactions[0].promptKey, '/compact');
  assert.equal(parsed.apiTokens, 33151);

  const continued = parseTranscriptContent(content + '\n' + [
    { type: 'USER_INPUT', content: 'Follow-up question' },
    { type: 'PLANNER_RESPONSE', content: 'Different turn', input_tokens: 17000, output_tokens: 200 }
  ].map(JSON.stringify).join('\n'));
  assert.equal(continued.apiTokens, 17200);
});

test('parseTranscriptContent keeps apiTokens at 0 on CHECKPOINT for legacy no-telemetry transcripts', () => {
  const content = [
    { type: 'USER_INPUT', content: 'Legacy turn one' },
    { type: 'PLANNER_RESPONSE', content: 'Legacy response without token fields' },
    { type: 'CHECKPOINT', content: '# Resuming from a compaction\n' + 'x'.repeat(4000) },
    { type: 'PLANNER_RESPONSE', content: 'Continued legacy response without token fields' }
  ].map(JSON.stringify).join('\n');

  const parsed = parseTranscriptContent(content);
  assert.equal(parsed.turns, 1);
  assert.equal(parsed.apiTokens, 0);
  assert.equal(parsed.inputTokens, 0);
  assert.equal(parsed.compactions.length, 1);
  assert.equal(parsed.compactions[0].turn, 1);
});

test('parseTranscriptContent aggregates multiple checkpoints on the same turn without changing the latest total', () => {
  const content = [
    { type: 'USER_INPUT', content: 'Long multi-compaction turn' },
    { type: 'PLANNER_RESPONSE', content: 'Before first compaction', input_tokens: 10000, cache_read_tokens: 210000, output_tokens: 500 },
    { type: 'CHECKPOINT', content: 'First checkpoint summary' },
    { type: 'PLANNER_RESPONSE', content: 'After first compaction', input_tokens: 20000, cache_read_tokens: 0, output_tokens: 300 },
    { type: 'PLANNER_RESPONSE', content: 'Before second compaction', input_tokens: 5000, cache_read_tokens: 185000, output_tokens: 400 },
    { type: 'CHECKPOINT', content: 'Second checkpoint summary' },
    { type: 'PLANNER_RESPONSE', content: 'After second compaction', input_tokens: 15000, cache_read_tokens: 0, output_tokens: 200 }
  ].map(JSON.stringify).join('\n');

  const parsed = parseTranscriptContent(content);
  assert.equal(parsed.turns, 1);
  assert.equal(parsed.compactions.length, 1);
  assert.equal(parsed.compactions[0].turn, 1);
  assert.equal(parsed.compactions[0].count, 2);
  assert.equal(parsed.apiTokens, 15200);
});

test('parseTranscriptContent ignores turn 0 checkpoints emitted before any USER_INPUT', () => {
  const content = [
    { type: 'SYSTEM_MESSAGE', content: 'Headless subagent startup' },
    { type: 'PLANNER_RESPONSE', content: 'Bootstrap step', input_tokens: 5000, cache_read_tokens: 10000, output_tokens: 100 },
    { type: 'CHECKPOINT', content: 'Subagent checkpoint before any user turn' },
    { type: 'PLANNER_RESPONSE', content: 'Post checkpoint step', input_tokens: 3000, cache_read_tokens: 0, output_tokens: 100 }
  ].map(JSON.stringify).join('\n');

  const parsed = parseTranscriptContent(content);
  assert.equal(parsed.turns, 0);
  assert.equal(parsed.compactions.length, 0);
});

test('reused prompts do not anchor a compaction marker to the wrong response', () => {
  const content = [
    {type: 'USER_INPUT', content: 'Continue'},
    {type: 'CHECKPOINT', content: 'Compaction summary'},
    {type: 'USER_INPUT', content: 'Continue'},
  ].map(JSON.stringify).join('\n');

  const parsed = parseTranscriptContent(content);
  assert.equal(parsed.compactions[0].turn, 1);
  assert.equal(parsed.compactions[0].promptKey, '');
  assert.equal(parsed.compactions[0].nextPromptKey, '');
});

test('parseTranscriptContent strips Markdown link URLs from responseTail', () => {
  const content = [
    { type: 'USER_INPUT', content: 'Update walkthrough' },
    { type: 'PLANNER_RESPONSE', content: 'Working', input_tokens: 5000, cache_read_tokens: 120000, output_tokens: 200 },
    { type: 'CHECKPOINT', content: 'Compaction summary' },
    {
      type: 'PLANNER_RESPONSE',
      content: 'Finished updating [walkthrough.md](file:///C:/Users/max/.gemini/antigravity/brain/35d0d0d2-1234-44fa-bcf2-89378ed53fd2/walkthrough.md).',
      input_tokens: 12000,
      cache_read_tokens: 0,
      output_tokens: 150
    }
  ].map(JSON.stringify).join('\n');

  const parsed = parseTranscriptContent(content);
  assert.equal(parsed.compactions.length, 1);
  assert.equal(parsed.compactions[0].responseTail, 'finished updating walkthrough.md.');
  assert.ok(!parsed.compactions[0].responseTail.includes('file://'));
  assert.ok(!parsed.compactions[0].responseTail.includes('35d0d0d2'));
});

test('readTranscriptStats resolves per-step real routed models from conversations/<id>.db gen_metadata', () => {
  const { DatabaseSync } = require('node:sqlite');
  const { decodeGenMetadataRoutedModel } = require('../common/transcript-reader.cjs');
  const encodeVarint = (num) => {
    const out = [];
    let v = BigInt(num);
    while (v >= 0x80n) {
      out.push(Number((v & 0x7fn) | 0x80n));
      v >>= 7n;
    }
    out.push(Number(v));
    return Buffer.from(out);
  };
  const encodeLenField = (fieldNum, payload) =>
    Buffer.concat([encodeVarint((fieldNum << 3) | 2), encodeVarint(payload.length), payload]);
  const encodeGenMetadataBlob = (steps, routedModel) => {
    const packedSteps = Buffer.concat(steps.map(encodeVarint));
    const chatModel = encodeLenField(19, Buffer.from(routedModel, 'utf8'));
    return Buffer.concat([encodeLenField(2, packedSteps), encodeLenField(1, chatModel)]);
  };

  const blob1 = encodeGenMetadataBlob([10, 11], 'gemini-4-neon');
  const blob2 = encodeGenMetadataBlob([12, 13], 'gemini-4-neon-r');
  assert.deepEqual(decodeGenMetadataRoutedModel(blob2), {
    steps: [12, 13],
    routedModel: 'gemini-4-neon-r',
  });

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agpa-routed-model-'));
  const convId = '11111111-2222-4333-8444-555555555555';
  const brainDir = path.join(tmpRoot, 'brain');
  const convDir = path.join(tmpRoot, 'conversations');
  const logsDir = path.join(brainDir, convId, '.system_generated', 'logs');
  fs.mkdirSync(logsDir, { recursive: true });
  fs.mkdirSync(convDir, { recursive: true });

  const db = new DatabaseSync(path.join(convDir, `${convId}.db`));
  db.exec('CREATE TABLE gen_metadata (idx integer PRIMARY KEY, data blob)');
  const insert = db.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)');
  insert.run(1, blob1);
  insert.run(2, blob2);
  db.close();

  const lines = [
    { step_index: 9, type: 'USER_INPUT', created_at: '2026-12-08T00:00:00Z', content: 'hi' },
    { step_index: 10, type: 'PLANNER_RESPONSE', created_at: '2026-12-08T00:00:01Z', model: 'gemini-4-neon-high', input_tokens: 1000, cache_read_tokens: 9000, output_tokens: 400, content: 'a' },
    { step_index: 11, type: 'GENERIC', created_at: '2026-12-08T00:00:05Z', content: 'tool' },
    { step_index: 12, type: 'USER_INPUT', created_at: '2026-12-08T00:00:05Z', content: 'next turn' },
    { step_index: 13, type: 'PLANNER_RESPONSE', created_at: '2026-12-08T00:00:06Z', model: 'gemini-4-neon-high', input_tokens: 1200, cache_read_tokens: 9200, output_tokens: 600, content: 'b' },
    { step_index: 14, type: 'GENERIC', created_at: '2026-12-08T00:00:11Z', content: 'done' },
  ].map(JSON.stringify).join('\n');
  fs.writeFileSync(path.join(logsDir, 'transcript.jsonl'), lines, 'utf8');

  try {
    const stats = readTranscriptStats(`/c/${convId}`, { brainDir });
    assert.equal(stats.throughputSeries.length, 2);
    assert.equal(stats.throughputSeries[0].turn, 1);
    assert.equal(stats.throughputSeries[0].model, 'gemini-4-neon');
    assert.equal(stats.throughputSeries[0].routedModel, 'gemini-4-neon');
    assert.equal(stats.throughputSeries[0].requestedModel, 'gemini-4-neon-high');
    assert.equal(stats.throughputSeries[1].turn, 2);
    assert.equal(stats.throughputSeries[1].model, 'gemini-4-neon-r');
    assert.equal(stats.throughputSeries[1].routedModel, 'gemini-4-neon-r');
    assert.equal(stats.throughputSeries[1].requestedModel, 'gemini-4-neon-high');
    assert.equal(stats.turnThroughputSeries.length, 2);
    assert.equal(stats.turnThroughputSeries[0].turn, 1);
    assert.equal(stats.turnThroughputSeries[0].routedModel, 'gemini-4-neon');
    assert.equal(stats.turnThroughputSeries[1].turn, 2);
    assert.equal(stats.turnThroughputSeries[1].routedModel, 'gemini-4-neon-r');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('parseTranscriptContent keeps all historical turns in turnThroughputSeries without 40-item truncation', () => {
  const entries = [];
  let t = Date.parse('2026-12-08T00:00:00Z');
  for (let turn = 1; turn <= 55; turn++) {
    entries.push({ step_index: turn * 3, type: 'USER_INPUT', created_at: new Date(t).toISOString(), content: `q${turn}` });
    t += 1000;
    entries.push({ step_index: turn * 3 + 1, type: 'PLANNER_RESPONSE', created_at: new Date(t).toISOString(), model: 'gemini-4-neon-high', input_tokens: 1000, cache_read_tokens: 0, output_tokens: 200, content: `a${turn}` });
    t += 4000;
    entries.push({ step_index: turn * 3 + 2, type: 'GENERIC', created_at: new Date(t).toISOString(), content: 'ok' });
    t += 1000;
  }
  const parsed = parseTranscriptContent(entries.map(JSON.stringify).join('\n'));
  assert.equal(parsed.turns, 55);
  assert.equal(parsed.turnThroughputSeries.length, 55);
  assert.equal(parsed.turnThroughputSeries[0].turn, 1);
  assert.equal(parsed.turnThroughputSeries[54].turn, 55);
});

test('readTranscriptStats computes speed for pure-text and final-reply turns using gen_metadata streaming_duration & ttft', () => {
  const { DatabaseSync } = require('node:sqlite');
  const { decodeGenMetadataStepInfo } = require('../common/transcript-reader.cjs');
  const encodeVarint = (num) => {
    const out = [];
    let v = BigInt(num);
    while (v >= 0x80n) {
      out.push(Number((v & 0x7fn) | 0x80n));
      v >>= 7n;
    }
    out.push(Number(v));
    return Buffer.from(out);
  };
  const encodeVarintField = (fieldNum, val) =>
    Buffer.concat([encodeVarint((fieldNum << 3) | 0), encodeVarint(val)]);
  const encodeLenField = (fieldNum, payload) =>
    Buffer.concat([encodeVarint((fieldNum << 3) | 2), encodeVarint(payload.length), payload]);
  const encodeDuration = (ms) => {
    const seconds = Math.floor(ms / 1000);
    const nanos = Math.round((ms % 1000) * 1e6);
    const parts = [];
    if (seconds > 0) parts.push(encodeVarintField(1, seconds));
    if (nanos > 0) parts.push(encodeVarintField(2, nanos));
    return Buffer.concat(parts);
  };
  const encodeGenMetadataBlob = (steps, { routedModel = '', ttftMs = 0, streamingDurationMs = 0 }) => {
    const packedSteps = Buffer.concat(steps.map(encodeVarint));
    const chatParts = [];
    if (ttftMs > 0) chatParts.push(encodeLenField(11, encodeDuration(ttftMs)));
    if (streamingDurationMs > 0) chatParts.push(encodeLenField(12, encodeDuration(streamingDurationMs)));
    if (routedModel) chatParts.push(encodeLenField(19, Buffer.from(routedModel, 'utf8')));
    return Buffer.concat([
      encodeLenField(2, packedSteps),
      encodeLenField(1, Buffer.concat(chatParts)),
    ]);
  };

  // Turn 1: pure text, 400 output tokens, TTFT 1.5s, streaming 5.0s -> 80.0 tok/s (even though user replies 15 min later)
  const blob1 = encodeGenMetadataBlob([1], { routedModel: 'gemini-4-neon', ttftMs: 1500, streamingDurationMs: 5000 });
  // Turn 2: final reply at EOF, 600 output tokens, TTFT 1.2s, streaming 4.0s -> 150.0 tok/s
  const blob2 = encodeGenMetadataBlob([3], { routedModel: 'gemini-4-neon-r', ttftMs: 1200, streamingDurationMs: 4000 });

  assert.deepEqual(decodeGenMetadataStepInfo(blob2), {
    steps: [3],
    routedModel: 'gemini-4-neon-r',
    ttftMs: 1200,
    streamingDurationMs: 4000,
  });

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agpa-pure-text-speed-'));
  const convId = '22222222-3333-4444-8555-666666666666';
  const brainDir = path.join(tmpRoot, 'brain');
  const convDir = path.join(tmpRoot, 'conversations');
  const logsDir = path.join(brainDir, convId, '.system_generated', 'logs');
  fs.mkdirSync(logsDir, { recursive: true });
  fs.mkdirSync(convDir, { recursive: true });

  const db = new DatabaseSync(path.join(convDir, `${convId}.db`));
  db.exec('CREATE TABLE gen_metadata (idx integer PRIMARY KEY, data blob)');
  const insert = db.prepare('INSERT INTO gen_metadata (idx, data) VALUES (?, ?)');
  insert.run(1, blob1);
  insert.run(2, blob2);
  db.close();

  const lines = [
    { step_index: 0, type: 'USER_INPUT', created_at: '2026-12-08T00:00:00Z', content: 'question 1' },
    { step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-08T00:00:01Z', model: 'gemini-4-neon-high', input_tokens: 20000, cache_read_tokens: 0, output_tokens: 400, content: 'answer 1' },
    // 15 minutes user reading gap before Turn 2; Turn 2 ends at EOF with no following tool step
    { step_index: 2, type: 'USER_INPUT', created_at: '2026-12-08T00:15:01Z', content: 'question 2' },
    { step_index: 3, type: 'PLANNER_RESPONSE', created_at: '2026-12-08T00:15:02Z', model: 'gemini-4-neon-high', input_tokens: 24500, cache_read_tokens: 0, output_tokens: 600, content: 'answer 2' },
  ].map(JSON.stringify).join('\n');
  fs.writeFileSync(path.join(logsDir, 'transcript.jsonl'), lines, 'utf8');

  try {
    const stats = readTranscriptStats(`/c/${convId}`, { brainDir });
    assert.equal(stats.maxTurns, 2);
    assert.equal(stats.steps, 2);
    assert.equal(stats.throughputSeries.length, 2);
    assert.equal(stats.throughputSeries[0].tokPerSec, 80);
    assert.equal(stats.throughputSeries[1].tokPerSec, 150);
    assert.equal(stats.turnThroughputSeries.length, 2);
    assert.equal(stats.turnThroughputSeries[0].tokPerSec, 80);
    assert.equal(stats.turnThroughputSeries[1].tokPerSec, 150);
    assert.equal(stats.avgTokPerSec, 115);
    assert.equal(stats.peakTokPerSec, 150);
    assert.equal(stats.latestTokPerSec, 150);
    assert.equal(stats.modelDurationMs, 6500 + 5200);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('parseTranscriptContent handles single-chunk ttft fallback, burst-after-thinking fallback, and ignores USER_INPUT reading gaps', () => {
  const genMetaByStep = new Map([
    [1, { routedModel: 'gemini-4-neon', ttftMs: 1210, streamingDurationMs: 40 }],
    [3, { routedModel: 'gemini-4-neon', ttftMs: 7740, streamingDurationMs: 260 }],
  ]);
  const lines = [
    { step_index: 0, type: 'USER_INPUT', created_at: '2026-12-08T00:00:00Z', content: 'short' },
    { step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-08T00:00:01Z', model: 'gemini-4-neon-high', input_tokens: 1000, output_tokens: 100, content: 'ok' },
    { step_index: 2, type: 'USER_INPUT', created_at: '2026-12-08T00:02:00Z', content: 'think' },
    { step_index: 3, type: 'PLANNER_RESPONSE', created_at: '2026-12-08T00:02:01Z', model: 'gemini-4-neon-high', input_tokens: 2000, output_tokens: 800, content: 'burst' },
    // Step 5 has no gen_metadata and is followed by USER_INPUT after 2 minutes: must not fake 1.7 tok/s
    { step_index: 4, type: 'USER_INPUT', created_at: '2026-12-08T00:04:00Z', content: 'no meta' },
    { step_index: 5, type: 'PLANNER_RESPONSE', created_at: '2026-12-08T00:04:01Z', model: 'gemini-4-neon-high', input_tokens: 2000, output_tokens: 200, content: 'plain' },
    { step_index: 6, type: 'USER_INPUT', created_at: '2026-12-08T00:06:01Z', content: 'next' },
  ].map(JSON.stringify).join('\n');

  const parsed = parseTranscriptContent(lines, { genMetaByStep });
  assert.equal(parsed.throughputSeries.length, 2);
  // Step 1: streamMs=40 < 250 -> falls back to totalMs=1250 -> 100/1.25 = 80 tok/s
  assert.equal(parsed.throughputSeries[0].tokPerSec, 80);
  // Step 3: streamSpeed=800/0.26=3076 > 2000 -> falls back to totalMs=8000 -> 800/8 = 100 tok/s
  assert.equal(parsed.throughputSeries[1].tokPerSec, 100);
});

test('parseTranscriptContent computes per-turn end-to-end duration, model/tool breakdown, and long-wait detection', () => {
  const genMetaByStep = new Map([
    [1, { routedModel: 'gemini-4-neon', ttftMs: 1200, streamingDurationMs: 2600 }],
    [3, { routedModel: 'gemini-4-neon', ttftMs: 1500, streamingDurationMs: 4500 }],
    [5, { routedModel: 'gemini-4-neon', ttftMs: 1000, streamingDurationMs: 5000 }],
    [7, { routedModel: 'gemini-4-neon', ttftMs: 1000, streamingDurationMs: 3000 }],
    [9, { routedModel: 'gemini-4-neon', ttftMs: 1000, streamingDurationMs: 3000 }],
  ]);
  const lines = [
    // Turn 1: single-step turn (USER_INPUT and PLANNER_RESPONSE share timestamp; exact duration comes from gen_metadata = 3800ms)
    { step_index: 0, type: 'USER_INPUT', created_at: '2026-12-13T05:00:00Z', content: 'ping' },
    { step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-13T05:00:00Z', model: 'gemini-4-neon', input_tokens: 500, output_tokens: 120, content: 'pong' },
    // Turn 2: multi-step agent turn (6s model + 14s tool + 6s final model = 26s total)
    { step_index: 2, type: 'USER_INPUT', created_at: '2026-12-13T05:01:00Z', content: 'run tests' },
    { step_index: 3, type: 'PLANNER_RESPONSE', created_at: '2026-12-13T05:01:00Z', model: 'gemini-4-neon', input_tokens: 1000, output_tokens: 200, tool_calls: [{ name: 'run_command' }] },
    { step_index: 4, type: 'GENERIC', created_at: '2026-12-13T05:01:06Z', content: 'ok' },
    { step_index: 5, type: 'PLANNER_RESPONSE', created_at: '2026-12-13T05:01:20Z', model: 'gemini-4-neon', input_tokens: 1500, output_tokens: 300, content: 'all passed' },
    // Turn 3: turn with 120s human approval pause before final step
    { step_index: 6, type: 'USER_INPUT', created_at: '2026-12-13T05:05:00Z', content: 'deploy' },
    { step_index: 7, type: 'PLANNER_RESPONSE', created_at: '2026-12-13T05:05:00Z', model: 'gemini-4-neon', input_tokens: 1500, output_tokens: 100, tool_calls: [{ name: 'ask_permission' }] },
    { step_index: 8, type: 'SYSTEM_MESSAGE', created_at: '2026-12-13T05:07:04Z', content: 'approved' },
    { step_index: 9, type: 'PLANNER_RESPONSE', created_at: '2026-12-13T05:07:04Z', model: 'gemini-4-neon', input_tokens: 1600, output_tokens: 100, content: 'deployed' },
  ].map(JSON.stringify).join('\n');

  const parsed = parseTranscriptContent(lines, { genMetaByStep });
  assert.equal(parsed.turnDurations.length, 3);
  assert.deepEqual(parsed.turnDurations[0], {
    turn: 1,
    totalMs: 3800,
    modelMs: 3800,
    toolMs: 0,
    waitMs: 0,
    steps: 1,
  });
  assert.deepEqual(parsed.turnDurations[1], {
    turn: 2,
    totalMs: 26000,
    modelMs: 12000,
    toolMs: 14000,
    waitMs: 0,
    steps: 2,
  });
  assert.equal(parsed.turnDurations[2].turn, 3);
  assert.equal(parsed.turnDurations[2].totalMs, 128000);
  assert.equal(parsed.turnDurations[2].modelMs, 8000);
  assert.equal(parsed.turnDurations[2].waitMs, 120000);
  assert.equal(parsed.turnDurations[2].steps, 2);
});

test('readTranscriptStats falls back to compact transcript.jsonl when transcript_full.jsonl exceeds 32 MB', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'agpa-tr-large-'));
  const brainDir = path.join(tmpRoot, 'brain');
  const convId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
  const logsDir = path.join(brainDir, convId, '.system_generated', 'logs');
  fs.mkdirSync(logsDir, { recursive: true });

  try {
    // Sparse 35 MB transcript_full.jsonl (exceeds 32 MB threshold)
    const fullPath = path.join(logsDir, 'transcript_full.jsonl');
    fs.writeFileSync(fullPath, '');
    fs.truncateSync(fullPath, 35 * 1024 * 1024);

    // Compact transcript.jsonl with valid speed & usage metadata
    const lines = [
      { step_index: 0, type: 'USER_INPUT', created_at: '2026-12-17T00:00:00Z', content: 'long session test' },
      { step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-17T00:00:01Z', model: 'gemini-4-neon-high', input_tokens: 30000, cache_read_tokens: 10000, output_tokens: 400, content: 'done' },
      { step_index: 2, type: 'GENERIC', created_at: '2026-12-17T00:00:05Z', content: 'ok' },
    ].map(JSON.stringify).join('\n');
    fs.writeFileSync(path.join(logsDir, 'transcript.jsonl'), lines, 'utf8');

    const stats = readTranscriptStats(`/c/${convId}`, { brainDir });
    assert.ok(stats, 'must fall back to compact transcript.jsonl instead of returning null');
    assert.equal(stats.steps, 1);
    assert.equal(stats.apiTokens, 40400);
    assert.equal(stats.latestTokPerSec, 100);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
