'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { callApiFor } from './callApi'

const REPLACE_QUESTION = 'Make a new lookup code? The old one stops working.'
const COPY_FAILED = 'Copying did not work. Select the code and copy it by hand.'
const COPIED = 'Copied.'

type Props = { orderId: number; hasLookupCode: boolean }
type LookupCodeAnswer = { code: string }

/** Makes a lookup code for the customer and shows it this once: only its hash is kept. */
export function LookupCodeButton({ orderId, hasLookupCode }: Props) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [code, setCode] = useState<string | null>(null)

  async function makeCode() {
    if (hasLookupCode && !window.confirm(REPLACE_QUESTION)) return
    setBusy(true)
    setCode(null)
    const result = await callApiFor<LookupCodeAnswer>('POST', `/api/orders/${orderId}/lookup-code`)
    setError(result.error)
    setCode(result.answer?.code ?? null)
    setBusy(false)
    router.refresh()
  }

  return (
    <div className="lookup-code">
      <div className="actions">
        <button type="button" disabled={busy} onClick={makeCode}>
          {hasLookupCode ? 'Make new lookup code' : 'Make lookup code'}
        </button>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      {code && <ShownCode code={code} />}
    </div>
  )
}

function ShownCode({ code }: { code: string }) {
  const [copyNote, setCopyNote] = useState<string | null>(null)

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopyNote(COPIED)
    } catch {
      setCopyNote(COPY_FAILED)
    }
  }

  return (
    <div className="shown-code" role="status">
      <p className="shown-code-row">
        <code>{code}</code>
        <button type="button" className="plain" onClick={copy}>Copy</button>
        {copyNote && <span className="quiet">{copyNote}</span>}
      </p>
      <p>Send this to the customer. It won&apos;t be shown again.</p>
    </div>
  )
}
