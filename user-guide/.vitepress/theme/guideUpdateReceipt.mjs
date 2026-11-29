import { nextTick, onMounted, onUnmounted, watch } from 'vue'
import { useRoute } from 'vitepress'
const KEY = 'jieyu-help-update-receipt'

export function currentReceipt() {
  if (typeof window === 'undefined' || location.protocol !== 'jieyu-help:') return null
  try {
    const q = new URLSearchParams(location.search)
    if (q.has('receipt')) sessionStorage.setItem(KEY, JSON.stringify({
      token: q.get('receipt'), ids: (q.get('unread') || '').split(',').filter(Boolean),
      features: (q.get('features') || '').split(',').filter(Boolean)
    }))
    return JSON.parse(sessionStorage.getItem(KEY) || 'null')
  } catch { return null }
}
function send(receipt, action, values) {
  const url = new URL('jieyu-help://local/' + action)
  url.searchParams.set('receipt', receipt.token)
  for (const [key, value] of Object.entries(values)) url.searchParams.set(key, value)
  return fetch(url.href, { method: 'POST' }).then((response) => { if (!response.ok) throw new Error('Update confirmation refused') })
}
/** Host validates the active view, source page, token and loaded snapshot. No project bridge. */
export const GuideUpdateReceipt = {
  setup() {
    const route = useRoute()
    const sent = new Set()
    const confirm = async () => {
      await nextTick()
      await new Promise((resolve) => requestAnimationFrame(resolve))
      const receipt = currentReceipt()
      if (!receipt?.token || !document.querySelector('.vp-doc h1')) return
      if (location.pathname.endsWith('/updates.html') || location.pathname.endsWith('/update-history.html')) {
        const ids = [...document.querySelectorAll('[data-update-id]')].map((n) => n.getAttribute('data-update-id')).filter((id) => receipt.ids.includes(id))
        const key = receipt.token + ':updates:' + ids.join(',')
        if (ids.length && !sent.has(key)) { sent.add(key); void send(receipt, '__updates_viewed__', { ids: ids.join(',') }).catch(() => sent.delete(key)) }
      } else if (location.pathname.endsWith('/getting-started.html') && location.hash === '#import' && document.querySelector('#import') && receipt.features.includes('quick-start-guide')) {
        const key = receipt.token + ':quick-start-guide'
        if (!sent.has(key)) { sent.add(key); void send(receipt, '__feature_opened__', { feature: 'quick-start-guide' }).catch(() => sent.delete(key)) }
      }
    }
    onMounted(() => { void confirm(); window.addEventListener('hashchange', confirm) })
    onUnmounted(() => window.removeEventListener('hashchange', confirm))
    watch(() => route.path, confirm)
    return () => null
  }
}
