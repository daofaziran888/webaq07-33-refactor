<template>
  <div class="reader-article" :data-bulletin-id="bulletin.id" :data-status="bulletin.status">
    <header class="reader-head">
      <h3 class="reader-title">{{ bulletin.title }}</h3>
      <span class="status-badge" :class="`bulletin-status-${bulletin.status}`">{{ statusLabel }}</span>
      <time v-if="bulletin.publishedAt" :datetime="bulletin.publishedAt" class="reader-time">
        发布于 {{ formatTime(bulletin.publishedAt) }}
      </time>
      <time v-else class="reader-time">尚未发布（待发稿）</time>
    </header>

    <div v-if="bulletin.status === 'replaced'" class="replace-banner replaced-banner" role="note" data-testid="replaced-banner">
      <strong>旧版已被替换：</strong>
      本简报已于 {{ formatTime(bulletin.updatedAt) }} 被经确认的替代简报
      <button type="button" class="link" data-testid="open-replacement" @click="emit('open-bulletin', bulletin.replacedBy ?? '')">
        《{{ replacementTitle }}》
      </button>
      整份替换，旧版内容仅保留可查。
    </div>
    <div v-else-if="bulletin.replaces" class="replace-banner replacement-banner" role="note" data-testid="replacement-banner">
      <strong>整份替代版：</strong>
      本简报是对旧版
      <button type="button" class="link" @click="emit('open-bulletin', bulletin.replaces ?? '')">
        《{{ oldTitle }}》
      </button>
      的经确认整份替代，读者应以本版为准。
    </div>

    <!-- #published 即公开文字容器：清洗后的段落/强调（简报口径）是其直接子节点 -->
    <article
      id="published"
      aria-label="已发布简报"
      :data-bulletin-id="bulletin.id"
      :data-status="bulletin.status"
      v-public-text="{ source: bulletin.body, profile: 'bulletin' }"
    ></article>

    <section v-if="bulletin.errata.length" class="errata-section" aria-label="勘误" data-testid="errata-section">
      <h4>勘误（指向原引文）</h4>
      <div
        v-for="erratum in bulletin.errata"
        :key="erratum.id"
        class="erratum-card"
        :data-testid="`erratum-${erratum.id}`"
      >
        <p class="erratum-meta">
          <span class="erratum-tag">勘误</span>
          {{ formatTime(erratum.at) }} · 原次来源：{{ erratum.sourceRef }}
        </p>
        <blockquote class="erratum-original" data-testid="erratum-original-quote">
          原引文：{{ erratum.originalQuote }}
        </blockquote>
        <p class="erratum-text" data-testid="erratum-text">{{ erratum.text }}</p>
        <p v-if="erratum.correctedText" class="erratum-corrected">
          <strong>正确文句：</strong>{{ erratum.correctedText }}
        </p>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { publicTextDirective } from '@/public/v-public-text'
import type { Bulletin } from './types'

// 模板中以 v-public-text 使用。
const vPublicText = publicTextDirective

const props = defineProps<{
  bulletin: Bulletin
  bulletins?: Bulletin[]
}>()

const emit = defineEmits<{
  (e: 'open-bulletin', id: string): void
}>()

const statusLabel = computed(() => {
  if (props.bulletin.status === 'published') return '已发布'
  if (props.bulletin.status === 'replaced') return '已被替换'
  return '待发布'
})

const replacementTitle = computed(
  () => props.bulletins?.find((b) => b.id === props.bulletin.replacedBy)?.title ?? '替代简报',
)
const oldTitle = computed(
  () => props.bulletins?.find((b) => b.id === props.bulletin.replaces)?.title ?? '旧版简报',
)

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}
</script>
