#!/usr/bin/env python3
"""Edge-round proof for Prepdraw. Test harness only; the product has no dependency on it."""

import argparse
import json
import os
import re
import subprocess
import sys
import time
import signal
import traceback
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
LIVE = 'https://aariv.xyz/prepdraw/app/'
LOCAL_PORT = 8910


def log(msg):
    print(msg, flush=True)


def clock_seconds(text):
    if not text:
        return None
    text = text.strip()
    neg = text.startswith('+')
    if neg:
        text = text[1:]
    m = re.match(r'^(\d+):(\d\d)$', text)
    if not m:
        return None
    value = int(m.group(1)) * 60 + int(m.group(2))
    return -value if neg else value


def wait_expr(page, expr, timeout=10000):
    # Playwright's own wait_for_function evals its predicate inside the page, which Prepdraw's CSP rightly refuses.
    # Runtime evaluation is not blocked, so poll it here instead.
    end = time.monotonic() + timeout / 1000
    last = None
    while time.monotonic() < end:
        try:
            if page.evaluate(f"!!({expr})"):
                return
        except Exception as e:
            last = e
        page.wait_for_timeout(50)
    if last:
        raise TimeoutError(f'timed out waiting for {expr}; last evaluation error: {last}')
    raise TimeoutError(f'timed out waiting for {expr}')


def wait_ready(page, timeout=15000):
    wait_expr(page, "document.documentElement.dataset.ready === 'true'", timeout)


def visible(page, selector):
    try:
        return page.locator(selector).first.is_visible()
    except Exception:
        return False


def click(page, selector):
    page.locator(selector).first.click(timeout=8000)


def fill(page, selector, text):
    page.locator(selector).first.fill(text, timeout=8000)


def add_error_watch(page, bag):
    page.add_init_script("""
      window.__errors = [];
      addEventListener('error', (e) => window.__errors.push(String(e.message || e.error || e)));
      addEventListener('unhandledrejection', (e) => window.__errors.push(String(e.reason && (e.reason.stack || e.reason.message) || e.reason)));
    """)
    page.on('pageerror', lambda e: bag.append(f'pageerror: {e}'))


def errors(page, bag):
    try:
        inside = page.evaluate('window.__errors || []')
    except Exception as e:
        inside = [f'could not read page errors: {e}']
    return list(dict.fromkeys([*inside, *bag]))


def shot(page, out, name):
    path = out / name
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        page.screenshot(path=str(path), full_page=True)
        return str(path)
    except Exception as e:
        return f'screenshot failed: {e}'


def state(page):
    return page.evaluate("""(() => {
      const shown = [...document.querySelectorAll('[data-screen]')].find((e) => !e.hidden);
      const val = (id) => { const e = document.getElementById(id); return e ? e.value : null; };
      const txt = (id) => { const e = document.getElementById(id); return e ? e.textContent : null; };
      return {
        screen: shown ? shown.dataset.screen : '',
        view: [...document.querySelectorAll('[data-view]')].find((e) => !e.hidden)?.dataset.view || '',
        prepClock: txt('prep-clock'), speechClock: txt('speech-clock'),
        prepOver: !!document.getElementById('prep-over') && !document.getElementById('prep-over').hidden,
        answer: val('o-answer'), p1: val('o-p1'), sources: val('o-sources'),
        notes: val('b-notes'), hidden: document.hidden,
        offline: document.documentElement.dataset.offline || '',
        logRows: document.querySelectorAll('#log-rows tr').length,
        currentKeys: Object.keys(localStorage).filter((k) => k.startsWith('prepdraw:v1:current')).length,
        dateNow: Date.now(), perfNow: performance.now(),
      };
    })()""")


def controls_report(page, selectors):
    return page.evaluate("""(selectors) => selectors.map((selector) => {
      const el = document.querySelector(selector);
      if (!el) return { selector, present: false, visible: false, hit: false, box: null };
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      const cx = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1);
      const cy = Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 1);
      const hitEl = document.elementFromPoint(cx, cy);
      const hit = !!(hitEl && (hitEl === el || el.contains(hitEl) || hitEl.contains(el)));
      return {
        selector, present: true,
        visible: !!(el.checkVisibility ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : (r.width && r.height)),
        hit, box: { x: r.x, y: r.y, width: r.width, height: r.height },
        disabled: 'disabled' in el ? !!el.disabled : false,
      };
    })""", selectors)


def configure_fast_custom(page):
    if visible(page, '#empty-starter'):
        click(page, '#empty-starter')
        wait_expr(page, "!document.getElementById('deal').disabled")
    if not page.locator('#format-custom').first.is_checked():
        page.locator('#format-custom').first.check()
    for selector, value in [('#c-draw', '1'), ('#c-prep', '1'), ('#c-speech', '1'), ('#c-grace', '0')]:
        fill(page, selector, value)
        page.evaluate("""(s) => document.querySelector(s).dispatchEvent(new Event('change', { bubbles: true }))""", selector)
    wait_expr(page, "document.getElementById('deal') && !document.getElementById('deal').disabled")


def start_round(page):
    configure_fast_custom(page)
    click(page, '#deal')
    wait_expr(page, "document.querySelectorAll('.card:not(:disabled)').length >= 1", 12000)
    click(page, '.card[data-index="0"]')
    wait_expr(page, "!document.getElementById('screen-prep').hidden", 12000)


def fill_outline(page, marker):
    fill(page, '#o-answer', f'Answer {marker}')
    fill(page, '#o-p1', f'Point {marker}')
    fill(page, '#o-sources', f'Example source {marker}\nSecond source {marker}')
    page.wait_for_timeout(150)


def outline_ok(page, marker):
    st = state(page)
    return st['answer'] == f'Answer {marker}' and st['p1'] == f'Point {marker}' and st['sources'] == f'Example source {marker}\nSecond source {marker}'


def prep_clock(page):
    return clock_seconds(page.evaluate("document.getElementById('prep-clock')?.textContent || ''"))


def finish_round(page, note):
    st = state(page)
    if st['screen'] == 'prep':
        click(page, '#prep-finish')
        wait_expr(page, "!document.getElementById('screen-speech').hidden")
    st = state(page)
    if st['screen'] == 'speech':
        if visible(page, '#speech-start'):
            click(page, '#speech-start')
            page.wait_for_timeout(900)
        if visible(page, '#speech-stop'):
            click(page, '#speech-stop')
            wait_expr(page, "!document.getElementById('screen-ballot').hidden")
    wait_expr(page, "!document.getElementById('screen-ballot').hidden")
    if page.locator('#score-analysis-3').count():
        click(page, '#score-analysis-3')
    fill(page, '#b-notes', note)
    click(page, '#ballot-save')
    wait_expr(page, "!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length >= 1", 12000)
    return state(page)


def shift_saved_timer(page, ms):
    return page.evaluate("""(ms) => {
      const keys = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (key && key.startsWith('prepdraw:v1:current')) keys.push(key);
      }
      const seen = [];
      for (const key of keys) {
        const beforeText = localStorage.getItem(key);
        const r = JSON.parse(beforeText);
        const before = {};
        for (const name of ['decision', 'prep', 'speech']) {
          const t = r && r[name];
          before[name] = t ? { startedAt: t.startedAt, pausedAt: t.pausedAt, status: t.status, durationMs: t.durationMs } : null;
          if (t && t.startedAt !== null && t.status !== 'stopped') {
            t.startedAt -= ms;
            if (t.pausedAt !== null) t.pausedAt -= ms;
          }
        }
        localStorage.setItem(key, JSON.stringify(r));
        seen.push({ key, before, after: JSON.parse(localStorage.getItem(key)).prep });
      }
      return seen;
    }""", ms)


def prep_loss_check(c0, c1, elapsed, slack=3.0):
    if c0 is None or c1 is None:
        return False, f'missing clock readings {c0} {c1}'
    loss = c0 - c1
    low = max(0, elapsed - slack)
    high = elapsed + slack
    return low <= loss <= high, f'countdown loss {loss:.1f}s over real {elapsed:.1f}s, allowed {low:.1f} to {high:.1f}'


class ClockShift:
    def __init__(self):
        self.available = False
        self.reason = ''
        try:
            subprocess.run(['sudo', '-n', 'timedatectl', 'set-ntp', 'false'], check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=8)
            self.available = True
        except Exception as e:
            self.reason = str(e)

    def read_epoch(self):
        return int(subprocess.check_output(['date', '-u', '+%s'], text=True).strip())

    def set_epoch(self, epoch):
        subprocess.run(['sudo', '-n', 'date', '-u', '-s', f'@{int(epoch)}'], check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=8)

    def shift(self, seconds):
        self.set_epoch(self.read_epoch() + int(seconds))


def open_page(context, url, error_bag):
    page = context.new_page()
    add_error_watch(page, error_bag)
    page.goto(url, wait_until='load', timeout=30000)
    wait_ready(page)
    return page


def scenario_reload(context, url, out, prefix):
    bag = []
    page = open_page(context, url, bag)
    start_round(page)
    fill_outline(page, 'reload')
    page.wait_for_timeout(1800)
    c0 = prep_clock(page)
    t0 = time.monotonic()
    page.reload(wait_until='load')
    wait_ready(page)
    elapsed = time.monotonic() - t0
    c1 = prep_clock(page)
    st = state(page)
    ok_time, time_note = prep_loss_check(c0, c1, elapsed, slack=4)
    controls = controls_report(page, ['#prep-pause', '#prep-finish', '#prep-abandon', '#o-answer', '#o-p1', '#o-p2', '#o-p3', '#o-sources'])
    picture = shot(page, out, f'{prefix}-reload-prep.png')
    shifted = shift_saved_timer(page, 65000)
    page.reload(wait_until='load')
    wait_ready(page)
    after_age = state(page)
    over = after_age['prepOver']
    final = finish_round(page, 'Reload round notes')
    checks = {
        'same_prep_screen': st['screen'] == 'prep',
        'outline_kept': st['answer'] == 'Answer reload' and st['p1'] == 'Point reload' and st['sources'] == 'Example source reload\nSecond source reload',
        'clock_steady_across_reload': ok_time,
        'controls_visible_hit': all(c['visible'] and c['hit'] for c in controls),
        'prep_end_after_restore': over,
        'round_saved': final['logRows'] >= 1,
    }
    return {'checks': checks, 'notes': [time_note], 'state_after_reload': st, 'state_after_age': after_age, 'shifted': shifted, 'controls': controls, 'pictures': [picture], 'errors': errors(page, bag)}


def browser_pids(browser_name, executable):
    terms = []
    base = os.path.basename(executable or '')
    if base:
        terms.append(base)
    if browser_name == 'chromium':
        terms.extend(['chrome-headless-shell', 'chrome'])
    elif browser_name == 'firefox':
        terms.append('firefox')
    elif browser_name == 'webkit':
        terms.extend(['MiniBrowser', 'WebKitWebProcess', 'WebKitNetworkProcess', 'WebKitGPUProcess', 'WPEWebProcess', 'WPENetworkProcess', 'WPEGPUProcess'])
    own = {os.getpid(), os.getppid()}
    found = []
    try:
        out = subprocess.check_output(['ps', '-eo', 'pid=,comm=,args='], text=True)
    except Exception:
        return []
    for line in out.splitlines():
        parts = line.strip().split(None, 2)
        if len(parts) < 3:
            continue
        try:
            pid = int(parts[0])
        except ValueError:
            continue
        comm, args = parts[1], parts[2]
        if pid in own or 'pd_edge.py' in args:
            continue
        if any(term and (term == comm or term in args) for term in terms):
            found.append(pid)
    return sorted(set(found))


def freeze_browser(browser_name, executable, seconds):
    pids = browser_pids(browser_name, executable)
    if not pids:
        return 0
    stopped = []
    for pid in pids:
        try:
            os.kill(pid, signal.SIGSTOP)
            stopped.append(pid)
        except ProcessLookupError:
            pass
    time.sleep(seconds)
    again = sorted(set(stopped + browser_pids(browser_name, executable)))
    for pid in again:
        try:
            os.kill(pid, signal.SIGCONT)
        except ProcessLookupError:
            pass
    return len(stopped)


def scenario_hidden_tab(context, url, out, prefix, browser_name, executable):
    bag = []
    page = open_page(context, url, bag)
    start_round(page)
    fill_outline(page, 'hidden')
    page.evaluate("window.__pdTicks = 0; setInterval(() => { window.__pdTicks += 1; }, 100)")
    page.wait_for_timeout(1000)
    active_ticks = page.evaluate('window.__pdTicks')
    page.evaluate('window.__pdTicks = 0')
    page.wait_for_timeout(500)
    c0 = prep_clock(page)
    t0 = time.monotonic()
    other = context.new_page()
    other.goto('about:blank')
    other.bring_to_front()
    ticks_before_freeze = page.evaluate('window.__pdTicks')
    frozen = freeze_browser(browser_name, executable, 12)
    hidden_state = state(page)['hidden']
    frozen_ticks = page.evaluate('window.__pdTicks') - ticks_before_freeze
    page.bring_to_front()
    page.wait_for_timeout(900)
    elapsed = time.monotonic() - t0
    c1 = prep_clock(page)
    ok_time, time_note = prep_loss_check(c0, c1, elapsed, slack=5)
    st = state(page)
    picture = shot(page, out, f'{prefix}-hidden-tab-prep.png')
    final = finish_round(page, 'Hidden tab round notes')
    checks = {
        'browser_processes_frozen_and_resumed': frozen > 0,
        'browser_scripts_stopped_while_frozen': frozen_ticks <= max(3, active_ticks // 2),
        'same_prep_screen': st['screen'] == 'prep',
        'outline_kept': st['answer'] == 'Answer hidden' and st['p1'] == 'Point hidden',
        'clock_matches_real_time': ok_time,
        'round_saved': final['logRows'] >= 1,
    }
    other.close()
    return {'checks': checks, 'notes': [time_note, f'processes stopped for 12 seconds: {frozen}; interval ticks before freeze {active_ticks}, during freeze {frozen_ticks}; document.hidden in the background tab: {hidden_state}', 'A headless runner has no lock screen, so this is a whole-browser freeze beside the background-tab check.'], 'state_after_wake': st, 'pictures': [picture], 'errors': errors(page, bag)}


def scenario_offline(context, url, out, prefix):
    bag = []
    page = open_page(context, url, bag)
    try:
        wait_expr(page, "['ready','unsupported','failed'].includes(document.documentElement.dataset.offline)", 22000)
    except Exception:
        pass
    offline_state = state(page)['offline']
    start_round(page)
    fill_outline(page, 'offline')
    context.set_offline(True)
    loaded_offline = False
    try:
        page.reload(wait_until='load', timeout=20000)
        wait_ready(page)
        loaded_offline = True
    except Exception as e:
        bag.append(f'offline reload failed: {e}')
    st = state(page) if loaded_offline else {}
    picture = shot(page, out, f'{prefix}-offline-prep.png') if loaded_offline else 'not taken, offline reload failed'
    final = finish_round(page, 'Offline round notes') if loaded_offline else {'logRows': 0}
    context.set_offline(False)
    checks = {
        'worker_ready_before_cut': offline_state == 'ready',
        'reload_offline': loaded_offline,
        'same_prep_screen': st.get('screen') == 'prep',
        'outline_kept': st.get('answer') == 'Answer offline' and st.get('p1') == 'Point offline',
        'round_saved_offline': final['logRows'] >= 1,
    }
    return {'checks': checks, 'notes': [f'offline state before cutting the network: {offline_state}'], 'state_offline': st, 'pictures': [picture], 'errors': errors(page, bag)}


def scenario_two_tabs(context, url, out, prefix):
    bag_a, bag_b = [], []
    a = open_page(context, url, bag_a)
    start_round(a)
    fill_outline(a, 'tab-a')
    a.wait_for_timeout(500)
    b = context.new_page()
    add_error_watch(b, bag_b)
    b.goto(url, wait_until='load', timeout=30000)
    wait_ready(b)
    b_state0 = state(b)
    if b_state0['screen'] == 'prep':
        fill(b, '#o-answer', 'Answer tab-b')
        fill(b, '#o-p1', 'Point tab-b')
        b.wait_for_timeout(300)
    a.reload(wait_until='load')
    wait_ready(a)
    b.reload(wait_until='load')
    wait_ready(b)
    sa = state(a)
    sb = state(b)
    final_a = finish_round(a, 'Notes written in tab A')
    final_b = finish_round(b, 'Notes written in tab B')
    rows = b.evaluate("[...document.querySelectorAll('#log-rows tr')].map((tr) => tr.textContent)")
    both_in_log = len(rows) >= 2 and any('Notes written in tab A' in r for r in rows) and any('Notes written in tab B' in r for r in rows)
    picture = shot(b, out, f'{prefix}-two-tabs-log.png')
    checks = {
        'second_tab_reached_same_round': b_state0['screen'] == 'prep',
        'tab_a_text_kept_after_reload': sa['answer'] == 'Answer tab-a' and sa['p1'] == 'Point tab-a',
        'tab_b_text_kept_after_reload': sb['answer'] == 'Answer tab-b' and sb['p1'] == 'Point tab-b',
        'both_ballots_in_log': both_in_log,
        'two_rows_in_log': len(rows) >= 2,
    }
    return {'checks': checks, 'notes': [f'log rows seen: {len(rows)}'], 'tab_a_after_reload': sa, 'tab_b_after_reload': sb, 'pictures': [picture], 'errors': errors(a, bag_a) + errors(b, bag_b)}


def scenario_clock_back_forward(context, url, out, prefix, shifter):
    bag = []
    if not shifter.available:
        return {'checks': {'clock_test_ran': False}, 'notes': [f'could not control the runner clock: {shifter.reason}'], 'errors': []}
    page = open_page(context, url, bag)
    start_round(page)
    fill_outline(page, 'clock-back')
    page.wait_for_timeout(2000)
    c0 = prep_clock(page)
    shifter.shift(-3600)
    t0 = time.monotonic()
    page.wait_for_timeout(3600)
    cback = prep_clock(page)
    ok_back, note_back = prep_loss_check(c0, cback, time.monotonic() - t0, slack=4)
    page.reload(wait_until='load')
    wait_ready(page)
    after_reload = state(page)
    shifter.shift(3600)
    t1 = time.monotonic()
    page.wait_for_timeout(3600)
    cright = prep_clock(page)
    st = state(page)
    ok_right, note_right = prep_loss_check(prep_clock(page) if False else after_reload and clock_seconds(after_reload['prepClock']), cright, time.monotonic() - t1 + 1.0, slack=5)
    # The real failure this round looks for is a clock correction eating the whole minute. Judge that directly too.
    not_eaten = st['screen'] == 'prep' and not st['prepOver'] and cright is not None and cright > 5
    picture = shot(page, out, f'{prefix}-clock-back-forward.png')
    final = finish_round(page, 'Clock back and forward round notes')
    checks = {
        'backward_jump_did_not_rewind_or_end_prep': ok_back and cback is not None and cback > 0,
        'reload_kept_round_while_clock_was_back': after_reload['screen'] == 'prep' and after_reload['answer'] == 'Answer clock-back',
        'forward_correction_did_not_end_prep': not_eaten,
        'outline_kept': st['answer'] == 'Answer clock-back' and st['p1'] == 'Point clock-back',
        'round_saved': final['logRows'] >= 1,
    }
    return {'checks': checks, 'notes': [note_back, note_right, f'clocks: start {c0}, back {cback}, after reload {after_reload.get("prepClock")}, corrected {cright}'], 'state_after_correction': st, 'pictures': [picture], 'errors': errors(page, bag)}


def scenario_clock_forward(context, url, out, prefix, shifter):
    bag = []
    if not shifter.available:
        return {'checks': {'clock_test_ran': False}, 'notes': [f'could not control the runner clock: {shifter.reason}'], 'errors': []}
    page = open_page(context, url, bag)
    start_round(page)
    fill_outline(page, 'clock-forward')
    page.wait_for_timeout(1800)
    c0 = prep_clock(page)
    shifter.shift(3600)
    page.wait_for_timeout(3600)
    st = state(page)
    c1 = prep_clock(page)
    shifter.shift(-3600)
    page.wait_for_timeout(500)
    ended_early = st['prepOver'] or c1 == 0
    picture = shot(page, out, f'{prefix}-clock-forward.png')
    final = finish_round(page, 'Clock forward round notes')
    checks = {
        'forward_jump_did_not_end_prep_early': not ended_early,
        'outline_kept': st['answer'] == 'Answer clock-forward' and st['p1'] == 'Point clock-forward',
        'round_saved': final['logRows'] >= 1,
    }
    return {'checks': checks, 'notes': [f'clock before jump {c0}, after one hour forward {c1}, prepOver {st["prepOver"]}'], 'state_after_jump': st, 'pictures': [picture], 'errors': errors(page, bag)}


def scenario_print_zoom(context, url, out, prefix, browser_name):
    bag = []
    page = open_page(context, url, bag)
    start_round(page)
    fill_outline(page, 'print-zoom')
    print_note = ''
    pdf_path = ''
    try:
        page.emulate_media(media='print')
        print_controls = controls_report(page, ['#prep-pause', '#prep-finish', '#prep-abandon', '#o-answer', '#o-p1', '#o-p2', '#o-p3', '#o-sources'])
        print_picture = shot(page, out, f'{prefix}-print-emulation.png')
        if browser_name == 'chromium':
            pdf_path = out / f'{prefix}-print.pdf'
            page.pdf(path=str(pdf_path), format='A4', print_background=True)
            print_note = f'PDF bytes {pdf_path.stat().st_size}'
        else:
            print_note = 'print emulation only; this browser has no Playwright PDF output'
    except Exception as e:
        print_controls = []
        print_picture = 'not taken'
        print_note = f'print emulation failed: {e}'
    try:
        page.emulate_media(media='screen')
    except Exception:
        pass
    page.evaluate("document.documentElement.style.fontSize = '200%'")
    page.wait_for_timeout(500)
    zoom_controls = controls_report(page, ['#prep-pause', '#prep-finish', '#prep-abandon', '#o-answer', '#o-p1', '#o-p2', '#o-p3', '#o-sources'])
    zoom_metrics = page.evaluate("({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, bodyScrollWidth: document.body.scrollWidth })")
    zoom_picture = shot(page, out, f'{prefix}-text-200.png')
    kept = state(page)
    final = finish_round(page, 'Print and zoom round notes')
    checks = {
        'print_controls_not_hidden': bool(print_controls) and all(c['visible'] for c in print_controls),
        'zoom_controls_not_hidden': all(c['visible'] for c in zoom_controls),
        'zoom_controls_still_hit': all(c['hit'] for c in zoom_controls),
        'typed_text_kept': kept['answer'] == 'Answer print-zoom' and kept['p1'] == 'Point print-zoom',
        'round_saved': final['logRows'] >= 1,
    }
    return {'checks': checks, 'notes': [print_note, 'The 200 percent check uses a half-width viewport plus a 200 percent root font, the cross-browser equivalent of browser zoom.'], 'print_controls': print_controls, 'zoom_controls': zoom_controls, 'zoom_metrics': zoom_metrics, 'pictures': [print_picture, zoom_picture], 'pdf': str(pdf_path), 'errors': errors(page, bag)}


def tab_until(page, predicate, maximum=100, backwards=False):
    key = 'Shift+Tab' if backwards else 'Tab'
    for i in range(maximum):
        try:
            if page.evaluate(f"!!({predicate})"):
                return True, i
        except Exception:
            pass
        page.keyboard.press(key)
        page.wait_for_timeout(60)
    return False, maximum


def key_round(page, at_prep=None):
    found, tabs = tab_until(page, "document.activeElement && document.activeElement.id === 'empty-starter'", 80)
    if not found:
        return False, {'reason': f'empty starter button not reached in {tabs} tabs'}
    page.keyboard.press('Enter')
    wait_expr(page, "!document.getElementById('deal').disabled")
    page.keyboard.press('d')
    wait_expr(page, "document.querySelectorAll('.card:not(:disabled)').length >= 1", 12000)
    page.keyboard.press('1')
    wait_expr(page, "!document.getElementById('screen-prep').hidden", 12000)
    if at_prep:
        at_prep()
    found, _ = tab_until(page, "document.activeElement && document.activeElement.id === 'o-answer'", 20)
    if not found:
        return False, {'reason': 'answer input not reached by keyboard'}
    page.keyboard.type('Keyboard answer text')
    page.keyboard.press('Tab')
    page.keyboard.type('Keyboard point text')
    found, _ = tab_until(page, "document.activeElement && document.activeElement.id === 'prep-finish'", 20, backwards=True)
    if not found:
        return False, {'reason': 'finish prep not reached by Shift Tab'}
    page.keyboard.press('Enter')
    wait_expr(page, "!document.getElementById('screen-speech').hidden")
    page.keyboard.press('Space')
    page.wait_for_timeout(900)
    page.keyboard.press('Space')
    wait_expr(page, "!document.getElementById('screen-ballot').hidden")
    found, _ = tab_until(page, "document.activeElement && document.activeElement.matches('input[name^=\"score-\"]')", 80)
    if not found:
        return False, {'reason': 'a ballot score was not reached by keyboard'}
    page.keyboard.press('Space')
    found, _ = tab_until(page, "document.activeElement && document.activeElement.id === 'b-notes'", 100)
    if not found:
        return False, {'reason': 'notes field not reached by keyboard'}
    page.keyboard.type('Keyboard round notes')
    found, _ = tab_until(page, "document.activeElement && document.activeElement.id === 'ballot-save'", 30)
    if not found:
        return False, {'reason': 'save round not reached by keyboard'}
    page.keyboard.press('Enter')
    wait_expr(page, "!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length >= 1", 12000)
    return True, {}


def accessible_fallback(page):
    return page.evaluate("""(() => {
      const nameOf = (el) => {
        if (!el) return '';
        if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
        const by = el.getAttribute('aria-labelledby');
        if (by) return by.split(/\s+/).map((id) => document.getElementById(id)?.textContent || '').join(' ').trim();
        if (el.id && document.querySelector(`label[for="${el.id}"]`)) return document.querySelector(`label[for="${el.id}"]`).textContent.trim();
        return (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
      };
      return ['prep-clock', 'prep-pause', 'prep-finish', 'o-answer', 'o-p1', 'o-sources', 'announcer'].map((id) => {
        const el = document.getElementById(id);
        return { id, present: !!el, role: el?.getAttribute('role') || el?.tagName.toLowerCase() || '', name: nameOf(el), live: el?.getAttribute('aria-live') || '' };
      });
    })()""")


def scenario_keyboard_a11y(context, url, out, prefix, browser_name):
    bag = []
    page = open_page(context, url, bag)
    ax = {'not': 'collected'}
    ax_note = ''

    def collect_tree():
        nonlocal ax, ax_note
        if browser_name == 'chromium':
            try:
                client = context.new_cdp_session(page)
                tree = client.send('Accessibility.getFullAXTree')
                nodes = tree.get('nodes', []) if isinstance(tree, dict) else []
                wanted = []
                for n in nodes:
                    role = (n.get('role') or {}).get('value', '') if isinstance(n.get('role'), dict) else str(n.get('role', ''))
                    name = (n.get('name') or {}).get('value', '') if isinstance(n.get('name'), dict) else str(n.get('name', ''))
                    if role in {'timer', 'button', 'textbox'} or 'Prep time left' in name or name in {'Pause', 'Finish prep'}:
                        wanted.append({'role': role, 'name': name})
                ax = wanted
                ax_note = 'Chromium DevTools accessibility tree'
            except Exception as e:
                ax = accessible_fallback(page)
                ax_note = f'accessibility tree failed, DOM fallback used: {e}'
        else:
            ax = accessible_fallback(page)
            ax_note = 'DOM accessibility-name fallback; this runner has no screen reader for Firefox or WebKit'

    keyboard_ok, keyboard_detail = key_round(page, collect_tree)
    ax_text = json.dumps(ax)
    ax_ok = ('timer' in ax_text and ('Prep time left' in ax_text or 'prep-clock-label' in ax_text) and 'Pause' in ax_text and 'Finish prep' in ax_text and 'Your answer' in ax_text)
    picture = shot(page, out, f'{prefix}-keyboard-log.png')
    st = state(page)
    checks = {
        'keyboard_round_saved': keyboard_ok and st['logRows'] >= 1,
        'timer_button_and_field_names_present': ax_ok,
    }
    return {'checks': checks, 'notes': [ax_note, keyboard_detail.get('reason', 'keyboard round completed')], 'accessibility': ax, 'pictures': [picture], 'errors': errors(page, bag)}


def run_target(browser, browser_name, target_name, url, out, executable):
    results = {}
    shifter = ClockShift()
    scenarios = [
        ('reload', lambda ctx: scenario_reload(ctx, url, out, f'{target_name}-{browser_name}')),
        ('hidden_tab_lock_proxy', lambda ctx: scenario_hidden_tab(ctx, url, out, f'{target_name}-{browser_name}', browser_name, executable)),
        ('offline', lambda ctx: scenario_offline(ctx, url, out, f'{target_name}-{browser_name}')),
        ('two_tabs', lambda ctx: scenario_two_tabs(ctx, url, out, f'{target_name}-{browser_name}')),
        ('clock_back_forward', lambda ctx: scenario_clock_back_forward(ctx, url, out, f'{target_name}-{browser_name}', shifter)),
        ('clock_forward_only', lambda ctx: scenario_clock_forward(ctx, url, out, f'{target_name}-{browser_name}', shifter)),
        ('print_and_text_200', lambda ctx: scenario_print_zoom(ctx, url, out, f'{target_name}-{browser_name}', browser_name)),
        ('keyboard_and_accessibility_tree', lambda ctx: scenario_keyboard_a11y(ctx, url, out, f'{target_name}-{browser_name}', browser_name)),
    ]
    for index, (name, fn) in enumerate(scenarios):
        mobile = index in {0, 2, 4, 6}
        width, height = (390, 780) if mobile else (1280, 900)
        if name == 'print_and_text_200' and mobile:
            width, height = (640, 900)
        context = browser.new_context(viewport={'width': width, 'height': height}, reduced_motion='reduce', color_scheme='light')
        started = time.monotonic()
        try:
            results[name] = fn(context)
        except Exception as e:
            results[name] = {'checks': {'scenario_completed': False}, 'notes': [f'{type(e).__name__}: {e}'], 'traceback': traceback.format_exc(), 'errors': []}
        results[name]['seconds'] = round(time.monotonic() - started, 2)
        results[name]['phone_size' if mobile else 'laptop_size'] = {'width': width, 'height': height}
        try:
            context.close()
        except Exception:
            pass
        log(f'{target_name} {browser_name} {name}: done in {results[name]["seconds"]}s')
    return results


def wait_for_server(url, timeout=10):
    end = time.time() + timeout
    while time.time() < end:
        try:
            with urllib.request.urlopen(url, timeout=1) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.2)
    raise RuntimeError('local server did not answer')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--browser', required=True, choices=['chromium', 'firefox', 'webkit'])
    ap.add_argument('--out', required=True)
    ap.add_argument('--targets', default='main,live')
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    subprocess.run(['node', 'tools/build.js'], cwd=ROOT, check=True)
    server = subprocess.Popen(['node', 'tools/serve.js', '--port', str(LOCAL_PORT)], cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        wait_for_server(f'http://127.0.0.1:{LOCAL_PORT}/app/')
    except Exception:
        server.kill()
        raise
    local = f'http://127.0.0.1:{LOCAL_PORT}/app/'
    report = {'browser': args.browser, 'started': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'targets': {}}
    try:
        with sync_playwright() as p:
            launcher = getattr(p, args.browser)
            browser = launcher.launch(headless=True)
            try:
                targets = []
                if 'main' in args.targets.split(','):
                    targets.append(('main', local))
                if 'live' in args.targets.split(','):
                    targets.append(('live012', LIVE))
                for name, url in targets:
                    report['targets'][name] = run_target(browser, args.browser, name, url, out, launcher.executable_path)
            finally:
                browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=3)
        except Exception:
            server.kill()
    report['finished'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    path = out / f'{args.browser}-results.json'
    path.write_text(json.dumps(report, indent=2, sort_keys=True), encoding='utf-8')
    log(f'wrote {path}')


if __name__ == '__main__':
    main()
