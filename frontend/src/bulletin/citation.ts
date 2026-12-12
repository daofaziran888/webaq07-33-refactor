import { publicVisibleText } from '@/public/visible-text'
import type { Proof } from '@/proof/records'
import type { BulletinCitation } from './types'
import { nowISO, uid } from './store'

/** 由一份校样记录构造一条简报引文，留档原次来源与简报口径快照。 */
export function buildCitation(proof: Proof, detected = false): BulletinCitation {
  return {
    id: uid('cite'),
    proofId: proof.id,
    paper: proof.paper,
    number: proof.number,
    audience: proof.audience,
    sourceBodySnapshot: proof.body,
    quotedTextSnapshot: publicVisibleText(proof.body, 'bulletin'),
    citedAt: nowISO(),
    sourceStatusAtCite: proof.status,
    detected,
  }
}

/** 来源坐标的人类可读形式，用于勘误与回查。 */
export function sourceRefOf(citation: Pick<BulletinCitation, 'paper' | 'number' | 'proofId'>): string {
  const shortId = citation.proofId.replace(/^[a-z0-9-]+-?/i, '').slice(0, 8) || citation.proofId.slice(0, 8)
  return `试卷 ${citation.paper} · 第 ${citation.number} 题 · 校样 ${shortId}`
}
