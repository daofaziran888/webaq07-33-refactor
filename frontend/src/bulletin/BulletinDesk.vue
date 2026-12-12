<template>
  <div class="bulletin-desk">
    <header class="desk-header">
      <div class="desk-heading">
        <h1>现场简报编辑台</h1>
        <p class="desk-sub">
          收拢两个公开入口的渲染口径：<strong>现场简报保留段落与强调</strong>；
          <strong>印制校样还允许题目选项列表</strong>。同一份带列表的文本在两处显示不同，属既定行为。
        </p>
      </div>
      <nav class="desk-entry-nav" aria-label="入口切换">
        <a class="btn" href="/">返回工作台</a>
        <a class="btn primary" href="/print-proofs">打开印制校样</a>
      </nav>
    </header>

    <p v-if="message" :class="['desk-message', `is-${messageKind}`]" role="status" data-testid="desk-message">
      {{ message }}
    </p>

    <div
      v-if="staleCitations.length"
      class="stale-summary"
      role="alert"
      data-testid="stale-summary"
    >
      <strong>存在 {{ staleCitations.length }} 条已经失效的引用：</strong>
      <span v-for="c in staleCitations" :key="c.id" class="stale-summary-item">
        试卷 {{ c.paper }} · 第 {{ c.number }} 题（{{ stateFor(c).sourceStatus }}）
      </span>
      <span class="stale-summary-hint">原引文保留可查；待发稿须从原引文办理更正后才能首次发布。</span>
    </div>

    <div class="desk-grid">
      <section class="panel editor-panel" ref="editorPanelRef" aria-labelledby="editor-title">
        <div class="panel-head-row">
          <h2 id="editor-title">简报正文与保存</h2>
          <label class="switch-field">
            <span>切换文稿</span>
            <select id="bulletin-switch" v-model="currentId" data-testid="bulletin-switch">
              <option v-for="b in bulletinsSorted" :key="b.id" :value="b.id">
                {{ b.title }}（{{ statusLabel(b.status) }}）
              </option>
            </select>
          </label>
        </div>

        <label class="field title-field">
          <span>简报标题</span>
          <input id="bulletin-title" v-model="form.title" type="text" maxlength="80" data-testid="bulletin-title" />
        </label>

        <label class="field body-field">
          <span>
            简报正文（HTML：保留 <code>&lt;p&gt;</code> 段落与 <code>&lt;em&gt;/&lt;strong&gt;</code> 强调；
            <code>&lt;ol&gt;/&lt;ul&gt;/&lt;li&gt;</code> 选项列表在本入口按简报口径展开；
            style/class/data-* 等装饰属性不会进入公开 DOM）
          </span>
          <textarea
            id="draft"
            v-model="form.body"
            rows="13"
            spellcheck="false"
            :disabled="current?.status === 'replaced'"
            data-testid="bulletin-body-input"
            placeholder="粘贴或编写简报正文，例如：&lt;p&gt;青溪中学开放日&lt;strong&gt;请准时参加&lt;/strong&gt;&lt;/p&gt;"
          ></textarea>
        </label>

        <div class="editor-actions">
          <button id="save" type="button" class="btn primary" data-testid="save-bulletin" @click="saveCurrent">
            保存简报
          </button>
          <button
            id="publish"
            type="button"
            class="btn"
            data-testid="publish-bulletin"
            :disabled="!current || current.status !== 'draft'"
            @click="publishCurrent"
          >
            发布简报（首次发布）
          </button>
          <button id="new-bulletin" type="button" class="btn" data-testid="new-bulletin" @click="newBulletin">
            新建简报
          </button>
          <span class="save-hint">保存后下方“读者公开预览”即按简报口径重渲染；刷新或重开浏览器后，强调仍可从可见 DOM 复核。</span>
        </div>
        <p v-if="current?.status === 'replaced'" class="error-text" data-testid="replaced-lock-hint">
          这份旧版简报已被整份替换，正文锁定仅供查阅；请在下方列表或引文卡片中打开替代简报。
        </p>
      </section>

      <section class="panel citation-panel" aria-labelledby="citation-title">
        <h2 id="citation-title">引用已准印考生稿</h2>
        <p class="panel-hint">
          来源是「印制校样」中用途为考生、状态为准印的题稿。引用会留档原次文字与来源状态；
          原题后来退回时，原引文仍可回查，系统会持续提示失效。
        </p>
        <div class="table-scroll proof-picker">
          <table class="data-table">
            <thead>
              <tr><th>试卷号</th><th>题号</th><th>用途</th><th>校样状态</th><th>操作</th></tr>
            </thead>
            <tbody>
              <tr v-for="proof in proofs" :key="proof.id" :data-testid="`proof-row-${proof.id}`">
                <td>{{ proof.paper }}</td>
                <td>{{ proof.number }}</td>
                <td>{{ proof.audience }}</td>
                <td>
                  <span class="status-badge" :class="`proof-status-${proof.status}`">{{ proof.status }}</span>
                </td>
                <td>
                  <button
                    type="button"
                    class="btn"
                    :data-testid="`cite-proof-${proof.id}`"
                    @click="citeProof(proof.id)"
                  >
                    引用到本简报
                  </button>
                </td>
              </tr>
              <tr v-if="!proofs.length">
                <td colspan="5" class="empty-state">还没有校样记录，请先到「印制校样」登记题稿、填写内部备注并点“准印”。</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3 class="citation-list-title">本简报的原引文（{{ displayCitations.length }}）</h3>
        <CitationCard
          v-for="citation in displayCitations"
          :key="citation.id"
          :citation="citation"
          :state="stateFor(citation)"
          :bulletin-status="current?.status ?? 'draft'"
          @correct="onCorrect"
          @erratum="onErratum"
          @replacement="onReplacement"
          @open-bulletin="selectBulletin"
        />
        <p v-if="!displayCitations.length" class="empty-state" data-testid="no-citations">
          尚未建立引用：可点上方“引用到本简报”，或直接把含强调和选项列表的同一份题稿文字粘贴进正文——
          系统会按简报公开文字自动识别来源，退回发生时同样能核到原次来源。
        </p>
      </section>
    </div>

    <section class="panel reader-panel" aria-labelledby="reader-title">
      <div class="panel-head-row">
        <h2 id="reader-title">读者公开预览（现场简报入口的可见文字）</h2>
        <span class="panel-hint">对应保存后的文稿；强调标签与段落可直接在本区域 DOM 中复核。</span>
      </div>
      <ReaderArticle
        v-if="current"
        :key="`reader-${current.id}`"
        :bulletin="current"
        :bulletins="bulletins"
        @open-bulletin="selectBulletin"
      />
    </section>

    <section class="panel archive-panel" aria-labelledby="archive-title">
      <h2 id="archive-title">全部简报（再次打开核看办理结果）</h2>
      <div class="bulletin-list" data-testid="bulletin-list">
        <button
          v-for="b in bulletinsSorted"
          :key="b.id"
          type="button"
          class="bulletin-item"
          :class="{ active: b.id === currentId }"
          :data-testid="`open-bulletin-${b.id}`"
          @click="selectBulletin(b.id)"
        >
          <span class="bulletin-item-title">{{ b.title }}</span>
          <span class="status-badge" :class="`bulletin-status-${b.status}`">{{ statusLabel(b.status) }}</span>
          <span class="bulletin-item-time">{{ formatTime(b.updatedAt) }}</span>
        </button>
      </div>
    </section>

    <section class="panel trace-panel" aria-labelledby="trace-title">
      <h2 id="trace-title">原引文回查</h2>
      <div class="trace-search-row">
        <input
          id="citation-lookup"
          v-model="lookup"
          type="search"
          placeholder="输入试卷号或题号回查，例如 QX-2026-01 或 3"
          data-testid="citation-lookup"
        />
        <button type="button" class="btn" @click="lookup = ''">清空</button>
      </div>
      <p class="panel-hint">
        按原引文回查时，办理结果会标明是「勘误」（在原简报上补指向原引文的更正）还是「整份替换」
        （旧版标记被替换、读者改领替代简报）；待发稿的更正则按首次发布办理。
      </p>
      <div class="trace-list">
        <article
          v-for="row in filteredTraceRows"
          :key="`${row.bulletin.id}-${row.citation.id}`"
          class="trace-row"
          :data-testid="`trace-row-${row.citation.id}`"
        >
          <div class="trace-row-head">
            <span class="trace-ref">试卷 {{ row.citation.paper }} · 第 {{ row.citation.number }} 题</span>
            <span class="status-badge" :class="`source-status-${row.state.sourceStatus}`">来源 {{ row.state.sourceStatus }}</span>
            <span class="disposition-badge" :class="`disp-${row.disposition}`" :data-testid="`disposition-${row.disposition}`">
              {{ DISPOSITION_LABEL[row.disposition] }}
            </span>
            <span v-if="row.continuation" class="continuation-tag">替代版续接引文</span>
          </div>
          <blockquote class="trace-quote">{{ row.citation.quotedTextSnapshot }}</blockquote>
          <p class="trace-bulletin">
            所在简报：
            <button type="button" class="link" :data-testid="`trace-open-bulletin-${row.bulletin.id}`" @click="selectBulletin(row.bulletin.id)">
              《{{ row.bulletin.title }}》（{{ statusLabel(row.bulletin.status) }}）
            </button>
            · 更新于 {{ formatTime(row.bulletin.updatedAt) }}
          </p>
          <p v-if="row.erratum" class="trace-erratum">
            <strong>勘误：</strong>{{ row.erratum.text }}
            <span v-if="row.erratum.correctedText">｜正确文句：{{ row.erratum.correctedText }}</span>
          </p>
          <p v-if="row.replacement" class="trace-replacement">
            <strong>整份替换：</strong>
            替代简报
            <button type="button" class="link" @click="selectBulletin(row.replacement!.id)">
              《{{ row.replacement.title }}》
            </button>
            （{{ row.replacement.publishedAt ? formatTime(row.replacement.publishedAt) : '' }} 发布）
          </p>
          <p v-if="row.citation.correction" class="trace-correction">
            <strong>草稿更正：</strong>{{ row.citation.correction.correctedText }}
          </p>
        </article>
        <p v-if="!filteredTraceRows.length" class="empty-state" data-testid="trace-empty">没有匹配的原引文记录。</p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import CitationCard from './CitationCard.vue'
import ReaderArticle from './ReaderArticle.vue'
import { publicHTML } from '@/public/visible-text'
import { listProofs } from '@/proof/records'
import type { Proof } from '@/proof/records'
import {
  addCitation,
  addErratum,
  clearCitationIntent,
  createBulletin,
  createReplacementBulletin,
  loadBulletins,
  publishBulletin,
  readCitationIntent,
  recordCitationCorrection,
  saveBulletinDraft,
} from './store'
import { buildCitation, sourceRefOf } from './citation'
import { replaceCitationText } from './body-edit'
import {
  buildTraceRows,
  citationSourceState,
  detectCitationsInBody,
  DISPOSITION_LABEL,
} from './trace'
import type { Bulletin, BulletinCitation } from './types'

const bulletins = ref<Bulletin[]>([])
const currentId = ref('')
const form = reactive({ title: '', body: '' })
const proofs = ref<Proof[]>([])
const message = ref('')
const messageKind = ref<'info' | 'success' | 'error'>('info')
const lookup = ref('')
const editorPanelRef = ref<HTMLElement | null>(null)
let messageTimer: ReturnType<typeof setTimeout> | undefined

const current = computed(() => bulletins.value.find((b) => b.id === currentId.value))
const bulletinsSorted = computed(() => [...bulletins.value].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))

/** 显式引文 + 按正文公开文字自动识别出的引文。 */
const displayCitations = computed<BulletinCitation[]>(() => {
  const bulletin = current.value
  if (!bulletin) return []
  const detected = detectCitationsInBody(form.body, proofs.value, bulletin.citations)
  return [...bulletin.citations, ...detected]
})

function stateFor(citation: BulletinCitation) {
  return citationSourceState(citation, proofs.value)
}

const staleCitations = computed<BulletinCitation[]>(() =>
  displayCitations.value.filter((c) => stateFor(c).stale),
)

const blockingCitations = computed<BulletinCitation[]>(() => {
  const bulletin = current.value
  if (!bulletin || bulletin.status !== 'draft') return []
  return displayCitations.value.filter((c) => stateFor(c).stale && !c.correction)
})

const filteredTraceRows = computed(() => {
  const rows = buildTraceRows(bulletins.value, proofs.value)
  const query = lookup.value.trim().toLowerCase()
  if (!query) return rows
  return rows.filter((row) => {
    return (
      row.citation.paper.toLowerCase().includes(query) ||
      row.citation.number.toLowerCase().includes(query) ||
      row.bulletin.title.toLowerCase().includes(query) ||
      row.citation.quotedTextSnapshot.toLowerCase().includes(query) ||
      (row.erratum?.text.toLowerCase().includes(query) ?? false)
    )
  })
})

function statusLabel(status: Bulletin['status']): string {
  if (status === 'published') return '已发布'
  if (status === 'replaced') return '已被替换'
  return '待发布'
}

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function showMessage(text: string, kind: 'info' | 'success' | 'error' = 'info'): void {
  message.value = text
  messageKind.value = kind
  if (messageTimer) clearTimeout(messageTimer)
  messageTimer = setTimeout(() => {
    message.value = ''
  }, 8000)
}

function syncFormFromCurrent(): void {
  form.title = current.value?.title ?? ''
  form.body = current.value?.body ?? ''
}

function refresh(selectId?: string): void {
  bulletins.value = loadBulletins()
  proofs.value = listProofs()
  if (selectId && bulletins.value.some((b) => b.id === selectId)) currentId.value = selectId
  if (!current.value) currentId.value = bulletinsSorted.value[0]?.id ?? ''
  syncFormFromCurrent()
}

function selectBulletin(id: string): void {
  if (!id) return
  currentId.value = id
  syncFormFromCurrent()
  message.value = ''
  editorPanelRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function newBulletin(): void {
  const created = createBulletin({ title: `现场简报 ${new Date().toLocaleString('zh-CN', { hour12: false })}` })
  refresh(created.id)
  showMessage('已新建一份待发布简报，可引用题稿并编写正文。', 'success')
}

function saveCurrent(): void {
  const bulletin = current.value
  if (!bulletin) return
  bulletins.value = saveBulletinDraft(bulletin.id, { title: form.title, body: form.body })
  syncFormFromCurrent()
  showMessage('简报已保存，读者公开预览已按现场简报口径重新渲染。', 'success')
}

function publishCurrent(): void {
  const bulletin = current.value
  if (!bulletin || bulletin.status !== 'draft') return
  bulletins.value = saveBulletinDraft(bulletin.id, { title: form.title, body: form.body })
  const blocking = blockingCitations.value
  if (blocking.length > 0) {
    showMessage(
      `仍有 ${blocking.length} 条已失效且未从原引文更正的引用，不能无提示发布；请先在引文卡片上办理更正。`,
      'error',
    )
    document.querySelector('.citation-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    return
  }
  bulletins.value = publishBulletin(bulletin.id)
  syncFormFromCurrent()
  showMessage('简报已按首次发布办理并公开。', 'success')
}

function insertQuoteHTML(body: string, quoteHTML: string): string {
  const trimmed = body.replace(/\s+$/, '')
  return trimmed ? `${trimmed}\n${quoteHTML}` : quoteHTML
}

function citeProof(proofId: string): void {
  const proof = proofs.value.find((p) => p.id === proofId)
  const bulletin = current.value
  if (!proof || !bulletin) {
    showMessage('找不到该份校样或当前简报。', 'error')
    return
  }
  // 先把标题/正文编辑落盘，再挂引用，保证数据一致。
  bulletins.value = saveBulletinDraft(bulletin.id, { title: form.title, body: form.body })
  const citation = buildCitation(proof)
  bulletins.value = addCitation(bulletin.id, citation)
  form.body = insertQuoteHTML(form.body, publicHTML(proof.body, 'bulletin'))
  showMessage(`已引用 ${proof.paper} 第 ${proof.number} 题，并把简报口径的公开引文插入正文；核对后请点“保存简报”。`, 'success')
}

/** 自动识别的合成引文在办理前先落为正式引文，返回可用于存储操作的引文。 */
function materializeCitation(citation: BulletinCitation): BulletinCitation {
  const bulletin = current.value
  if (!bulletin) throw new Error('没有当前简报')
  if (!citation.detected && !citation.id.startsWith('detected-')) return citation
  const proof = proofs.value.find((p) => p.id === citation.proofId)
  if (!proof) throw new Error('来源校样记录已不存在')
  bulletins.value = saveBulletinDraft(bulletin.id, { title: form.title, body: form.body })
  const real = buildCitation(proof)
  bulletins.value = addCitation(bulletin.id, real)
  const stored = bulletins.value.find((b) => b.id === bulletin.id)?.citations.find((c) => c.id === real.id)
  if (!stored) throw new Error('引文建立失败')
  return stored
}

function onCorrect(payload: { citation: BulletinCitation; correctedText: string; note: string }): void {
  const bulletin = current.value
  if (!bulletin) return
  try {
    const citation = materializeCitation(payload.citation)
    // 以最新表单正文为基准写回。
    bulletins.value = saveBulletinDraft(bulletin.id, { title: form.title, body: form.body })
    const latest = loadBulletins().find((b) => b.id === bulletin.id)
    const storedCitation = latest?.citations.find((c) => c.id === citation.id)
    if (!latest || !storedCitation) throw new Error('找不到原引文记录')
    const result = replaceCitationText(latest.body, storedCitation.quotedTextSnapshot, payload.correctedText)
    bulletins.value = recordCitationCorrection(
      bulletin.id,
      storedCitation.id,
      {
        originalText: storedCitation.quotedTextSnapshot,
        correctedText: payload.correctedText,
        note: payload.note,
      },
      result.html,
      result.applied,
    )
    bulletins.value = loadBulletins()
    syncFormFromCurrent()
    showMessage(
      result.applied === 'body-replaced'
        ? '已从原简报引文实际办理更正，正文可见文字已更新；原引文失效提示仍保留备查。'
        : '未在正文中定位到原句，已在正文末尾追加更正段落。',
      'success',
    )
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 'error')
  }
}

function onErratum(payload: { citation: BulletinCitation; text: string; correctedText?: string }): void {
  const bulletin = current.value
  if (!bulletin) return
  try {
    if (bulletin.status !== 'published') throw new Error('只有已出具的简报才能补勘误；待发稿请直接更正后首次发布。')
    const citation = materializeCitation(payload.citation)
    bulletins.value = addErratum(bulletin.id, {
      citationId: citation.id,
      originalQuote: citation.quotedTextSnapshot,
      sourceRef: sourceRefOf(citation),
      text: payload.text,
      correctedText: payload.correctedText,
    })
    bulletins.value = loadBulletins()
    showMessage('勘误已出具：读者公开预览中新增指向原引文的勘误区，原次来源可查。', 'success')
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 'error')
  }
}

function onReplacement(payload: { citation: BulletinCitation; title: string; correctedText: string }): void {
  const bulletin = current.value
  if (!bulletin) return
  try {
    const citation = materializeCitation(payload.citation)
    const result = replaceCitationText(bulletin.body, citation.quotedTextSnapshot, payload.correctedText)
    const outcome = createReplacementBulletin({
      oldId: bulletin.id,
      title: payload.title || `${bulletin.title}（替代版）`,
      body: result.html,
      citationId: citation.id,
      correctedText: payload.correctedText,
    })
    bulletins.value = outcome.bulletins
    // 留在旧版视图，让“旧版已被替换”的横幅立即出现；可经卡片/回查打开新版。
    syncFormFromCurrent()
    showMessage(`已重新发布经确认的替代简报《${outcome.replacement.title}》，旧版已标记为被整份替换。`, 'success')
  } catch (error) {
    showMessage(error instanceof Error ? error.message : String(error), 'error')
  }
}

function handleStorage(event: StorageEvent): void {
  if (event.key === 'exam-proof-desk:print-proof-v1') proofs.value = listProofs()
  if (event.key === 'exam-proof-desk:bulletins-v1') {
    bulletins.value = loadBulletins()
    syncFormFromCurrent()
  }
}

function refreshProofs(): void {
  proofs.value = listProofs()
}

onMounted(() => {
  refresh()
  window.addEventListener('storage', handleStorage)
  window.addEventListener('focus', refreshProofs)

  const params = new URLSearchParams(window.location.search)
  const intentProofId = readCitationIntent()
  const queryCite = params.get('cite')
  const targetProofId = intentProofId ?? queryCite
  if (targetProofId) {
    clearCitationIntent()
    const proof = proofs.value.find((p) => p.id === targetProofId)
    if (proof) citeProof(proof.id)
    else showMessage('没有找到要引用的校样记录，请先在印制校样登记并准印题稿。', 'error')
  }
  const traceProofId = params.get('trace')
  if (traceProofId) lookup.value = traceProofId
  const bulletinId = params.get('bulletin')
  if (bulletinId && bulletins.value.some((b) => b.id === bulletinId)) selectBulletin(bulletinId)
})

onUnmounted(() => {
  window.removeEventListener('storage', handleStorage)
  window.removeEventListener('focus', refreshProofs)
  if (messageTimer) clearTimeout(messageTimer)
})
</script>
