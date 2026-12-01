import { defineConfig } from 'vitepress'
import { readGuide, navigationSidebar, guideMarkdownOptions } from '../scripts/guide-lib.mjs'

export default defineConfig(async () => {
  const target = process.env.JIEYU_GUIDE_TARGET ?? 'preview'
  const { manifest, updates } = await readGuide()
  const preview = target === 'preview'
  const groups = navigationSidebar(manifest, preview) ?? []
  const latest = updates.batches[0]?.changes ?? []
  const escape = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const item = (a) => {
    const changes = latest.filter((c) => c.articleId === a.id)
    const label = changes.some((c) => ['new', 'tutorial'].includes(c.kind)) ? '新增' : '已更新'
    return { text: escape((a.id === 'home' ? '说明首页' : a.title)) + (a.state === 'draft' ? '（待核对）' : '') + (changes.length ? `<span class="guide-update-label ${label === '新增' ? 'is-new' : ''}">${label}</span>` : ''), link: a.url }
  }
  const sidebar = groups.map((group) => ({ text: group.label, items: group.articles.map(item) }))
  if (preview) {
    const placed = new Set(groups.flatMap((group) => group.articles.map((article) => article.id)))
    const drafts = manifest.articles.filter((article) => article.state === 'draft' && !article.source.startsWith('en/') && !placed.has(article.id))
    if (drafts.length) sidebar.push({ text: '待核对', items: drafts.map(item) })
  }
  return {
    title: '解语使用说明',
    description: '解语桌面应用的使用说明。',
    lang: 'zh-CN',
    base: target === 'desktop' ? '/' : '/Jieyu/',
    srcDir: target === 'preview' ? 'src' : `.vitepress/staged/${target}`,
    outDir: target === 'preview' ? '.vitepress/dist' : `.vitepress/dist/${target}`,
    cacheDir: `.vitepress/cache/${target}`,
    markdown: guideMarkdownOptions,
    lastUpdated: false,
    // Desktop help follows the app theme (?theme=light|dark from the main process) and has no switch of its own.
    ...(target === 'desktop' ? {
      appearance: false,
      head: [['script', {}, "try{var k='jieyu-help-theme',q=new URLSearchParams(location.search).get('theme');if(q==='light'||q==='dark')sessionStorage.setItem(k,q);document.documentElement.classList.toggle('dark',sessionStorage.getItem(k)==='dark')}catch(e){}"]]
    } : {}),
    cleanUrls: false,
    // Embedded desktop help drops the top bar (site title, nav link); search moves into the sidebar.
    ...(target === 'desktop' ? { transformPageData(pageData) { pageData.frontmatter.navbar = false } } : {}),
    themeConfig: {
      i18nRouting: false,
      guideUpdates: updates,
      search: {
        provider: 'local',
        options: {
          disableQueryPersistence: true,
          translations: {
            button: { buttonText: '搜索说明', buttonAriaLabel: '搜索使用说明' },
            modal: { noResultsText: '没有找到相关说明，请尝试其他关键词。', displayDetails: '显示详细内容', resetButtonTitle: '清空搜索', backButtonTitle: '关闭搜索' }
          }
        }
      },
      outline: { label: '本页目录', level: [2, 3] },
      docFooter: { prev: '上一篇', next: '下一篇' },
      sidebarMenuLabel: '说明目录', returnToTopLabel: '回到顶部',
      darkModeSwitchLabel: '外观', lightModeSwitchTitle: '切换到浅色', darkModeSwitchTitle: '切换到深色',
      langMenuLabel: '语言',
      nav: [{ text: '使用说明', link: '/' }],
      sidebar,
      footer: { message: target === 'preview' ? '开发预览：标为待核对的页面不作为已验证的桌面教程。' : '请以当前安装版本的可用功能为准。' },
      // Desktop help only: visible close control (returns to the inert app underneath).
      ...(target === 'desktop' ? { returnToApp: { label: '关闭使用说明' } } : {})
    },
    locales: {
      root: { label: '简体中文', lang: 'zh-CN' },
      en: { label: 'English', lang: 'en-US', themeConfig: { sidebar: [{ text: 'English', items: [{ text: 'Chinese guide', link: '/' }] }] } }
    }
  }
})
