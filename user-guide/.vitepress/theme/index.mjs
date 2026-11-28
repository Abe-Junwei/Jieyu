import DefaultTheme from 'vitepress/theme'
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

function placeReturnControl(cfg) {
  if (!cfg?.label) return
  const title = document.querySelector('.VPNavBar .VPNavBarTitle')
  if (!title?.parentElement || document.querySelector('.jieyu-return-app')) return
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'jieyu-return-app'
  button.textContent = cfg.label
  button.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    window.close()
  })
  title.parentElement.insertBefore(button, title)
}

export default {
  extends: DefaultTheme,
  enhanceApp({ siteData }) {
    if (typeof document === 'undefined') return
    const syncTheme = () => {
      document.documentElement.dataset.theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light'
    }
    syncTheme()
    new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

    const cfg = () => siteData.value.themeConfig?.returnToApp
    const syncReturn = () => placeReturnControl(cfg())
    syncReturn()
    new MutationObserver(syncReturn).observe(document.body, { childList: true, subtree: true })
  }
}
