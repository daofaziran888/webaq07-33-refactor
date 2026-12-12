<template>
  <section class="page">
    <header class="page-head">
      <div>
        <h2>印制校样</h2>
        <p class="page-desc">登记校样、核对印制范围并签发考生版；本入口保留段落、强调与题目选项列表。</p>
      </div>
      <div class="page-actions">
        <a class="btn" href="/desk.html" data-testid="open-bulletin-entry">打开现场简报入口</a>
      </div>
    </header>
    <form class="filter-bar" @submit.prevent="register">
      <label class="filter-item">试卷号<input v-model.trim="draft.paper" required></label>
      <label class="filter-item">题号<input v-model.trim="draft.number" required></label>
      <label class="filter-item">用途
        <select v-model="draft.audience"><option>考生</option><option>内部</option></select>
      </label>
      <label class="filter-item">校样正文<textarea v-model="draft.body" required></textarea></label>
      <label class="filter-item">内部备注<input v-model="draft.note"></label>
      <button class="btn primary" type="submit">登记校样</button>
    </form>
    <p v-if="message" role="status">{{ message }}</p>
    <div class="table-scroll"><table class="data-table">
      <thead><tr><th>试卷号</th><th>题号</th><th>用途</th><th>校样预览（校样口径：含选项列表）</th><th>内部备注</th><th>状态</th><th>办理</th></tr></thead>
      <tbody>
        <tr
          v-for="proof in proofs"
          :key="proof.id"
          :data-testid="`proof-row-${proof.id}`"
          :class="{ 'row-highlight': isHighlighted(proof) }"
        >
          <td>{{ proof.paper }}</td><td>{{ proof.number }}</td><td>{{ proof.audience }}</td>
          <td>
            <div
              aria-label="校样预览"
              :data-testid="`proof-preview-${proof.id}`"
              v-public-text="{ source: proof.body, profile: 'proof' }"
            ></div>
          </td>
          <td class="note-cell">{{ proof.note }}</td>
          <td>
            <span class="proof-status-text" :class="`proof-status-${proof.status}`">{{ proof.status }}</span>
            <small v-if="citationCount(proof.id)" class="citation-count" :data-testid="`proof-citation-count-${proof.id}`">
              被 {{ citationCount(proof.id) }} 份简报引用
            </small>
          </td>
          <td>
            <div class="row-actions">
              <button type="button" class="btn" :data-testid="`approve-proof-${proof.id}`" @click="decide(proof.id, '准印')">准印</button>
              <button type="button" class="btn" :data-testid="`return-proof-${proof.id}`" @click="decide(proof.id, '退回')">退回</button>
              <button type="button" class="btn ghost" :data-testid="`cite-from-proof-${proof.id}`" @click="citeToBulletin(proof.id)">引用到现场简报</button>
            </div>
          </td>
        </tr>
        <tr v-if="!proofs.length"><td colspan="7">暂无校样</td></tr>
      </tbody>
    </table></div>
    <form class="filter-bar" @submit.prevent="issue">
      <label class="filter-item">签发试卷号
        <select v-model="issuePaper" required><option disabled value="">选择试卷</option><option v-for="paper in papers" :key="paper">{{ paper }}</option></select>
      </label>
      <button class="btn" type="submit" :disabled="!available.length">下载考生校样</button>
      <p aria-live="polite">{{ available.length }} 题可签发</p>
    </form>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { publicTextDirective } from '@/public/v-public-text'
import { listProofs, markProof, registerProof } from '@/proof/records'
import type { ProofInput, ProofStatus } from '@/proof/records'
import { downloadPrintDocument, printableProofs } from '@/proof/printing'
import { loadBulletins, writeCitationIntent } from '@/bulletin/store'

// 模板中以 v-public-text 使用。
const vPublicText = publicTextDirective

const draft = reactive<ProofInput>({ paper: '', number: '', body: '', audience: '考生', note: '' })
const proofs = ref(listProofs())
const bulletins = ref(loadBulletins())
const message = ref('')
const issuePaper = ref('')
const highlight = reactive({ paper: '', number: '' })
const papers = computed(() => Array.from(new Set(proofs.value.map(proof => proof.paper))))
const available = computed(() => printableProofs(proofs.value, issuePaper.value))

function refreshAll(): void {
  proofs.value = listProofs()
  bulletins.value = loadBulletins()
}

function register(): void {
  try {
    const proof = registerProof(draft)
    refreshAll()
    issuePaper.value = proof.paper
    draft.number = ''
    draft.body = ''
    draft.note = ''
    message.value = '校样已登记'
  } catch (error) {
    message.value = error instanceof Error ? error.message : String(error)
  }
}

function decide(id: string, status: Exclude<ProofStatus, '待校'>): void {
  markProof(id, status)
  refreshAll()
  message.value = `校样已${status}；若有简报引用此题，简报入口会持续提示原引文失效并保留来源可查`
}

function issue(): void {
  const latest = listProofs()
  if (!printableProofs(latest, issuePaper.value).length) {
    proofs.value = latest
    message.value = '当前试卷没有可签发考生校样'
    return
  }
  downloadPrintDocument(latest, issuePaper.value)
  message.value = '已下载考生校样（仅含用途为考生且已准印的题目，内部备注不进入校样）'
}

function citationCount(proofId: string): number {
  return bulletins.value.reduce((count, bulletin) => {
    return count + bulletin.citations.filter((citation) => citation.proofId === proofId).length
  }, 0)
}

function citeToBulletin(proofId: string): void {
  writeCitationIntent(proofId)
  window.location.href = '/desk.html?cite=' + encodeURIComponent(proofId)
}

function isHighlighted(proof: { paper: string; number: string }): boolean {
  return Boolean(highlight.paper && proof.paper === highlight.paper && proof.number === highlight.number)
}

onMounted(() => {
  const params = new URLSearchParams(window.location.search)
  highlight.paper = params.get('paper') ?? ''
  highlight.number = params.get('number') ?? ''
  if (highlight.paper || highlight.number) {
    requestAnimationFrame(() => {
      document.querySelector('.row-highlight')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    })
  }
  window.addEventListener('storage', refreshAll)
})
</script>

<style scoped>
.note-cell {
  color: var(--muted, #50665e);
  max-width: 220px;
  white-space: pre-wrap;
  word-break: break-word;
}
.proof-status-text {
  display: inline-block;
  font-size: 12px;
  font-weight: 700;
  padding: 2px 10px;
  border-radius: 999px;
  border: 1px solid transparent;
}
.proof-status-待校 {
  background: #eef2f7;
  color: #475569;
  border-color: #d8dee6;
}
.proof-status-准印 {
  background: #dce9cc;
  color: #163e32;
  border-color: #b9d3a8;
}
.proof-status-退回 {
  background: #f6dcd9;
  color: #9a271c;
  border-color: #e0a29b;
}
.citation-count {
  display: block;
  margin-top: 4px;
  font-size: 11px;
  color: #1d4470;
}
.row-highlight td {
  background: #fff7e6;
}
.page-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.page-actions .btn {
  text-decoration: none;
  display: inline-flex;
  align-items: center;
}
</style>
