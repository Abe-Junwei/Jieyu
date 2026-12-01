import { guideUpdateIcons } from './guideUpdateIcons.mjs'
import { groupUpdateBatches, updateKindLabels as labels } from './guideUpdateData.mjs'
import { computed, h, onMounted, ref } from 'vue'
import { useData, useRoute, withBase } from 'vitepress'
import { currentReceipt } from './guideUpdateReceipt.mjs'
export const GuideUpdates = {
  setup() {
    const { theme } = useData()
    const route = useRoute()
    const requested = ref(null)
    onMounted(() => { requested.value = currentReceipt()?.ids ?? null })
    const history = computed(() => route.path.endsWith('/update-history.html'))
    const batches = computed(() => {
      const all = theme.value.guideUpdates?.batches ?? []
      if (history.value) return groupUpdateBatches(all)
      if (requested.value?.length) return groupUpdateBatches(all.map((b) => ({ ...b, changes: b.changes.filter((c) => requested.value.includes(c.id)) })).filter((b) => b.changes.length))
      return groupUpdateBatches(all.slice(0, 1))
    })
    return () => h('div', { class: 'guide-updates' }, [
      ...batches.value.map((b) => h('section', { key: b.id, class: 'guide-update-batch' }, [
        h('h2', { id: b.id }, b.version + ' · 开发更新'),
        h('p', { class: 'guide-update-date' }, b.date),
        ...b.changes.map((c) => h('article', { key: c.id, 'data-update-id': c.id, class: 'guide-update-item' }, [
          h('span', { class: 'guide-update-label guide-update-type ' + (['new', 'tutorial'].includes(c.kind) ? 'is-new' : '') }, [guideUpdateIcons[c.kind] ? h('span', { class: 'guide-update-type-icon', 'aria-hidden': 'true', innerHTML: guideUpdateIcons[c.kind] }) : null, h('span', labels[c.kind])]),
          h('h3', { id: c.id }, c.title), h('p', c.summary),
          h('a', { href: withBase(c.url) }, '查看' + (c.articleId === 'getting-started' ? '快速开始' : c.articleId === 'save-recovery' ? '保存与恢复' : '内置说明') + ' →')
        ]))
      ])),
      !batches.value.length ? h('p', '暂无已确认的更新。') : null,
      h('nav', { class: 'guide-update-links', 'aria-label': '更新导航' }, [
        h('a', { href: withBase(history.value ? '/updates.html' : '/update-history.html') }, history.value ? '查看最近更新 →' : '查看全部更新历史 →'),
        h('a', { href: withBase('/') }, '进入完整使用说明 →')
      ])
    ])
  }
}
