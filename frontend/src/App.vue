<template>
  <RouterView v-slot="{ Component }">
    <component :is="user?.serviceLock ? ServiceLockView : Component" />
  </RouterView>
  <PaymentNoticeModal
    v-if="user?.paymentNotice && !user.serviceLock && route.matched.length && !route.meta.public"
    :key="user.id"
    :notice="user.paymentNotice"
    :refresh-access="refreshAccess"
  />
  <ToastHost v-if="!user?.serviceLock" />
</template>

<script setup>
import { onMounted, onBeforeUnmount, watch } from 'vue'
import { RouterView, useRoute, useRouter } from 'vue-router'
import ToastHost from '@/components/base/ToastHost.vue'
import ServiceLockView from '@/features/auth/views/ServiceLockView.vue'
import PaymentNoticeModal from '@/features/auth/components/PaymentNoticeModal.vue'
import { useAuth } from '@/composables/useAuth'

const { user, checkServiceStatus } = useAuth()
const route = useRoute()
const router = useRouter()
const statusIntervalMs = 30_000
let timer
let pendingRefresh
let mounted = false

function scheduleRefresh() {
  clearTimeout(timer)
  if (!mounted || !user.value) return
  const untilChange = user.value.nextServiceChangeAt - Date.now()
  const delay = untilChange > 0 ? Math.min(untilChange, statusIntervalMs) : statusIntervalMs
  timer = setTimeout(refreshAccess, delay)
}

function refreshAccess() {
  if (pendingRefresh) return pendingRefresh
  if (!user.value || document.hidden) {
    scheduleRefresh()
    return
  }
  clearTimeout(timer)
  pendingRefresh = syncAccess().finally(() => {
    pendingRefresh = undefined
    scheduleRefresh()
  })
  return pendingRefresh
}

async function syncAccess() {
  try {
    const status = await checkServiceStatus()
    if (!status) return
    if (status.serviceLock && route.name !== 'service-lock') {
      await router.replace({ name: 'service-lock' })
    } else if (route.name === 'service-lock' && !status.serviceLock) {
      await router.replace({ name: 'dashboard' })
    }
    return status
  } catch {
    // A session expiry is handled centrally. Retry network failures on the next check.
  }
}

watch([() => user.value?.id, () => user.value?.nextServiceChangeAt], scheduleRefresh)
onMounted(() => {
  mounted = true
  scheduleRefresh()
  document.addEventListener('visibilitychange', refreshAccess)
  window.addEventListener('focus', refreshAccess)
  window.addEventListener('pageshow', refreshAccess)
})
onBeforeUnmount(() => {
  mounted = false
  clearTimeout(timer)
  document.removeEventListener('visibilitychange', refreshAccess)
  window.removeEventListener('focus', refreshAccess)
  window.removeEventListener('pageshow', refreshAccess)
})
</script>
