import type { Bulletin, BulletinCitation, BulletinErratum, BulletinEvent, BulletinStatus } from './types'

/**
 * 现场简报本地数据层。
 * 与印制校样共用同一个浏览器 localStorage 环境，但使用独立键，
 * 引用通过 proofId 关联 exam-proof-desk:print-proof-v1 的校样记录。
 */
export const BULLETIN_KEY = 'exam-proof-desk:bulletins-v1'
/** 旧版单页简报（desk.js）使用的键，首次打开新编辑台时迁移为一份待发稿。 */
export const LEGACY_BULLETIN_KEY = 'field-bulletin'
/** 从印制校样入口“引用到现场简报”时跨页面传递的一次性意图。 */
export const CITATION_INTENT_KEY = 'exam-proof-desk:citation-intent-v1'

export function nowISO(): string {
  return new Date().toISOString()
}

class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  get length(): number {
    return this.map.size
  }
  clear(): void {
    this.map.clear()
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null
  }
  removeItem(key: string): void {
    this.map.delete(key)
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value))
  }
}

let memoryStorage: MemoryStorage | null = null

function storage(): Storage | null {
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
  const globalStorage = (globalThis as { localStorage?: Storage }).localStorage
  if (globalStorage) return globalStorage
  // 非浏览器环境（如 vitest node）使用内存存储，便于数据层单测。
  if (!memoryStorage) memoryStorage = new MemoryStorage()
  return memoryStorage
}

/** 仅供单元测试重置内存存储。 */
export function resetBulletinStoreForTest(): void {
  memoryStorage = new MemoryStorage()
}

export function uid(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  return `${prefix}-${random}`
}

function event(type: BulletinEvent['type'], detail: string, at = nowISO()): BulletinEvent {
  return { id: uid('evt'), at, type, detail }
}

function normalizeBulletin(raw: unknown): Bulletin | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Partial<Bulletin>
  if (typeof value.id !== 'string' || typeof value.body !== 'string') return null
  return {
    id: value.id,
    title: typeof value.title === 'string' ? value.title : '现场简报',
    body: value.body,
    status: (['draft', 'published', 'replaced'] as BulletinStatus[]).includes(value.status as BulletinStatus)
      ? (value.status as BulletinStatus)
      : 'draft',
    citations: Array.isArray(value.citations) ? (value.citations as BulletinCitation[]) : [],
    errata: Array.isArray(value.errata) ? (value.errata as BulletinErratum[]) : [],
    history: Array.isArray(value.history) ? (value.history as BulletinEvent[]) : [],
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : nowISO(),
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : nowISO(),
    publishedAt: value.publishedAt,
    replaces: value.replaces,
    replacedBy: value.replacedBy,
  }
}

export function loadBulletins(): Bulletin[] {
  const store = storage()
  if (!store) return []
  const raw = store.getItem(BULLETIN_KEY)
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown
      if (Array.isArray(parsed)) {
        return parsed.map(normalizeBulletin).filter((b): b is Bulletin => b !== null)
      }
    } catch {
      // 损坏数据不致命，落到迁移/新建流程。
    }
  }
  const legacy = store.getItem(LEGACY_BULLETIN_KEY)
  const initialBody = legacy ?? '<p>北岭步道开放</p>'
  const first: Bulletin = {
    id: 'bulletin-legacy',
    title: '现场简报',
    body: initialBody,
    status: 'draft',
    citations: [],
    errata: [],
    history: [
      event('created', legacy ? '从旧版现场简报草稿（field-bulletin）迁移' : '初始化现场简报待发稿'),
    ],
    createdAt: nowISO(),
    updatedAt: nowISO(),
  }
  persistBulletins([first])
  return [first]
}

export function persistBulletins(bulletins: Bulletin[]): void {
  const store = storage()
  if (!store) return
  store.setItem(BULLETIN_KEY, JSON.stringify(bulletins))
}

/** 同步旧键，保证仍读取 field-bulletin 的旧入口/外部核对拿到最近保存的正文。 */
export function mirrorLegacyBody(body: string): void {
  const store = storage()
  if (store) store.setItem(LEGACY_BULLETIN_KEY, body)
}

export function getBulletin(id: string, bulletins: Bulletin[] = loadBulletins()): Bulletin | undefined {
  return bulletins.find((b) => b.id === id)
}

export function createBulletin(init: { title?: string; body?: string } = {}): Bulletin {
  const at = nowISO()
  const bulletin: Bulletin = {
    id: uid('bulletin'),
    title: init.title?.trim() || '现场简报',
    body: init.body ?? '',
    status: 'draft',
    citations: [],
    errata: [],
    history: [event('created', '新建现场简报待发稿', at)],
    createdAt: at,
    updatedAt: at,
  }
  const bulletins = loadBulletins()
  bulletins.push(bulletin)
  persistBulletins(bulletins)
  return bulletin
}

function mutate(id: string, recipe: (bulletin: Bulletin) => void): Bulletin[] {
  const bulletins = loadBulletins()
  const bulletin = bulletins.find((b) => b.id === id)
  if (!bulletin) throw new Error('找不到这份简报')
  recipe(bulletin)
  bulletin.updatedAt = nowISO()
  persistBulletins(bulletins)
  return bulletins
}

export function saveBulletinDraft(
  id: string,
  patch: { title?: string; body?: string },
): Bulletin[] {
  return mutate(id, (b) => {
    if (typeof patch.title === 'string') b.title = patch.title.trim() || '现场简报'
    if (typeof patch.body === 'string') b.body = patch.body
    b.history.push(event('saved', '保存简报草稿'))
    mirrorLegacyBody(b.body)
  })
}

export function publishBulletin(id: string): Bulletin[] {
  return mutate(id, (b) => {
    if (b.status === 'published') return
    b.status = 'published'
    b.publishedAt = nowISO()
    b.history.push(event('published', '简报首次发布'))
    mirrorLegacyBody(b.body)
  })
}

export function addCitation(id: string, citation: BulletinCitation): Bulletin[] {
  return mutate(id, (b) => {
    b.citations.push(citation)
    b.history.push(event('citation-added', `引用题稿：${citation.paper} 第 ${citation.number} 题`))
  })
}

export function confirmDetectedCitation(id: string, citationId: string): Bulletin[] {
  return mutate(id, (b) => {
    const citation = b.citations.find((c) => c.id === citationId)
    if (citation) {
      citation.detected = false
      b.history.push(event('citation-confirmed', `确认正文引用来源：${citation.paper} 第 ${citation.number} 题`))
    }
  })
}

export function recordCitationCorrection(
  id: string,
  citationId: string,
  correction: Omit<NonNullable<BulletinCitation['correction']>, 'id' | 'applied' | 'at'> & { id?: string },
  nextBody: string,
  applied: 'body-replaced' | 'appended',
): Bulletin[] {
  const record: NonNullable<BulletinCitation['correction']> = {
    originalText: correction.originalText,
    correctedText: correction.correctedText,
    note: correction.note,
    id: correction.id ?? uid('cor'),
    at: nowISO(),
    applied,
  }
  return mutate(id, (b) => {
    const citation = b.citations.find((c) => c.id === citationId)
    if (!citation) throw new Error('找不到该条原引文')
    citation.correction = record
    citation.detected = false
    b.body = nextBody
    b.history.push(
      event(
        'citation-corrected',
        `从原引文（${citation.paper} 第 ${citation.number} 题）办理更正：${record.correctedText.slice(0, 40)}`,
      ),
    )
    mirrorLegacyBody(b.body)
  })
}

export function addErratum(
  id: string,
  erratumInput: Omit<BulletinErratum, 'id' | 'at'>,
): Bulletin[] {
  const erratum: BulletinErratum = { ...erratumInput, id: uid('err'), at: nowISO() }
  return mutate(id, (b) => {
    if (b.status !== 'published') throw new Error('只有已出具的简报才能补勘误')
    b.errata.push(erratum)
    const citation = b.citations.find((c) => c.id === erratum.citationId)
    if (citation) citation.erratumId = erratum.id
    b.history.push(event('erratum-added', `为原引文（${erratum.sourceRef}）补勘误`))
  })
}

/**
 * 用一份经确认的替代简报整份替换旧简报：
 * 新简报直接发布并反向链接旧版，旧版标记 replaced 并指向新版。
 */
export function createReplacementBulletin(input: {
  oldId: string
  title: string
  body: string
  citationId: string
  correctedText?: string
}): { bulletins: Bulletin[]; oldBulletin: Bulletin; replacement: Bulletin } {
  const bulletins = loadBulletins()
  const old = bulletins.find((b) => b.id === input.oldId)
  if (!old) throw new Error('找不到被替换的旧简报')
  const targetCitation = old.citations.find((c) => c.id === input.citationId)
  const at = nowISO()
  const replacement: Bulletin = {
    id: uid('bulletin'),
    title: input.title.trim() || `${old.title}（替代版）`,
    body: input.body,
    status: 'published',
    citations: old.citations.map((c) => ({
      ...c,
      id: uid('cite'),
      detected: false,
      correction: undefined,
      erratumId: undefined,
      replacementBulletinId: undefined,
      originCitationId: c.id,
    })),
    errata: [],
    history: [
      event('created', `作为《${old.title}》的经确认替代简报创建并发布`, at),
      event('replacement-created', `整份替代旧简报 ${old.id}`, at),
    ],
    createdAt: at,
    updatedAt: at,
    publishedAt: at,
    replaces: old.id,
  }
  old.status = 'replaced'
  old.replacedBy = replacement.id
  old.updatedAt = at
  old.history.push(event('replaced-by', `已被替代简报《${replacement.title}》整份替换`, at))
  if (targetCitation) targetCitation.replacementBulletinId = replacement.id
  bulletins.push(replacement)
  persistBulletins(bulletins)
  return { bulletins, oldBulletin: old, replacement }
}

export function readCitationIntent(): string | null {
  const store = storage()
  if (!store) return null
  const raw = store.getItem(CITATION_INTENT_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as { proofId?: string }
    return typeof parsed.proofId === 'string' ? parsed.proofId : null
  } catch {
    return null
  }
}

export function clearCitationIntent(): void {
  const store = storage()
  store?.removeItem(CITATION_INTENT_KEY)
}

export function writeCitationIntent(proofId: string): void {
  const store = storage()
  store?.setItem(CITATION_INTENT_KEY, JSON.stringify({ proofId, at: nowISO() }))
}
