import { GuideUpdates } from './GuideUpdates.mjs'
import { GuideUpdateReceipt } from './guideUpdateReceipt.mjs'
import { h } from 'vue'
import { useData } from 'vitepress'
import DefaultTheme, { VPNavBarSearch } from 'vitepress/theme'
import MiniSearch from 'minisearch'
import { tokenizeGuideSearch } from './guideSearchTokenize.mjs'
import '../../../src/styles/tokens.css'
import './style.css'

const loadJSON = MiniSearch.loadJSON.bind(MiniSearch)
MiniSearch.loadJSON = (json, options = {}) =>
  loadJSON(json, {
    ...options,
    tokenize: tokenizeGuideSearch,
  })

const CLOSE_ICON =
  '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>'

// Desktop help close: a bare icon pinned top-right; navigating to the sentinel URL tells the main process to remove the view.
const ReturnToApp = {
  setup() {
    const { theme } = useData()
    return () => {
      const label = theme.value.returnToApp?.label
      if (!label) return null
      return h('button', {
        type: 'button',
        class: 'jieyu-return-app',
        'aria-label': label,
        title: label,
        onClick: (event) => {
          event.preventDefault()
          window.location.assign('jieyu-help://local/__return__')
        }
      }, [h('span', { class: 'jieyu-return-app-icon', innerHTML: CLOSE_ICON })])
    }
  }
}

const Layout = {
  setup() {
    const { theme } = useData()
    return () => h(DefaultTheme.Layout, null, theme.value.returnToApp
      ? {
          // Embedded desktop help has no top bar: search heads the sidebar, close sits top-right.
          'sidebar-nav-before': () => h('div', { class: 'jieyu-sidebar-search' }, [h(VPNavBarSearch)]),
          'layout-top': () => [h(ReturnToApp), h(GuideUpdateReceipt)]
        }
      : {})
  }
}

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app }) {
    app.component('GuideUpdates', GuideUpdates)
    if (typeof document === 'undefined') return
    if ('popover' in HTMLElement.prototype) document.documentElement.classList.add('guide-popover-supported')
    const syncTheme = () => {
      document.documentElement.dataset.theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light'
    }
    syncTheme()
    new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  }
}
