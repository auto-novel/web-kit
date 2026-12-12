<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';

import UButton from '@nuxt/ui/components/Button.vue';
import UInputMenu from '@nuxt/ui/components/InputMenu.vue';
import UModal from '@nuxt/ui/components/Modal.vue';
import UTextarea from '@nuxt/ui/components/Textarea.vue';

import { useWebKit } from '../context';
import { Toast } from '../ui/toast';
import { getApiErrorMessage } from '../ui/toast/apiError';

const props = defineProps<{
  /** 展示给举报人的对象摘要，例如「帖子 #42」或「评论 #7」。 */
  targetLabel: string;
  /** 被举报内容的作者 ID，用于阻止举报自己的内容。 */
  authorId: number;
  /** 宿主负责请求；卸载后请求可继续，但应自行丢弃旧会话的响应。 */
  createReport: (input: { reason: string; detail?: string }) => Promise<unknown>;
}>();
const emit = defineEmits<{ close: [] }>();
const { whoami } = useWebKit();

const reasonPresets = ['垃圾广告', '违法违规', '人身攻击', '泄露隐私', '其他'];
const reason = ref('');
const reasonModel = computed({
  get: () => reason.value,
  set: (value: string) => {
    if (!submitting.value) reason.value = value;
  },
});
const detail = ref('');
const submitting = ref(false);
let dialogRevision = 0;
onScopeDispose(() => {
  dialogRevision++;
});
watch(
  () => [props.targetLabel, props.authorId, whoami.value.user?.id],
  () => {
    dialogRevision++;
    emit('close');
  },
  { flush: 'sync' },
);

function updateOpen(open: boolean) {
  if (!open && !submitting.value) emit('close');
}

async function submit() {
  const viewer = whoami.value.user?.id;
  if (submitting.value || viewer === undefined || viewer === props.authorId)
    return;
  const trimmedReason = reason.value.trim();
  if (!trimmedReason) return;
  const submittedRevision = dialogRevision;
  const isCurrent = () => dialogRevision === submittedRevision;
  submitting.value = true;
  try {
    await props.createReport({
      reason: trimmedReason,
      detail: detail.value.trim() || undefined,
    });
    if (isCurrent()) {
      Toast.success('举报已提交，感谢反馈');
      emit('close');
    }
  } catch (error) {
    if (isCurrent())
      Toast.error(getApiErrorMessage(error, '举报提交失败'));
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <UModal
    open
    :title="`举报${targetLabel}`"
    :dismissible="!submitting"
    :close="!submitting"
    :ui="{ content: 'w-md' }"
    @update:open="updateOpen"
  >
    <template #body>
      <form class="space-y-4" @submit.prevent="submit">
        <label class="block">
          <span class="text-sm font-medium text-default">举报理由</span>
          <UInputMenu
            v-model="reasonModel"
            :content="{ side: 'bottom' }"
            mode="autocomplete"
            ignore-filter
            :items="reasonPresets"
            size="sm"
            class="mt-1.5 w-full"
            placeholder="选择或填写举报理由"
            :disabled="submitting"
            :readonly="submitting"
            :maxlength="64"
            required
            autofocus
          />
        </label>
        <label class="block">
          <span class="text-sm font-medium text-default">
            补充说明（可选）
          </span>
          <UTextarea
            v-model="detail"
            size="sm"
            class="mt-1.5 w-full"
            :rows="3"
            :maxlength="500"
            placeholder="补充举报对象的问题点，最多 500 字"
            :disabled="submitting"
          />
        </label>
        <div class="flex justify-end gap-2">
          <UButton
            color="neutral"
            variant="outline"
            :disabled="submitting"
            @click="emit('close')"
          >
            取消
          </UButton>
          <UButton
            type="submit"
            color="error"
            :loading="submitting"
            :disabled="!reason.trim()"
          >
            提交举报
          </UButton>
        </div>
      </form>
    </template>
  </UModal>
</template>
