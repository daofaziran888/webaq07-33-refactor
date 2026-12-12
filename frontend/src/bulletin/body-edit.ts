/**
 * 把“从原引文办理的更正”实际写回简报正文 HTML。
 *
 * 引文快照文字是按简报口径清洗后拼接出的可见文本，可能跨越多个
 * <p>/<em>/<strong> 文本节点。这里用 TreeWalker 做文本节点区间替换，
 * 尽量保留原有段落与强调标签；若正文已被手工改得找不到原句，
 * 则在末尾追加一个“更正”段落，保证更正结果一定能在公开 DOM 复核。
 */
export function replaceCitationText(
  bodyHTML: string,
  originalText: string,
  correctedText: string,
): { html: string; applied: 'body-replaced' | 'appended' } {
  if (!originalText.trim()) {
    return { html: appendCorrectionParagraph(bodyHTML, correctedText), applied: 'appended' }
  }

  const template = document.createElement('template')
  template.innerHTML = bodyHTML
  const root = template.content

  interface Segment {
    node: Text
    start: number
    end: number
  }
  const segments: Segment[] = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let combined = ''
  let node = walker.nextNode() as Text | null
  while (node) {
    const start = combined.length
    combined += node.data
    segments.push({ node, start, end: combined.length })
    node = walker.nextNode() as Text | null
  }

  const index = combined.indexOf(originalText)
  if (index >= 0) {
    const end = index + originalText.length
    const startSegment = segments.find((s) => s.start <= index && index < s.end) ?? segments[0]
    const endSegment = segments.find((s) => s.start < end && end <= s.end) ?? segments[segments.length - 1]
    const localStart = index - startSegment.start
    const localEnd = end - endSegment.start

    if (startSegment.node === endSegment.node) {
      const textNode = startSegment.node
      textNode.data = textNode.data.slice(0, localStart) + correctedText + textNode.data.slice(localEnd)
    } else {
      startSegment.node.data = startSegment.node.data.slice(0, localStart) + correctedText
      for (const segment of segments) {
        if (segment.start >= startSegment.end && segment.end <= endSegment.start) {
          segment.node.data = ''
        }
      }
      endSegment.node.data = endSegment.node.data.slice(localEnd)
    }

    const wrapper = document.createElement('div')
    wrapper.append(root)
    return { html: wrapper.innerHTML, applied: 'body-replaced' }
  }

  return { html: appendCorrectionParagraph(bodyHTML, correctedText), applied: 'appended' }
}

function appendCorrectionParagraph(bodyHTML: string, correctedText: string): string {
  const wrapper = document.createElement('div')
  wrapper.innerHTML = bodyHTML
  const paragraph = document.createElement('p')
  paragraph.className = 'correction-line'
  paragraph.textContent = `更正：${correctedText}`
  wrapper.append(paragraph)
  return wrapper.innerHTML
}
