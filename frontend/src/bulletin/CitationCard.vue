<template>
  <article
    class="citation-card"
    :class="{ 'is-stale': state.stale, 'is-detected': citation.detected }"
    :data-testid="`citation-card-${citation.id}`"
  >
    <header class="citation-head">
      <div class="citation-source">
        <span class="citation-ref">引用来源：试卷 {{ citation.paper }} · 第 {{ citation.number }} 题</span>
        <span class="citation-id" :title="citation.proofId">校样记录 {{ shortProofId }}</span>
        <span class="audience-tag">{{ citation.audience }}</span>
        <span class="status-badge" :class="`source-status-${state.sourceStatus}`" :data-testid="`citation-source-status-${citation.id}`">
          来源状态：{{ state.sourceStatus }}
        </span>
        <span v-if="citation.detected" class="detected-tag" data-testid="citation-detected">正文文字自动识别</span>
      </div>
      <a
        class="btn link-btn"
        :href="`/print-proofs?paper=${encodeURIComponent(citation.paper)}&number=${encodeURIComponent(citation.number)}`"
        data-testid="open-proof-entry"
      >
        到印制校样入口核对选项
      </a>
    </header>

    <div class="citation-snapshot">
      <span class="snapshot-label">原次引文（按简报口径公开的文字，留档可查）：</span>
      <blockquote class="snapshot-quote" data-testid="citation-quote">{{ citation.quotedTextSnapshot }}</blockquote>
    </div>

    <div v-if="state.stale" class="stale-warning" role="alert" :data-testid="`citation-stale-${citation.id}`">
      <strong>引用已失效：</strong>
      原题（试卷 {{ citation.paper }} · 第 {{ citation.number }} 题）当前状态为「{{ state.sourceStatus }}」。
      原引文与来源坐标仍保留在本条记录中可查；待发稿不得无提示继续发布，已出具简报须办理勘误或整份替换。
    </div>

    <div v-if="citation.correction" class="handled-block correction-done" data-testid="correction-done">
      <p><strong>已从原引文办理更正（{{ formatTime(citation.correction.at) }}）：</strong></p>
      <p class="corrected-text" data-testid="corrected-text">{{ citation.correction.correctedText }}</p>
      <p v-if="citation.correction.note" class="handle-note">说明：{{ citation.correction.note }}</p>
    </div>

    <div v-if="citation.erratumId" class="handled-block erratum-done" data-testid="erratum-done">
      已为这条原引文出具读者勘误，勘误内容见下方“读者公开预览”的勘误区。
    </div>
    <div v-if="citation.replacementBulletinId" class="handled-block replacement-done">
      该原引文已通过<strong>整份替换</strong>处理：
      <button type="button" class="link" data-testid="citation-open-replacement" @click="emit('open-bulletin', citation.replacementBulletinId ?? '')">
        查看替代简报
      </button>
    </div>

    <!-- 待发稿：从原引文实际更正 -->
    <div v-if="bulletinStatus === 'draft' && !citation.correction" class="action-area">
      <button
        v-if="mode === 'none'"
        type="button"
        class="btn primary"
        :data-testid="`correct-citation-${citation.id}`"
        @click="openMode('correct')"
      >
        从原引文办理更正
      </button>
      <form v-if="mode === 'correct'" class="inline-form correction-form" @submit.prevent="submitCorrect">
        <label class="field">
          <span>更正后的文句（编辑确认后写回简报正文）</span>
          <textarea v-model="correctText" rows="3" required :data-testid="`correct-text-${citation.id}`"></textarea>
        </label>
        <label class="field">
          <span>更正说明（可选）</span>
          <input v-model="correctNote" type="text" :data-testid="`correct-note-${citation.id}`" placeholder="例如：原题退回，按确认稿改为新表述" />
        </label>
        <p v-if="formError" class="error-text" role="alert">{{ formError }}</p>
        <div class="form-actions">
          <button type="submit" class="btn primary" :data-testid="`submit-correction-${citation.id}`">提交更正并写回正文</button>
          <button type="button" class="btn" @click="closeMode">取消</button>
        </div>
      </form>
    </div>

    <!-- 已出具简报：勘误 或 整份替换 -->
    <div v-else-if="bulletinStatus === 'published' && state.stale && !citation.erratumId && !citation.replacementBulletinId" class="action-area published-actions">
      <template v-if="mode === 'none'">
        <button type="button" class="btn primary" :data-testid="`add-erratum-${citation.id}`" @click="openMode('erratum')">
          给读者补指向原引文的勘误
        </button>
        <button type="button" class="btn" :data-testid="`create-replacement-${citation.id}`" @click="openMode('replace')">
          重新发布经确认的替代简报
        </button>
      </template>

      <form v-if="mode === 'erratum'" class="inline-form" @submit.prevent="submitErratum">
        <label class="field">
          <span>勘误说明（向读者指出原引文已随原题退回而失效）</span>
          <textarea v-model="erratumText" rows="3" required :data-testid="`erratum-text-${citation.id}`"></textarea>
        </label>
        <label class="field">
          <span>正确文句（可选）</span>
          <textarea v-model="erratumCorrected" rows="2" :data-testid="`erratum-corrected-${citation.id}`"></textarea>
        </label>
        <p v-if="formError" class="error-text" role="alert">{{ formError }}</p>
        <div class="form-actions">
          <button type="submit" class="btn primary" :data-testid="`submit-erratum-${citation.id}`">发布勘误</button>
          <button type="button" class="btn" @click="closeMode">取消</button>
        </div>
      </form>

      <form v-if="mode === 'replace'" class="inline-form" @submit.prevent="submitReplacement">
        <label class="field">
          <span>替代简报标题</span>
          <input v-model="replacementTitle" type="text" :data-testid="`replacement-title-${citation.id}`" />
        </label>
        <label class="field">
          <span>替代版中确认后的文句（将替换旧简报中的原引文）</span>
          <textarea v-model="replacementText" rows="4" required :data-testid="`replacement-text-${citation.id}`"></textarea>
        </label>
        <p class="form-hint">确认后将直接发布一份新简报，并把旧版标记为“已被替换”，读者可清楚区分。</p>
        <p v-if="formError" class="error-text" role="alert">{{ formError }}</p>
        <div class="form-actions">
          <button type="submit" class="btn primary" :data-testid="`submit-replacement-${citation.id}`">确认并发布整份替代版</button>
          <button type="button" class="btn" @click="closeMode">取消</button>
        </div>
      </form>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { BulletinCitation, BulletinStatus } from './types'
import type { CitationSourceState } from './trace'

const props = defineProps<{
  citation: BulletinCitation
  state: CitationSourceState
  bulletinStatus: BulletinStatus
}>()

const emit = defineEmits<{
  (e: 'correct', payload: { citation: BulletinCitation; correctedText: string; note: string }): void
  (e: 'erratum', payload: { citation: BulletinCitation; text: string; correctedText?: string }): void
  (e: 'replacement', payload: { citation: BulletinCitation; title: string; correctedText: string }): void
  (e: 'open-bulletin', id: string): void
}>()

type Mode = 'none' | 'correct' | 'erratum' | 'replace'
const mode = ref<Mode>('none')
const formError = ref('')
const correctText = ref('')
const correctNote = ref('')
const erratumText = ref('')
const erratumCorrected = ref('')
const replacementTitle = ref('')
const replacementText = ref('')

const shortProofId = computed(() => props.citation.proofId.slice(0, 8))

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function openMode(next: Exclude<Mode, 'none'>): void {
  formError.value = ''
  mode.value = next
  if (next === 'correct') {
    correctText.value = props.citation.quotedTextSnapshot
    correctNote.value = ''
  } else if (next === 'erratum') {
    erratumText.value = `原引文（试卷 ${props.citation.paper} · 第 ${props.citation.number} 题）所依据的题稿已退回，该引文不再有效，特此向读者勘误并指向原引文备查。`
    erratumCorrected.value = props.citation.quotedTextSnapshot
  } else {
    replacementTitle.value = ''
    replacementText.value = props.citation.quotedTextSnapshot
  }
}

function closeMode(): void {
  mode.value = 'none'
  formError.value = ''
}

function submitCorrect(): void {
  if (!correctText.value.trim()) {
    formError.value = '请填写更正后的文句'
    return
  }
  emit('correct', { citation: props.citation, correctedText: correctText.value.trim(), note: correctNote.value.trim() })
  closeMode()
}

function submitErratum(): void {
  if (!erratumText.value.trim()) {
    formError.value = '请填写勘误说明'
    return
  }
  emit('erratum', {
    citation: props.citation,
    text: erratumText.value.trim(),
    correctedText: erratumCorrected.value.trim() || undefined,
  })
  closeMode()
}

function submitReplacement(): void {
  if (!replacementText.value.trim()) {
    formError.value = '请填写替代版确认文句'
    return
  }
  emit('replacement', {
    citation: props.citation,
    title: replacementTitle.value.trim(),
    correctedText: replacementText.value.trim(),
  })
  closeMode()
}
</script>
