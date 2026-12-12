import assert from 'node:assert/strict';
import test from 'node:test';
import { dom } from './helpers/dom.mjs';
const Vue = await import('vue');
const { createComponentServer, installTestRouter } =
  await import('./helpers/component-server.mjs');
const server = await createComponentServer({ dom: true });
const { default: InputMenu } = await server.ssrLoadModule(
  '@nuxt/ui/components/InputMenu.vue',
);
const { default: Button } = await server.ssrLoadModule(
  '@nuxt/ui/components/Button.vue',
);
const { default: Textarea } = await server.ssrLoadModule(
  '@nuxt/ui/components/Textarea.vue',
);
const { default: DialogComponent } = await server.ssrLoadModule(
  '@nuxt/ui/components/Modal.vue',
);

import { compileComponent } from './helpers/compile-component.mjs';

function mountReport(t, { authorId = 2, viewer = { id: 1 } } = {}) {
  let resolveReport;
  let rejectReport;
  const report = new Promise((resolve, reject) => {
    resolveReport = resolve;
    rejectReport = reject;
  });
  const requests = [];
  const effects = [];
  const whoami = Vue.ref({ user: viewer });
  const Dialog = compileComponent(
    new URL('../src/forum/ReportDialog.vue', import.meta.url),
    {
      vue: Vue,
      '../context': {
        useWebKit: () => ({ whoami }),
      },
      '@nuxt/ui/components/InputMenu.vue': InputMenu,
      '@nuxt/ui/components/Button.vue': Button,
      '@nuxt/ui/components/Textarea.vue': Textarea,
      '@nuxt/ui/components/Modal.vue': DialogComponent,
      '../ui/toast': {
        Toast: {
          success: (message) => effects.push(['success', message]),
          error: (message) => effects.push(['error', message]),
        },
      },
      '../ui/toast/apiError': {
        getApiErrorMessage: () => 'Request failed',
      },
    },
  );
  const props = Vue.reactive({
    targetLabel: '评论 #57',
    authorId,
    createReport: (request) => {
      requests.push(request);
      return report;
    },
  });
  const host = document.createElement('div');
  document.body.append(host);
  const app = Vue.createApp({
    render: () =>
      Vue.h(Dialog, {
        ...props,
        onClose: () => effects.push(['close']),
      }),
  });
  installTestRouter(app);
  app.mount(host);
  let mounted = true;
  const unmount = () => {
    if (!mounted) return;
    mounted = false;
    app.unmount();
    host.remove();
  };
  t.after(unmount);
  function find(tag) {
    return document.querySelector(`[role="dialog"] ${tag}`);
  }
  async function fillReason(value) {
    await Vue.nextTick();
    const input = find('input[role="combobox"]');
    input.value = value;
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  }
  async function fillDetail(value) {
    await Vue.nextTick();
    const textarea = find('textarea');
    textarea.value = value;
    textarea.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  }
  // 不能 await 提交 Promise：它在 resolveReport/rejectReport 前不会完结。
  function submitForm() {
    return find('form').__vnode.props.onSubmit(
      new dom.window.Event('submit', { cancelable: true }),
    );
  }
  async function submit({ reason = 'Reason', detail = 'Details' } = {}) {
    await fillReason(reason);
    if (detail !== null) await fillDetail(detail);
    const completion = submitForm();
    assert.equal(requests.length, 1);
    await Vue.nextTick();
    const input = find('input[role="combobox"]');
    assert.equal(input.readOnly, true);
    let menu = input.__vueParentComponent;
    while (menu && menu.type !== InputMenu) menu = menu.parent;
    assert.ok(menu, 'the reason field uses the actual Nuxt InputMenu');
    menu.emit('update:modelValue', 'Changed while submitting');
    await Vue.nextTick();
    assert.equal(menu.props.modelValue, reason);
    return { completion };
  }
  return {
    unmount,
    props,
    whoami,
    requests,
    effects,
    fillReason,
    submitForm,
    submit,
    resolveReport,
    rejectReport,
  };
}

test('submit sends the trimmed reason and detail, then closes with a success toast', async (t) => {
  const dialog = mountReport(t);
  const { completion } = await dialog.submit({
    reason: ' 垃圾广告 ',
    detail: ' 附带说明 ',
  });
  dialog.resolveReport();
  await completion;
  assert.deepEqual(dialog.requests, [
    { reason: '垃圾广告', detail: '附带说明' },
  ]);
  assert.deepEqual(dialog.effects, [
    ['success', '举报已提交，感谢反馈'],
    ['close'],
  ]);
});

test('blank detail is omitted from the request', async (t) => {
  const dialog = mountReport(t);
  const { completion } = await dialog.submit({ detail: '   ' });
  dialog.resolveReport();
  await completion;
  assert.deepEqual(dialog.requests, [{ reason: 'Reason', detail: undefined }]);
});

test('request failure keeps the dialog open and surfaces the error', async (t) => {
  const dialog = mountReport(t);
  const { completion } = await dialog.submit();
  dialog.rejectReport(new Error('Request failed'));
  await completion;
  assert.deepEqual(dialog.effects, [['error', 'Request failed']]);
});

test('blank reason never issues a request', async (t) => {
  const dialog = mountReport(t);
  await dialog.fillReason('   ');
  await dialog.submitForm();
  assert.deepEqual(dialog.requests, []);
  assert.deepEqual(dialog.effects, []);
});

test('self-report and signed-out viewers are rejected without a request', async (t) => {
  for (const { authorId, viewer } of [
    { authorId: 1, viewer: { id: 1 } },
    { authorId: 2, viewer: null },
  ]) {
    const dialog = mountReport(t, { authorId, viewer });
    await dialog.fillReason('Reason');
    dialog.submitForm();
    await Vue.nextTick();
    assert.deepEqual(dialog.requests, []);
    assert.deepEqual(dialog.effects, []);
    dialog.unmount();
  }
});
