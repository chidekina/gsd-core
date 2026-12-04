/**
 * Context meter of hooks/gsd-statusline.js with CLAUDE_CODE_AUTO_COMPACT_WINDOW set.
 *
 * Measured 2026-12-04 (Claude Code 2.1.337, window 400000): 252k tokens used ->
 * remaining_percentage 36, i.e. the percentage is already relative to the compact
 * window. The meter used to subtract a 60% buffer derived from an absent
 * total_tokens (1M fallback) a second time and pinned at 100% at ~64% real use.
 */

'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const HOOK = path.join(__dirname, '..', 'hooks', 'gsd-statusline.js');
const SPAWN_TIMEOUT_MS = 4000;

function meter(remaining, extraCtx, env) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gsd-ctx-meter-'));
  const sid = `ctx-meter-${process.pid}-${Date.now()}`;
  const cleanEnv = { ...process.env, CLAUDE_CONFIG_DIR: path.join(tmp, 'cfg') };
  delete cleanEnv.CLAUDE_CODE_AUTO_COMPACT_WINDOW;
  delete cleanEnv.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE;
  try {
    const input = JSON.stringify({
      session_id: sid,
      workspace: { current_dir: tmp },
      model: { display_name: 'm' },
      context_window: { remaining_percentage: remaining, ...extraCtx },
    });
    const r = spawnSync('node', [HOOK], {
      input, env: { ...cleanEnv, ...env }, encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS,
    });
    const first = r.stdout.replace(/\x1b\[[0-9;]*m/g, '').split('\n')[0];
    const m = first.match(/(\d+)%/g);
    return m ? m[m.length - 1] : '';
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.rmSync(path.join(os.tmpdir(), `claude-ctx-${sid}.json`), { force: true });
  }
}

const WIN = { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '400000', CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '70' };

describe('context meter with CLAUDE_CODE_AUTO_COMPACT_WINDOW set', () => {
  test('36% remaining is 91% used, whatever total_tokens says', () => {
    assert.equal(meter(36, {}, WIN), '91%');
    assert.equal(meter(36, { total_tokens: 1000000 }, WIN), '91%');
    assert.equal(meter(36, { total_tokens: 400000 }, WIN), '91%');
  });

  test('reaches 100% at the compact point and stays low with room', () => {
    assert.equal(meter(30, {}, WIN), '100%');
    assert.equal(meter(80, {}, WIN), '29%');
  });

  test('window without an override percentage keeps no reserve', () => {
    assert.equal(meter(36, {}, { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '400000' }), '64%');
  });

  test('override 0 or 100 is not a reserve', () => {
    assert.equal(meter(36, {}, { ...WIN, CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '0' }), '64%');
    assert.equal(meter(36, {}, { ...WIN, CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '100' }), '64%');
  });

  test('no window keeps the default 16.5% reserve', () => {
    assert.equal(meter(36, {}, {}), '77%');
  });
});
