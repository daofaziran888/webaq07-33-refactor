import { buildPublicFragment, publicHTML } from '@/public/visible-text'

/**
 * 印制校样口径：保留段落、强调与题目选项列表（OL/UL/LI）。
 * 具体清洗规则统一收在 @/public/visible-text，与现场简报共用同一实现，
 * 仅标签口径不同。
 */
export function proofBody(source: string): DocumentFragment {
  return buildPublicFragment(source, 'proof')
}

export function proofHTML(source: string): string {
  return publicHTML(source, 'proof')
}
