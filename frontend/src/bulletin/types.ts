import type { ProofStatus } from '@/proof/records'

/**
 * 现场简报的发布状态：
 * - draft：待发布（草稿），可继续编辑；引用失效时必须先从原引文办理更正才能首次发布；
 * - published：已出具（已发布），之后题稿退回时走“勘误”或“整份替换”；
 * - replaced：已被一份经确认的替代简报整份替换，仅保留可查。
 */
export type BulletinStatus = 'draft' | 'published' | 'replaced'

/** 一条简报对某份已准印题稿的引用（原次来源留档）。 */
export interface BulletinCitation {
  id: string
  /** 来源校样记录 id（exam-proof-desk:print-proof-v1 中的 Proof.id）。 */
  proofId: string
  paper: string
  number: string
  audience: string
  /** 引用当时题稿的原始 HTML 输入（原样留档，含列表与属性，仅供溯源，不直接公开）。 */
  sourceBodySnapshot: string
  /** 引用当时按“现场简报”口径渲染出的可见文字（原引文，可回查）。 */
  quotedTextSnapshot: string
  citedAt: string
  /** 引用当时来源校样的状态（通常为“准印”）。 */
  sourceStatusAtCite: ProofStatus | string
  /** 正文是按相同文字自动识别出来、尚未显式确认的引用。 */
  detected?: boolean
  /** 待发稿从原引文实际办理的更正。 */
  correction?: CitationCorrection
  /** 已出具简报为该引文补出的勘误 id。 */
  erratumId?: string
  /** 该引文经“整份替换”处理时，替代简报 id。 */
  replacementBulletinId?: string
  /** 替代简报中复制出的续接引文，指回原始引文 id。 */
  originCitationId?: string
}

/** 从原简报引文发起的一次实际更正（待发稿首次发布前）。 */
export interface CitationCorrection {
  id: string
  at: string
  /** 办理时的原引文可见文字。 */
  originalText: string
  /** 编辑确认后的更正文句。 */
  correctedText: string
  note: string
  /** 更正如何落进简报正文。 */
  applied: 'body-replaced' | 'appended'
}

/** 已出具简报发给读者的勘误，指向原引文。 */
export interface BulletinErratum {
  id: string
  citationId: string
  at: string
  /** 原引文文字（快照）。 */
  originalQuote: string
  /** 原次来源坐标，如“试卷 QX-2026-01 · 第 3 题 · 校样 a1b2…”。 */
  sourceRef: string
  /** 勘误说明。 */
  text: string
  /** 确认后的正确文句（可选）。 */
  correctedText?: string
}

export type BulletinEventType =
  | 'created'
  | 'saved'
  | 'published'
  | 'citation-added'
  | 'citation-confirmed'
  | 'citation-corrected'
  | 'erratum-added'
  | 'replacement-created'
  | 'replaced-by'

export interface BulletinEvent {
  id: string
  at: string
  type: BulletinEventType
  detail: string
}

export interface Bulletin {
  id: string
  title: string
  /** 简报正文 HTML（公开渲染只走 bulletin 口径）。 */
  body: string
  status: BulletinStatus
  citations: BulletinCitation[]
  errata: BulletinErratum[]
  history: BulletinEvent[]
  createdAt: string
  updatedAt: string
  publishedAt?: string
  /** 本简报是哪一份旧简报的整份替代版。 */
  replaces?: string
  /** 本简报被哪一份新简报整份替换。 */
  replacedBy?: string
}

/** 原引文回查结果行的办理类别。 */
export type TraceDisposition =
  | 'active'
  | 'draft-corrected-pending'
  | 'draft-corrected-published'
  | 'pending-correction'
  | 'erratum'
  | 'replacement'
  | 'stale-unhandled'
