// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import type { Proof } from '@/proof/records'
import {
  addCitation,
  addErratum,
  createBulletin,
  createReplacementBulletin,
  loadBulletins,
  publishBulletin,
  recordCitationCorrection,
  resetBulletinStoreForTest,
  saveBulletinDraft,
} from '../store'
import { blockingStaleCitations, buildTraceRows, citationSourceState } from '../trace'
import type { BulletinCitation } from '../types'

function makeProof(overrides: Partial<Proof> = {}): Proof {
  return {
    id: 'proof-1',
    paper: 'QX-2026-01',
    number: '3',
    body: '<p>题干<em>重点</em></p><ol><li>甲</li><li>乙</li></ol>',
    audience: '考生',
    note: '内部备注：命题意图保密',
    status: '准印',
    enteredAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  }
}

function makeCitation(overrides: Partial<BulletinCitation> = {}): BulletinCitation {
  return {
    id: 'cite-1',
    proofId: 'proof-1',
    paper: 'QX-2026-01',
    number: '3',
    audience: '考生',
    sourceBodySnapshot: makeProof().body,
    quotedTextSnapshot: '题干重点甲乙',
    citedAt: '2026-12-02T00:00:00.000Z',
    sourceStatusAtCite: '准印',
    ...overrides,
  }
}

beforeEach(() => {
  resetBulletinStoreForTest()
})

describe('bulletin store 迁移与保存', () => {
  it('首次加载迁移出一份待发布简报', () => {
    const list = loadBulletins()
    expect(list).toHaveLength(1)
    expect(list[0].id).toBe('bulletin-legacy')
    expect(list[0].status).toBe('draft')
    expect(list[0].body).toContain('北岭步道开放')
  })

  it('保存与发布落盘并改变状态', () => {
    const created = createBulletin({ title: '青溪中学简报', body: '<p>原文</p>' })
    expect(created.status).toBe('draft')
    const saved = saveBulletinDraft(created.id, { title: '青溪中学开放日', body: '<p>新文</p>' })
    expect(saved.find((b) => b.id === created.id)?.title).toBe('青溪中学开放日')
    const published = publishBulletin(created.id)
    const target = published.find((b) => b.id === created.id)
    expect(target?.status).toBe('published')
    expect(target?.publishedAt).toBeTruthy()
  })
})

describe('退回与引文办理', () => {
  it('题稿退回后引文状态失效，待发稿更正前被发布守卫拦截', () => {
    const draft = createBulletin({ title: '待发稿', body: '<p>题干重点甲乙</p>' })
    addCitation(draft.id, makeCitation())
    const returned = makeProof({ status: '退回' })
    const bullets = loadBulletins()
    const target = bullets.find((b) => b.id === draft.id)!
    const state = citationSourceState(target.citations[0], [returned])
    expect(state.stale).toBe(true)
    expect(state.sourceStatus).toBe('退回')
    expect(blockingStaleCitations(target, [returned])).toHaveLength(1)

    recordCitationCorrection(
      draft.id,
      'cite-1',
      { originalText: '题干重点甲乙', correctedText: '题干<em>更正重点</em>丙丁', note: '按确认稿更正' },
      '<p>题干<em>更正重点</em>丙丁</p>',
      'body-replaced',
    )
    const after = loadBulletins().find((b) => b.id === draft.id)!
    expect(after.citations[0].correction?.correctedText).toContain('更正重点')
    expect(after.body).toContain('更正重点')
    expect(blockingStaleCitations(after, [returned])).toHaveLength(0)
    // 失效事实仍由来源状态驱动，卡片提示不会因更正而消失。
    expect(citationSourceState(after.citations[0], [returned]).stale).toBe(true)
  })

  it('已发布简报补勘误后，回查行标记为 erratum 且指向原引文', () => {
    const issued = createBulletin({ title: '已出具简报', body: '<p>题干重点甲乙</p>' })
    publishBulletin(issued.id)
    addCitation(issued.id, makeCitation())
    addErratum(issued.id, {
      citationId: 'cite-1',
      originalQuote: '题干重点甲乙',
      sourceRef: '试卷 QX-2026-01 · 第 3 题 · 校样 proof-1',
      text: '原题已退回，原引文失效，特此勘误。',
      correctedText: '题干重点丙丁',
    })
    const rows = buildTraceRows(loadBulletins(), [makeProof({ status: '退回' })])
    const row = rows.find((r) => r.citation.id === 'cite-1')!
    expect(row.disposition).toBe('erratum')
    expect(row.erratum?.text).toContain('勘误')
    expect(row.erratum?.originalQuote).toBe('题干重点甲乙')
  })

  it('整份替换后旧版标记 replaced，回查能区分 replacement 并找到替代简报', () => {
    const old = createBulletin({ title: '旧简报', body: '<p>题干重点甲乙</p>' })
    publishBulletin(old.id)
    addCitation(old.id, makeCitation())
    const outcome = createReplacementBulletin({
      oldId: old.id,
      title: '旧简报（替代版）',
      body: '<p>题干重点丙丁</p>',
      citationId: 'cite-1',
      correctedText: '题干重点丙丁',
    })
    expect(outcome.oldBulletin.status).toBe('replaced')
    expect(outcome.oldBulletin.replacedBy).toBe(outcome.replacement.id)
    expect(outcome.replacement.status).toBe('published')
    expect(outcome.replacement.replaces).toBe(old.id)
    expect(outcome.oldBulletin.citations[0].replacementBulletinId).toBe(outcome.replacement.id)

    const rows = buildTraceRows(outcome.bulletins, [makeProof({ status: '退回' })])
    const oldRow = rows.find((r) => r.citation.id === 'cite-1')!
    expect(oldRow.disposition).toBe('replacement')
    expect(oldRow.replacement?.id).toBe(outcome.replacement.id)
    // 替代版携带续接引文，回查同一来源仍能看到新简报。
    const continuation = rows.find((r) => r.citation.originCitationId === 'cite-1')!
    expect(continuation.bulletin.id).toBe(outcome.replacement.id)
  })

  it('有效引用标记为 active；缺失校样记录视为失效', () => {
    const draft = createBulletin({ title: '正常稿', body: '' })
    addCitation(draft.id, makeCitation())
    const rows = buildTraceRows(loadBulletins(), [makeProof({ status: '准印' })])
    expect(rows[0].disposition).toBe('active')
    const missing = citationSourceState(loadBulletins()[1].citations[0], [])
    expect(missing.stale).toBe(true)
    expect(missing.sourceStatus).toBe('missing')
  })
})
