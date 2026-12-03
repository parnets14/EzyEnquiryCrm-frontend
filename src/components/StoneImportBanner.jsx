/**
 * StoneImportBanner - shown when Stone Calculator sheets or Purchase Ledger payments exist only in
 * this browser (saved by an older version). One click sends them to the server so they also
 * appear in the mobile app and on other computers. The copies in this browser are kept.
 */
import { useState } from 'react'
import { stoneApi } from '../api/stoneApi'

export default function StoneImportBanner({ onImported }) {
  const [pending, setPending] = useState(() => stoneApi.legacy.pending())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const count = pending.sheets.length + pending.payments.length
  if (!count && !msg) return null

  const run = async () => {
    if (!window.confirm(`${pending.sheets.length} sheet(s) and ${pending.payments.length} payment(s) are saved only in this browser. Import them to the server so they show in the mobile app and everywhere else?\n\nYour copies in this browser are kept.`)) return
    setBusy(true); setErr('')
    try {
      const r = await stoneApi.legacy.importAll()
      const failed = r.sheets.failed.length + r.payments.failed.length
      setMsg(`Imported: ${r.sheets.created} sheet(s), ${r.payments.created} payment(s). Already on the server: ${r.sheets.existing + r.payments.existing}.`
        + (r.warnings.length ? ` ${r.warnings.length} slab link(s) could not be kept (slab already sold elsewhere or its purchase sheet was missing).` : '')
        + (failed ? ` ${failed} item(s) failed: ${[...r.sheets.failed, ...r.payments.failed].slice(0, 3).map(f => f.reason).join(' ')}` : '')
        + ' Your copies in this browser were kept.')
      setPending(stoneApi.legacy.pending())
      onImported?.()
    } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 14px', marginBottom: 14, borderRadius: 10, background: err ? '#FEF2F2' : '#FFF7ED', border: `1px solid ${err ? '#FECACA' : '#FED7AA'}` }}>
      <div style={{ flex: 1, minWidth: 220 }}>
        {count > 0 && (
          <>
            <div style={{ fontWeight: 800, fontSize: 13.5, color: '#1E2D4A' }}>Saved only in this browser</div>
            <div style={{ fontSize: 12.5, color: '#64748B' }}>{pending.sheets.length} sheet(s), {pending.payments.length} payment(s) are not yet on the server, so the mobile app cannot see them.</div>
          </>
        )}
        {msg && <div style={{ fontSize: 12.5, color: '#065F46', fontWeight: 600 }}>{msg}</div>}
        {err && <div style={{ fontSize: 12.5, color: '#B91C1C', fontWeight: 600 }}>{err}</div>}
      </div>
      {count > 0 && (
        <button type="button" onClick={run} disabled={busy}
          style={{ padding: '9px 18px', borderRadius: 9, border: 'none', background: '#F26522', color: '#fff', fontWeight: 700, fontSize: 13, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.7 : 1 }}>
          {busy ? 'Importing…' : 'Import to server'}
        </button>
      )}
    </div>
  )
}
