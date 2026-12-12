/**
 * 两个公开入口共用的“公开文字渲染”口径。
 *
 * - bulletin（现场简报，/desk.html）：只公开段落、换行与强调
 *   （P / BR / EM / STRONG），题目选项列表不保留列表结构，列表条目按
 *   既有行为展开为可见文句。
 * - proof（印制校样，/print-proofs）：在简报口径之外还保留题目选项列表
 *   （OL / UL / LI）。
 *
 * 两条口径对应两处既有行为，必须同时保留、互不替代。
 *
 * 安全与“只公开真正公开的文字”：
 * 1. 只复制白名单标签与文本节点，重新创建元素，绝不复制任何属性
 *    （style / class / data-* / title 等装饰或内部标记都不会进入公开 DOM）；
 * 2. 白名单之外的元素按“展开子节点”处理，内部备注是独立字段、
 *    根本不进入题稿正文渲染；
 * 3. 整个过程只做 DOM 构造，不使用 innerHTML 注入用户文本。
 */

export type PublicProfile = 'bulletin' | 'proof'

export const PUBLIC_PROFILES: Record<PublicProfile, { label: string; tags: readonly string[] }> = {
  bulletin: {
    label: '现场简报',
    tags: ['P', 'BR', 'EM', 'STRONG'],
  },
  proof: {
    label: '印制校样',
    tags: ['P', 'BR', 'EM', 'STRONG', 'OL', 'UL', 'LI'],
  },
}

const PROFILE_TAGS: Record<PublicProfile, ReadonlySet<string>> = {
  bulletin: new Set(PUBLIC_PROFILES.bulletin.tags),
  proof: new Set(PUBLIC_PROFILES.proof.tags),
}

function appendSourceNode(sourceNode: Node, output: Node, allowed: ReadonlySet<string>): void {
  for (const child of Array.from(sourceNode.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      output.appendChild(document.createTextNode((child as Text).data ?? ''))
      continue
    }
    // 注释、处理指令等非元素节点一律丢弃。
    if (child.nodeType !== Node.ELEMENT_NODE) continue

    const element = child as Element
    if (allowed.has(element.tagName)) {
      // 刻意只创建同名元素并复制子节点：属性（装饰样式、data 标记等）不携带。
      const clean = document.createElement(element.tagName.toLowerCase())
      appendSourceNode(element, clean, allowed)
      output.appendChild(clean)
    } else {
      // 非白名单元素（例如简报口径下的 OL/UL/LI，或带装饰属性的容器）
      // 不产生标签与属性，只把其中的可见内容展开到当前输出。
      appendSourceNode(element, output, allowed)
    }
  }
}

/** 把 source 按指定入口口径清洗成一个 DocumentFragment。 */
export function buildPublicFragment(source: string, profile: PublicProfile): DocumentFragment {
  const template = document.createElement('template')
  template.innerHTML = source
  const fragment = document.createDocumentFragment()
  appendSourceNode(template.content, fragment, PROFILE_TAGS[profile])
  return fragment
}

/** 用清洗后的公开 DOM 整体替换 container 的内容。 */
export function renderPublicText(container: HTMLElement, source: string, profile: PublicProfile): void {
  container.replaceChildren(buildPublicFragment(source, profile))
}

/** 返回清洗后的公开 HTML 字符串（属性已全部去除）。 */
export function publicHTML(source: string, profile: PublicProfile): string {
  const wrapper = document.createElement('div')
  wrapper.append(buildPublicFragment(source, profile))
  return wrapper.innerHTML
}

/** 返回清洗后公开 DOM 的纯可见文字（用于引文快照与跨入口核对）。 */
export function publicVisibleText(source: string, profile: PublicProfile): string {
  const wrapper = document.createElement('div')
  wrapper.append(buildPublicFragment(source, profile))
  return wrapper.textContent ?? ''
}
