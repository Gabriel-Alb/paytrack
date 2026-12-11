import { toast } from './useToast.js'
import { ref, readonly } from 'vue'
import { request, setCsrfToken, setUnauthorizedHandler } from '../services/api.js'

const user = ref(null)
let restoring
let expired = () => {}

function setSession({ user: profile, serviceStatus }) {
  user.value = serviceStatus ? { ...profile, ...serviceStatus } : profile
}
setUnauthorizedHandler((path) => {
  user.value = null
  // The router already owns navigation during /me restoration. Redirecting here
  // would cancel that navigation and start another /me request indefinitely.
  if (path !== '/auth/me') expired()
})
export const onSessionExpired = (handler) => { expired = handler }
export async function restoreAuth() {
  if (!restoring) restoring = request('/auth/me').then((result) => {
    setSession(result)
    return user.value
  }).catch((error) => {
    user.value = null
    if (error.status !== 401) toast.error('Não foi possível verificar a sessão. Tente novamente.')
    return null
  }).finally(() => { restoring = undefined })
  return restoring
}
export function useAuth() {
  return {
    user: readonly(user),
    async checkServiceStatus() {
      const previous = user.value
      if (!previous) return
      const status = await request('/auth/status')
      if (previous !== user.value || status?.id !== previous.id) return
      if (status.serviceLock) user.value = status
      else if (!previous.serviceLock) {
        const { paymentNotice, nextServiceChangeAt } = status
        user.value = { ...previous, paymentNotice, nextServiceChangeAt }
      }
      return status
    },
    async updateProfile(body) {
      const result = await request('/auth/me',{method:'PATCH',body})
      setSession(result)
    },
    async login(body) {
      const result = await request('/auth/login',{method:'POST',body})
      setSession(result)
      setCsrfToken(result.csrfToken)
    },
    async logout() {
      await request('/auth/logout',{method:'POST'})
      user.value = null
      setCsrfToken('')
    },
    async changePassword(body) {
      await request('/auth/change-password',{method:'POST',body})
      user.value = null
      setCsrfToken('')
    },
    async changeRequiredPassword(body) {
      const result = await request('/auth/change-required-password',{method:'POST',body})
      setSession(result)
      setCsrfToken(result.csrfToken)
    },
  }
}
