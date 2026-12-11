<template>
  <BaseModal
    :model-value="isOpen"
    :title="notice.title"
    centered
    panel-class="max-w-[440px]"
    footer-class="!border-t-0"
    :close-on-backdrop="false"
    :close-on-escape="false"
    @close="closeNotice"
  >
    <template #header>
      <div class="flex min-h-9 items-center gap-2 text-[#166534]">
        <span class="mdi mdi-information-outline text-[22px]" aria-hidden="true" />
        <h2 class="text-base font-semibold">{{ notice.title }}</h2>
      </div>
    </template>

    <div class="space-y-3 text-sm leading-6 text-[#3f3f46]">
      <p v-for="paragraph in notice.paragraphs" :key="paragraph">{{ paragraph }}</p>
    </div>

    <template #footer>
      <p class="col-span-2 w-full text-right text-xs text-[#71717a]">Mensagem automática do sistema</p>
    </template>
  </BaseModal>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import BaseModal from '@/components/base/BaseModal.vue'

const props = defineProps({
  notice: { type: Object, required: true },
  refreshAccess: { type: Function, required: true },
})
const route = useRoute()
const isOpen = ref(true)
// Uma versão anterior da API ainda pode informar um intervalo para este aviso.
const repeatMs = computed(() => props.notice.title === 'Aviso de vencimento' ? undefined : props.notice.repeatMs)
let reminderTimer

async function repeatNotice() {
  if (isOpen.value) return
  const status = await props.refreshAccess()
  if (status?.paymentNotice) isOpen.value = true
}

function closeNotice() {
  isOpen.value = false
}

watch(() => props.notice.title, () => { isOpen.value = true })
watch(() => route.fullPath, () => {
  if (!repeatMs.value) isOpen.value = true
})
watch(repeatMs, (interval) => {
  clearInterval(reminderTimer)
  if (interval) reminderTimer = setInterval(repeatNotice, interval)
}, { immediate: true })
onBeforeUnmount(() => clearInterval(reminderTimer))
</script>
