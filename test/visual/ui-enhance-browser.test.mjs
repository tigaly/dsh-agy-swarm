import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createPreviewData } from '../../tools/preview/fixtures.mjs';
import { buildPreviewHtml, instrumentClient, resolveScrollerSource } from '../../tools/preview/html.mjs';
import { findEdge, findReactUmd } from '../../tools/preview/edge.mjs';
import { capturePreview } from '../preview-browser.mjs';

const scroller = `(() => { const found = ${resolveScrollerSource}; return found; })()`;

async function sessionHtml(mutate) {
  const client = await readFile(new URL('../../lib/client.js', import.meta.url), 'utf8');
  const deps = findReactUmd();
  const [reactSource, reactDomSource] = await Promise.all([
    readFile(deps.react, 'utf8'), readFile(deps.reactDom, 'utf8'),
  ]);
  const data = createPreviewData();
  mutate?.(data);
  return {
    html: buildPreviewHtml({
      clientSource: instrumentClient(client).source,
      reactSource,
      reactDomSource,
      data,
      page: 'session',
      locale: 'zh',
      mode: 'normal',
      timeoutMs: 15000,
      constrainSession: true,
      sidePanel: true,
    }),
    posts: data.board.posts.map(post => ({ no: post.no, kind: post.kind })),
  };
}

// A heavy discussion board (~200 mixed posts) so the narrow rail genuinely has a long
// scrollable thread and every kind chip matches a non-trivial count.
function seedHeavyDiscussion(data) {
  const extraKinds = ['post', 'report', 'review', 'notice'];
  const speakers = ['ui-designer', 'ui-implementer', 'api-builder', 'quality-reviewer', 'coordinator'];
  const texts = {
    post: '同步当前实现进展：正在核对窄栏布局、卡片信息层级与键盘焦点顺序，确保讨论板长列表滚动稳定且不遮挡正文。',
    report: '[done] 本轮交付已完成并附上复现命令与验证输出，请按验收标准逐项核对界面与测试证据。',
    review: '@ui-implementer #8 [changes] 请补齐窄屏下消息头部换行与状态徽标对比度检查，并重新提交截图证据。',
    notice: '系统提醒：成员投递队列正在等待可用容量，收到确认前不会重复发送同一简报，请留意时间线回执。',
  };
  let no = Math.max(...data.board.posts.map(post => post.no));
  for (let index = 0; index < 185; index++) {
    const kind = extraKinds[index % extraKinds.length];
    no += 1;
    data.board.posts.push({
      no,
      from: kind === 'notice' ? 'coordinator' : speakers[index % speakers.length],
      to: ['coordinator'],
      kind,
      text: `#${no} ${texts[kind]}（样本 ${index + 1}）`,
      at: new Date(Date.parse('2026-12-08T09:00:00.000Z') + index * 45000).toISOString(),
    });
  }
}

function relativeLuminance([r, g, b]) {
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(foreground, background) {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test('real Edge 420px heavy side panel keeps >=400px readable message band, no horizontal overflow, and AA primary contrast', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 60000,
}, async () => {
  const { html } = await sessionHtml(seedHeavyDiscussion);
  let geometry = null;
  const result = await capturePreview({
    html,
    viewport: { width: 420, height: 800 },
    page: 'session',
    tab: 'messages',
    scroll: 'top',
    edgePath: findEdge(),
    probe: async ({ evaluate, waitUntil }) => {
      await waitUntil(`document.querySelectorAll('.agy-timeline .agy-post[data-post-no]').length > 20`);
      // Enable the primary send button with a real draft through React's textarea value setter.
      await evaluate(`(() => {
        const input = document.querySelector('.agy-composer-wrap textarea');
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        setter.call(input, '确认窄栏可读性与对比度。');
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      })()`);
      await waitUntil(`!document.querySelector('.agy-composer-send').disabled`);

      // Scroll halfway into the heavy thread so non-sticky controls scroll away and the
      // sticky composer docks to the bottom of the side-panel scroller.
      const targetTop = await evaluate(`(() => {
        const node = ${scroller};
        const top = Math.round((node.scrollHeight - node.clientHeight) * 0.5);
        if (node === document.scrollingElement) window.scrollTo({ top, behavior: 'instant' });
        else node.scrollTo({ top, behavior: 'instant' });
        return top;
      })()`);
      await waitUntil(`(() => {
        const node = ${scroller};
        const top = node === document.scrollingElement ? window.scrollY : node.scrollTop;
        return Math.abs(top - ${targetTop}) <= 3;
      })()`);
      await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))', true);

      geometry = await evaluate(`(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 1; canvas.height = 1;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const rgbaOf = (cssColor) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = 'rgba(0, 0, 0, 0)';
          ctx.fillStyle = cssColor;
          ctx.fillRect(0, 0, 1, 1);
          return Array.from(ctx.getImageData(0, 0, 1, 1).data);
        };
        const blend = (fg, bg) => {
          const a = fg[3] / 255, ba = bg[3] / 255;
          const outA = a + ba * (1 - a);
          if (!outA) return [0, 0, 0, 0];
          return [0, 1, 2].map(i => Math.round((fg[i] * a + bg[i] * ba * (1 - a)) / outA)).concat(Math.round(outA * 255));
        };
        const effectiveBg = (el) => {
          const chain = [];
          for (let node = el; node; node = node.parentElement) {
            const bg = rgbaOf(getComputedStyle(node).backgroundColor);
            chain.push(bg);
            if (bg[3] === 255) break;
          }
          if (!chain.length || chain[chain.length - 1][3] !== 255) chain.push([255, 255, 255, 255]);
          let out = chain[chain.length - 1];
          for (let i = chain.length - 2; i >= 0; i--) out = blend(chain[i], out);
          return out;
        };

        const scrollerNode = document.querySelector('.agy-session-scroll');
        const scrollerRect = scrollerNode.getBoundingClientRect();
        const composerRect = document.querySelector('.agy-composer-wrap').getBoundingClientRect();
        const filterbar = document.querySelector('.agy-discussion-panel > .agy-filterbar');
        const filterRect = filterbar.getBoundingClientRect();
        const topEdge = Math.max(scrollerRect.top, 0);
        const bottomEdge = Math.min(scrollerRect.bottom, composerRect.top, window.innerHeight);
        const posts = [...document.querySelectorAll('.agy-timeline .agy-post[data-post-no]')];
        let visiblePostArea = 0;
        for (const post of posts) {
          const box = post.getBoundingClientRect();
          const overlap = Math.min(box.bottom, bottomEdge) - Math.max(box.top, topEdge);
          if (overlap > 0) visiblePostArea += overlap;
        }
        const panelRect = document.querySelector('.agy-session').getBoundingClientRect();
        const firstVisibleBody = posts.map(p => p.querySelector('.agy-post-body')).find(Boolean).getBoundingClientRect();

        const sampleContrast = (elements) => elements.map(el => {
          const style = getComputedStyle(el);
          return {
            text: (el.textContent || '').trim().slice(0, 24),
            className: String(el.className),
            color: rgbaOf(style.color),
            bg: effectiveBg(el),
            opacity: Number(style.opacity || '1'),
          };
        });
        const primaryButtons = [...document.querySelectorAll('.agy-swarm .agy-btn.primary')]
          .filter(el => { const box = el.getBoundingClientRect(); return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility !== 'hidden'; });
        const badges = [...document.querySelectorAll('.agy-timeline .agy-badge')].slice(0, 12);

        return {
          viewportHeight: window.innerHeight,
          scrollerTop: scrollerRect.top,
          scrollerBottom: scrollerRect.bottom,
          scrollerClientWidth: scrollerNode.clientWidth,
          scrollerScrollWidth: scrollerNode.scrollWidth,
          composerTop: composerRect.top,
          readableBand: bottomEdge - topEdge,
          visiblePostArea,
          filterPosition: getComputedStyle(filterbar).position,
          filterBottom: filterRect.bottom,
          docOverflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          bodyOverflowX: document.body.scrollWidth > document.body.clientWidth + 1,
          postsOutOfPanel: posts.filter(p => {
            const box = p.getBoundingClientRect();
            return box.left < panelRect.left - 1 || box.right > panelRect.right + 1;
          }).length,
          postBodyWidth: firstVisibleBody.width,
          primaryButtons: sampleContrast(primaryButtons),
          badges: sampleContrast(badges),
        };
      })()`);
    },
  });

  assert.ok(geometry, 'probe returned geometry');
  assert.equal(result.metrics.previewError, '');
  assert.equal(geometry.docOverflowX, false, 'document has no horizontal overflow at 420px');
  assert.equal(geometry.bodyOverflowX, false, 'body has no horizontal overflow at 420px');
  assert.ok(geometry.scrollerScrollWidth <= geometry.scrollerClientWidth + 1,
    `session scroller must not overflow horizontally: ${geometry.scrollerScrollWidth} > ${geometry.scrollerClientWidth}`);
  assert.equal(geometry.postsOutOfPanel, 0, 'no post card crosses the side-panel horizontal bounds');
  assert.ok(geometry.postBodyWidth >= 240, `post body column stays wide enough to read: ${geometry.postBodyWidth}px`);
  assert.equal(geometry.filterPosition, 'static', 'filter bar is non-sticky in the side panel');
  assert.ok(geometry.filterBottom <= geometry.scrollerTop + 2,
    `filter bar scrolls away above the scroller: filterBottom=${geometry.filterBottom}, scrollerTop=${geometry.scrollerTop}`);
  assert.ok(geometry.readableBand >= 400 && geometry.visiblePostArea >= 400,
    `readable message band and post pixels must both be >=400px, got band=${geometry.readableBand} posts=${geometry.visiblePostArea} (composerTop=${geometry.composerTop}, scrollerTop=${geometry.scrollerTop})`);
  assert.ok(geometry.primaryButtons.length >= 1, 'at least one primary button rendered');
  for (const button of geometry.primaryButtons) {
    const ratio = contrastRatio(button.color, button.bg);
    assert.ok(ratio >= 4.5, `primary button contrast ${ratio.toFixed(2)} >= 4.5 (${JSON.stringify(button)})`);
  }
  for (const badge of geometry.badges) {
    const ratio = contrastRatio(badge.color, badge.bg);
    assert.ok(ratio >= 4.5, `timeline badge contrast ${ratio.toFixed(2)} >= 4.5 (${JSON.stringify(badge)})`);
  }
});

test('real Edge 420px kind chips sit below row-1 search and filter timeline posts by kind', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 90000,
}, async () => {
  const { html, posts } = await sessionHtml(seedHeavyDiscussion);
  const kindCounts = new Map();
  const kindByNo = new Map(posts.map(post => [post.no, post.kind]));
  for (const post of posts) kindCounts.set(post.kind, (kindCounts.get(post.kind) ?? 0) + 1);

  let layout = null;
  const selections = [];
  const result = await capturePreview({
    html,
    viewport: { width: 420, height: 800 },
    page: 'session',
    tab: 'messages',
    scroll: 'top',
    edgePath: findEdge(),
    probe: async ({ evaluate, waitUntil }) => {
      await waitUntil(`document.querySelectorAll('.agy-kind-chip').length === 5 && document.querySelectorAll('.agy-timeline .agy-post[data-post-no]').length > 0`);

      layout = await evaluate(`(() => {
        const bar = document.querySelector('.agy-discussion-panel > .agy-filterbar');
        const search = bar.querySelector('.agy-search').getBoundingClientRect();
        const icon = bar.querySelector('.agy-filter-icon').getBoundingClientRect();
        const select = bar.querySelector('.agy-member-filter').getBoundingClientRect();
        const chips = [...document.querySelectorAll('.agy-kind-chip')].map(el => ({
          kind: el.dataset.kind,
          pressed: el.getAttribute('aria-pressed'),
          label: el.textContent.trim(),
        }));
        const chipsBar = document.querySelector('.agy-kind-chips').getBoundingClientRect();
        const barRect = bar.getBoundingClientRect();
        return {
          barPosition: getComputedStyle(bar).position,
          searchTop: search.top, searchBottom: search.bottom, searchWidth: search.width, searchLeft: search.left, searchRight: search.right,
          iconTop: icon.top, selectTop: select.top, barLeft: barRect.left, barRight: barRect.right, barWidth: barRect.width,
          chips,
          chipsBelowFilter: chipsBar.top >= barRect.bottom - 2,
        };
      })()`);

      const plan = [
        ['report', kindCounts.get('report') ?? 0],
        ['post', kindCounts.get('post') ?? 0],
        ['review', kindCounts.get('review') ?? 0],
        ['notice', kindCounts.get('notice') ?? 0],
        ['', posts.length],
      ];
      for (const [kind, expectedCount] of plan) {
        await evaluate(`document.querySelector('.agy-kind-chip[data-kind="${kind}"]').click()`);
        await waitUntil(`(() => {
          const chip = document.querySelector('.agy-kind-chip[data-kind="${kind}"]');
          if (!chip || chip.getAttribute('aria-pressed') !== 'true') return false;
          const others = [...document.querySelectorAll('.agy-kind-chip')].filter(el => el.dataset.kind !== '${kind}' && el.getAttribute('aria-pressed') === 'true');
          if (others.length) return false;
          const match = (document.querySelector('.agy-filter-count')?.textContent || '').match(/(\\d+)/);
          if (!match || Number(match[1]) !== ${expectedCount}) return false;
          return document.querySelectorAll('.agy-timeline .agy-post[data-post-no]').length > 0;
        })()`);
        const nos = await evaluate(`[...document.querySelectorAll('.agy-timeline .agy-post[data-post-no]')].map(el => Number(el.dataset.postNo))`);
        selections.push({ kind, expectedCount, nos });
      }
    },
  });

  assert.ok(layout, 'layout probe ran');
  assert.equal(result.metrics.previewError, '');
  assert.equal(layout.barPosition, 'static');
  assert.equal(layout.chipsBelowFilter, true, 'kind chips sit directly under the filter bar');
  assert.deepEqual(layout.chips.map(chip => chip.kind), ['', 'post', 'report', 'review', 'notice']);
  assert.equal(layout.chips.find(chip => chip.kind === '').pressed, 'true');
  assert.ok(layout.searchTop < layout.selectTop - 20 && layout.searchTop < layout.iconTop - 20,
    `search occupies row 1 above member select (${layout.searchTop} vs select ${layout.selectTop})`);
  assert.ok(Math.abs(layout.searchLeft - layout.barLeft) <= 2 && Math.abs(layout.searchRight - layout.barRight) <= 2,
    `search spans full filter row width (${layout.searchLeft}..${layout.searchRight} inside ${layout.barLeft}..${layout.barRight})`);

  for (const { kind, expectedCount, nos } of selections) {
    assert.ok(nos.length > 0, `kind "${kind || 'all'}" renders at least one post card`);
    for (const no of nos) {
      const actualKind = kindByNo.get(no);
      if (kind) assert.equal(actualKind, kind, `post #${no} under chip "${kind}" has kind ${actualKind}`);
    }
    if (!kind) {
      assert.ok(nos.length >= 20, 'resetting to 全部 restores the full timeline window');
    } else if (expectedCount <= 60) {
      assert.equal(nos.length, expectedCount, `chip "${kind}" renders all matching cards (limit 60 not reached)`);
    }
  }
});

test('real Edge renders 模拟验收 badge only on mock report/review cards', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 60000,
}, async () => {
  let expectedMockNos = [];
  let forbiddenBadgeNos = [];
  const { html } = await sessionHtml((data) => {
      let no = Math.max(...data.board.posts.map(post => post.no));
      const nextAt = () => new Date(Date.parse('2026-12-08T10:00:00.000Z') + (no) * 1000).toISOString();
      const additions = [
        {
          kind: 'report',
          from: 'ui-implementer',
          text: '[done] CLI 预览验收报告（模拟执行）',
          fact: { type: 'report', mock: true },
        },
        {
          kind: 'review',
          from: 'quality-reviewer',
          to: ['ui-implementer'],
          text: '@ui-implementer #8 [pass] 模拟验收通过证据',
          fact: { type: 'review', verdict: 'pass', mock: true, workerName: 'ui-implementer', evidence: 'preview mock check', reportNo: 8 },
        },
        {
          kind: 'report',
          from: 'ui-designer',
          text: '[done] 真实人工验收报告，不显示模拟标记',
        },
        {
          kind: 'post',
          from: 'coordinator',
          text: '普通动态即使携带 mock 字段也不挂验收徽章',
          fact: { mock: true },
        },
      ];
      for (const item of additions) {
        no += 1;
        data.board.posts.push({ no, to: item.to ?? ['coordinator'], at: nextAt(), from: item.from, kind: item.kind, text: item.text, ...(item.fact ? { fact: item.fact } : {}) });
      }
    expectedMockNos = [no - 3, no - 2];
    forbiddenBadgeNos = [no - 1, no];
  });
  const result = await capturePreview({
    html,
    viewport: { width: 420, height: 800 },
    page: 'session',
    tab: 'messages',
    scroll: 'auto',
    edgePath: findEdge(),
    probe: async ({ evaluate, waitUntil }) => {
      await waitUntil(`[${expectedMockNos.join(',')}].every(no => Boolean(document.querySelector('.agy-timeline .agy-post[data-post-no="' + no + '"]')))`);
      const snapshot = await evaluate(`[${[...expectedMockNos, ...forbiddenBadgeNos].join(',')}].map(no => {
        const card = document.querySelector('.agy-timeline .agy-post[data-post-no="' + no + '"]');
        const badges = card ? [...card.querySelectorAll('.agy-post-mock')].map(el => ({ text: el.textContent.trim(), className: el.className })) : null;
        return { no, exists: Boolean(card), badges };
      })`);
      assert.ok(snapshot.every(item => item.exists), `all four seeded cards rendered: ${JSON.stringify(snapshot)}`);
      assert.deepEqual(snapshot.slice(0, 2).map(item => item.badges.map(b => b.text)), [['模拟验收'], ['模拟验收']]);
      for (const item of snapshot.slice(0, 2)) {
        assert.match(item.badges[0].className, /\bwarn\b/);
      }
      assert.deepEqual(snapshot.slice(2).map(item => item.badges), [[], []]);
    },
  });
  assert.equal(result.metrics.previewError, '');
  assert.equal(result.metrics.document.horizontalOverflow, false);
  assert.ok(expectedMockNos.length === 2 && forbiddenBadgeNos.length === 2);
});

test('real Edge returns focus to enabled 修改任务 trigger button after Esc and Cancel', {
  skip: process.env.SWARM_PREVIEW_BROWSER_TEST === '1' ? false : 'Set SWARM_PREVIEW_BROWSER_TEST=1 to run real Edge checks.',
  timeout: 60000,
}, async () => {
  const { html } = await sessionHtml();
  const snapshotExpr = `(() => {
    const b = window.__pickReviseBtn();
    return {
      activeTag: document.activeElement?.tagName,
      isReviseBtn: Boolean(b && document.activeElement === b),
      reviseDisabled: b ? b.disabled : null,
      editorOpen: Boolean(document.querySelector('.agy-edit-box')),
    };
  })()`;
  const expected = { activeTag: 'BUTTON', isReviseBtn: true, reviseDisabled: false, editorOpen: false };
  let checkedPaths = 0;
  const result = await capturePreview({
    html,
    viewport: { width: 1200, height: 900 },
    page: 'session',
    tab: 'members',
    scroll: 'top',
    edgePath: findEdge(),
    probe: async ({ evaluate, waitUntil }) => {
      await evaluate(`(() => {
        window.__pickReviseBtn = () => [...document.querySelectorAll('.agy-member-card button')].find(b => b.textContent.trim() === '修改任务') || null;
        for (const card of document.querySelectorAll('.agy-member-card')) {
          if (window.__pickReviseBtn()) break;
          const expand = card.querySelector('.agy-member-expand');
          if (expand && expand.getAttribute('aria-expanded') !== 'true') expand.click();
        }
        return true;
      })()`);
      await waitUntil(`(() => { const b = window.__pickReviseBtn(); return Boolean(b && !b.disabled); })()`, 5000, 'enabled 修改任务 button after expanding member card');

      await evaluate(`window.__pickReviseBtn().click()`);
      await waitUntil(`Boolean(document.querySelector('.agy-edit-box textarea'))`, 5000, 'revise textarea open for Esc');
      await evaluate(`(() => { const ta = document.querySelector('.agy-edit-box textarea'); ta.focus(); ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); return true; })()`);
      await waitUntil(`!document.querySelector('.agy-edit-box') && (() => { const b = window.__pickReviseBtn(); return Boolean(b && !b.disabled && document.activeElement === b); })()`, 5000, 'Esc returns focus to enabled revise button');
      assert.deepEqual(await evaluate(snapshotExpr), expected, 'Esc returns focus to enabled revise trigger button');
      checkedPaths += 1;

      await evaluate(`window.__pickReviseBtn().click()`);
      await waitUntil(`Boolean(document.querySelector('.agy-edit-box textarea'))`, 5000, 'revise textarea open for Cancel');
      const clickedCancel = await evaluate(`(() => { const cancel = [...document.querySelectorAll('.agy-edit-actions button')].find(b => b.textContent.trim() === '取消'); if (cancel) cancel.click(); return Boolean(cancel); })()`);
      assert.equal(clickedCancel, true, 'Cancel button found in edit actions');
      await waitUntil(`!document.querySelector('.agy-edit-box') && (() => { const b = window.__pickReviseBtn(); return Boolean(b && !b.disabled && document.activeElement === b); })()`, 5000, 'Cancel returns focus to enabled revise button');
      assert.deepEqual(await evaluate(snapshotExpr), expected, 'Cancel returns focus to enabled revise trigger button');
      checkedPaths += 1;
    },
  });
  assert.equal(result.metrics.previewError, '');
  assert.equal(checkedPaths, 2);
});
