// 旧版现场简报渲染入口（/bulletin.js）保留为兼容包装。
// 两处公开渲染已收拢到 src/public/visible-text.ts，这里固定使用 bulletin 口径：
// 只保留 P / BR / EM / STRONG，列表按既有行为展开、不保留列表结构与任何属性。
import { renderPublicText } from './src/public/visible-text'

/** @param {HTMLElement} article 公开渲染容器 */
export function renderBulletin(article, text) {
  renderPublicText(article, typeof text === 'string' ? text : '', 'bulletin')
}
