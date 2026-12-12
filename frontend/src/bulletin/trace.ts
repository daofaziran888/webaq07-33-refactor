import { publicVisibleText } from '@/public/visible-text'
import type { Proof } from '@/proof/records'
import type { Bulletin, BulletinCitation, TraceDisposition } from './types'

export interface CitationSourceState {
  proof?: Proof
  /** 题稿当前状态；记录被删时为 missing。 */
  sourceStatus: Proof['status'] | 'missing'
  /** 原题已退回或来源记录缺失，原引文即失效（但仍保留溯源）。 */
  stale: boolean
}

export function citationSourceState(citation: BulletinCitation, proofs: Proof[]): CitationSourceState {
  const proof = proofs.find((p) => p.id === citation.proofId)
  if (!proof) return { sourceStatus: 'missing', stale: true }
  return { sourceStatus: proof.status, stale: proof.status === '退回' }
}

/** 待发稿发布前仍未办理更正的失效引文（发布守卫）。 */
export function blockingStaleCitations(bulletin: Bulletin, proofs: Proof[]): BulletinCitation[] {
  if (bulletin.status !== 'draft') return []
  return bulletin.citations.filter((c) => {
    const state = citationSourceState(c, proofs)
    return state.stale && !c.correction
  })
}

/**
 * 内容识别：简报正文可见文字中包含某份题稿的简报口径全文时，
 * 视为“正文已引用该题稿”，即便没有显式点过“引用”按钮。
 * 这保证校对员手工把同一份文本贴进简报时，退回发生后仍能核到原次来源。
 */
export function detectCitationsInBody(body: string, proofs: Proof[], existing: BulletinCitation[]): BulletinCitation[] {
  const bodyText = publicVisibleText(body, 'bulletin')
  const knownProofIds = new Set(existing.map((c) => c.proofId))
  const found: BulletinCitation[] = []
  for (const proof of proofs) {
    if (knownProofIds.has(proof.id)) continue
    const quote = publicVisibleText(proof.body, 'bulletin').trim()
    if (quote.length < 6) continue
    if (bodyText.includes(quote)) {
      found.push({
        id: `detected-${proof.id}`,
        proofId: proof.id,
        paper: proof.paper,
        number: proof.number,
        audience: proof.audience,
        sourceBodySnapshot: proof.body,
        quotedTextSnapshot: quote,
        citedAt: new Date(0).toISOString(),
        sourceStatusAtCite: proof.status,
        detected: true,
      })
    }
  }
  return found
}

export interface TraceRow {
  citation: BulletinCitation
  bulletin: Bulletin
  state: CitationSourceState
  disposition: TraceDisposition
  /** 若办理为勘误，对应的勘误记录。 */
  erratum?: Bulletin['errata'][number]
  /** 若办理为整份替换，替代简报。 */
  replacement?: Bulletin
  /** 该行是否为替代简报中的续接引文。 */
  continuation: boolean
}

/**
 * 汇总所有简报中的原引文及其办理结果，供“原引文回查”：
 * 后来者据此区分领取的是勘误还是整份替换。
 */
export function buildTraceRows(bulletins: Bulletin[], proofs: Proof[]): TraceRow[] {
  const rows: TraceRow[] = []
  const byId = new Map(bulletins.map((b) => [b.id, b]))
  for (const bulletin of bulletins) {
    for (const citation of bulletin.citations) {
      const state = citationSourceState(citation, proofs)
      const erratum = citation.erratumId ? bulletin.errata.find((e) => e.id === citation.erratumId) : undefined
      let replacement: Bulletin | undefined
      if (citation.replacementBulletinId) replacement = byId.get(citation.replacementBulletinId)
      if (!replacement && bulletin.replacedBy) replacement = byId.get(bulletin.replacedBy)

      let disposition: TraceDisposition
      if (erratum) disposition = 'erratum'
      else if (replacement) disposition = 'replacement'
      else if (citation.correction && bulletin.status === 'published') disposition = 'draft-corrected-published'
      else if (citation.correction && bulletin.status === 'draft') disposition = 'draft-corrected-pending'
      else if (state.stale) disposition = bulletin.status === 'draft' ? 'pending-correction' : 'stale-unhandled'
      else disposition = 'active'

      rows.push({
        citation,
        bulletin,
        state,
        disposition,
        erratum,
        replacement,
        continuation: Boolean(citation.originCitationId),
      })
    }
  }
  // 替代简报里的续接引文复制自旧引文：继承原引文的办理结论，
  // 让回查者在任一条记录上都能看清这是“整份替换”链的一部分。
  const byCitationId = new Map(rows.map((row) => [row.citation.id, row]))
  for (const row of rows) {
    const originId = row.citation.originCitationId
    if (!originId) continue
    const origin = byCitationId.get(originId)
    if (!origin) continue
    if (row.disposition === 'active' || row.disposition === 'pending-correction' || row.disposition === 'stale-unhandled') {
      row.disposition = origin.disposition === 'erratum' ? 'erratum' : 'replacement'
      row.replacement = origin.replacement ?? row.replacement
      row.erratum = origin.erratum ?? row.erratum
    }
  }
  return rows.sort((a, b) => b.bulletin.updatedAt.localeCompare(a.bulletin.updatedAt))
}

export const DISPOSITION_LABEL: Record<TraceDisposition, string> = {
  active: '引用有效',
  'draft-corrected-pending': '草稿已更正·待首次发布',
  'draft-corrected-published': '草稿更正后首次发布',
  'pending-correction': '失效引用待更正',
  erratum: '已补勘误',
  replacement: '已整份替换',
  'stale-unhandled': '失效引用尚未办理',
}
