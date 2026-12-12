import type { Directive } from 'vue'
import { renderPublicText, type PublicProfile } from './visible-text'

export interface PublicTextBindingValue {
  source: string
  profile: PublicProfile
}

/**
 * v-public-text：把不可信 HTML 按指定入口口径清洗后直接渲染到宿主元素内，
 * 清洗后的标签是宿主的直接子节点（与旧版 renderBulletin/article.innerHTML
 * 校样预览的 DOM 契约一致），不额外包裹一层 div。
 *
 * 用法：<article v-public-text="{ source: body, profile: 'bulletin' }"></article>
 */
export const publicTextDirective: Directive<HTMLElement, PublicTextBindingValue> = {
  mounted(el, binding) {
    const value = binding.value
    if (value) renderPublicText(el, value.source ?? '', value.profile)
  },
  updated(el, binding) {
    const next = binding.value
    const prev = binding.oldValue as PublicTextBindingValue | undefined
    if (!next) return
    if (!prev || prev.source !== next.source || prev.profile !== next.profile) {
      renderPublicText(el, next.source ?? '', next.profile)
    }
  },
}
