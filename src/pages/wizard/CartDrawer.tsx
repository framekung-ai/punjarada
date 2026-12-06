import { useEffect, useState } from 'react'
import { ChevronLeft, Pencil, ShoppingBasket, Trash2 } from 'lucide-react'
import type { BeoLine, Catalog } from '../../lib/types'
import { CUISINE_LABEL } from '../../lib/types'
import { lineName } from '../../lib/cuisine'
import { lineAmount, type PricingResult } from '../../lib/pricing'
import { money, num } from '../../lib/thai'
import { Field, Sheet, Stepper, useConfirm, useToast } from '../../components/ui'
import { itemLine } from './model'

/** Small "ระบุราคาเองได้" bubble: appears on its own and disappears after 7 seconds or on tap. */
export function HintTip({ text, ms = 7000 }: { text: string; ms?: number }) {
  const [on, setOn] = useState(true)
  useEffect(() => {
    const t = window.setTimeout(() => setOn(false), ms)
    return () => window.clearTimeout(t)
  }, [ms])
  if (!on) return null
  return <button type="button" className="hint-tip" role="status" onClick={() => setOn(false)}>{text}</button>
}

/** Cart item: quantity, size / variant, or price (where the service allows a manual price) */
export function EditLineSheet({ line, catalog, onSave, onDelete, onClose }: {
  line: BeoLine | null; catalog: Catalog; onSave: (l: BeoLine) => void; onDelete: () => void; onClose: () => void
}) {
  const item = line?.kind === 'item' ? catalog.menuItems.find((m) => m.id === line.refId) : undefined
  const svc = line?.kind === 'service' ? catalog.services.find((s) => s.id === line.refId) : undefined
  const [qty, setQty] = useState(line?.qty ?? 1)
  const [variant, setVariant] = useState<string>(() => item?.variants.find((v) => line?.name === `${item.name}${v}`) ?? '')
  const [opt, setOpt] = useState<number>(() => Math.max(0, item?.options?.findIndex((o) => o.label === line?.detail) ?? 0))
  const [price, setPrice] = useState<number>(line?.unitPrice ?? 0)
  if (!line) return null

  const save = () => {
    if (item) {
      const option = item.priceType === 'byOption' ? item.options?.[opt] : undefined
      onSave({ ...itemLine(item, qty, { variant: variant || undefined, option }, line.cuisine ?? 'cn'), key: line.key })
      return
    }
    if (svc) {
      onSave({ ...line, qty, unitPrice: price, manualPrice: price !== svc.price ? true : undefined })
      return
    }
    onSave({ ...line, qty })
  }

  const unit = item?.priceType === 'perWeight' ? 'ขีด' : line.unit
  return (
    <Sheet open onClose={onClose} locked title={lineName(line, [line])}
      footer={
        <div className="row">
          <button className="btn danger" onClick={onDelete}><Trash2 size={18} aria-hidden /> ลบรายการ</button>
          <button className="btn primary grow" onClick={save}>บันทึกการแก้ไข</button>
        </div>
      }>
      {item && item.variants.length > 0 && (
        <Field label="เลือกแบบ">
          <div className="chips">{item.variants.map((v) => <button key={v} type="button" className={`chip${variant === v ? ' on' : ''}`} onClick={() => setVariant(v)}>{v}</button>)}</div>
        </Field>
      )}
      {item?.priceType === 'byOption' && (
        <Field label="เลือกไซส์">
          <div className="size-grid">
            {item.options?.map((o, i) => (
              <button key={i} type="button" className={`size-opt${opt === i ? ' on' : ''}`} onClick={() => setOpt(i)} aria-pressed={opt === i}>
                <strong>{o.label}</strong><span className="num">{num(o.price)} บาท</span>
              </button>
            ))}
          </div>
        </Field>
      )}
      {svc && (svc.priceEditable || svc.price === 0) && (
        <Field label={`ราคาต่อ${svc.unit} (บาท)`} hint="ระบุราคาเองได้">
          <input className="input num" inputMode="decimal" value={price} onChange={(e) => setPrice(Number(e.target.value.replace(/[^\d.]/g, '')) || 0)} />
        </Field>
      )}
      <Field label={`จำนวน${unit ? ` (${unit})` : ''}`}>
        <Stepper value={qty} min={1} onChange={setQty} />
      </Field>
      <div className="small muted">รวมรายการนี้ {money(qty * (item?.priceType === 'byOption' ? item.options?.[opt]?.price ?? 0 : svc && (svc.priceEditable || svc.price === 0) ? price : line.unitPrice))} บาท (ก่อน VAT)</div>
    </Sheet>
  )
}

/** Vertical tab on the right edge: the cart. It gently nudges to show it can be opened. */
export function CartTab({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <button type="button" className="cart-tab" onClick={onOpen} aria-label={`เปิดรายการที่เลือก ${count} รายการ`}>
      <ShoppingBasket size={20} aria-hidden />
      <span className="cart-tab-count num">{count}</span>
      <ChevronLeft size={16} aria-hidden />
    </button>
  )
}

/** Right-hand drawer with the cart (รายการที่เลือก) — edit / delete each line in place. */
export function CartDrawer({ open, onClose, priced, catalog, updateLines, isAdmin }: {
  open: boolean; onClose: () => void; priced: PricingResult; catalog: Catalog
  updateLines: (fn: (l: BeoLine[]) => BeoLine[]) => void; isAdmin: boolean
}) {
  const toast = useToast()
  const confirm = useConfirm()
  const [editKey, setEditKey] = useState<string | null>(null)
  const editing = priced.lines.find((l) => l.key === editKey) ?? null
  const setQty = (key: string, q: number) => updateLines((ls) => (q <= 0 ? ls.filter((l) => l.key !== key) : ls.map((l) => (l.key === key ? { ...l, qty: q } : l))))
  const setPrice = (key: string, p: number) => updateLines((ls) => ls.map((l) => (l.key === key ? { ...l, unitPrice: p, manualPrice: true } : l)))
  const toggle = (key: string) => updateLines((ls) => ls.map((l) => (l.key === key ? { ...l, declined: !l.declined } : l)))
  const remove = (key: string, name: string) => {
    updateLines((ls) => ls.filter((l) => l.key !== key))
    toast(`ลบ ${name} แล้ว`)
  }

  // minus down to 0 → ask first (the line is removed only when Sales confirms)
  const minus = async (l: BeoLine, v: number) => {
    if (v > 0) { setQty(l.key, v); return }
    if (await confirm({ title: 'ลบรายการ?', message: <>ต้องการลบ <strong>{l.name}</strong> ออกจากรายการหรือไม่</>, confirmText: 'ลบรายการ', danger: true })) remove(l.key, l.name)
  }

  const groups: [string, BeoLine[]][] = [
    ['อาหาร', priced.lines.filter((l) => l.kind === 'set' || l.kind === 'item' || l.kind === 'addon')],
    ['บริการ', priced.lines.filter((l) => l.kind === 'service')],
    ['ของแถม (FOC)', priced.lines.filter((l) => l.kind === 'foc')],
  ]
  const t = priced.totals
  const count = priced.lines.filter((l) => l.kind !== 'foc').length

  return (
    <>
      {/* pinned: the drawer stays open until Sales closes it with the arrow button */}
      <div className={`cart-overlay${open ? ' on' : ''}`} aria-hidden />
      <aside className={`cart-drawer${open ? ' open' : ''}`} aria-hidden={!open} aria-label="รายการที่เลือก">
        <div className="cart-head">
          <button type="button" className="icon-btn cart-close" onClick={onClose} aria-label="ย่อรายการในตะกร้า"><ChevronLeft size={24} aria-hidden style={{ transform: 'rotate(180deg)' }} /></button>
          <div className="grow">
            <strong>รายการในตะกร้า</strong>
            <div className="small">{count} รายการ · แตะ ✎ เพื่อแก้ไขจำนวน ไซส์ หรือราคา</div>
          </div>
        </div>

        <div className="cart-body">
          {groups.map(([title, ls]) => ls.length > 0 && (
            <div key={title} className="cart-group">
              <div className="cart-group-title">{title}</div>
              {ls.map((l) => (
                <div key={l.key} className={`cart-row${l.declined ? ' declined' : ''}`}>
                  <div className="grow">
                    <div className="cart-name">
                      {lineName(l, priced.lines)}
                      {l.kind === 'addon' && <span className="badge gold" style={{ marginLeft: 6 }}>แลกซื้อ</span>}
                      {l.free && <span className="badge ok" style={{ marginLeft: 6 }}>ฟรี</span>}
                    </div>
                    <div className="small muted">
                      {l.kind === 'set' ? CUISINE_LABEL[l.cuisine ?? 'cn'] + ' · ' : ''}
                      {l.kind === 'foc' ? `${num(l.qty)} ${l.unit} · ${l.detail ?? ''}` : (
                        <>
                          {isAdmin && l.kind !== 'set'
                            ? <input className="inline-input" aria-label={`ราคา ${l.name}`} inputMode="decimal" value={l.unitPrice} onChange={(e) => setPrice(l.key, Number(e.target.value) || 0)} />
                            : num(l.unitPrice)} × {num(l.qty)} {l.unit} = <strong className="num">{money(lineAmount(l))}</strong>
                          {l.autoPriceRuleId && <span className="badge gold" style={{ marginLeft: 6 }}>{l.unitPrice === 0 ? 'ฟรี' : 'ส่วนลด'}</span>}
                        </>
                      )}
                    </div>
                  </div>
                  {l.kind === 'foc' ? (
                    <button className={`btn small${l.declined ? '' : ' primary'}`} onClick={() => toggle(l.key)}>{l.declined ? 'ไม่รับ' : 'รับ'}</button>
                  ) : (
                    <div className="cart-actions">
                      <Stepper value={l.qty} min={0} onChange={(v) => void minus(l, v)} editable={false} />
                      <button type="button" className="icon-btn act" aria-label={`แก้ไข ${l.name}`} title="แก้ไข" onClick={() => setEditKey(l.key)}><Pencil size={17} aria-hidden /></button>
                      <button type="button" className="icon-btn act danger" aria-label={`ลบ ${l.name}`} title="ลบ" onClick={() => remove(l.key, l.name)}><Trash2 size={17} aria-hidden /></button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}
          {priced.lines.length === 0 && <div className="muted center" style={{ padding: 24 }}>ยังไม่มีรายการ</div>}
        </div>

        <div className="cart-foot card flat stack" style={{ gap: 4 }}>
          <div className="row between"><span>รวม</span><span className="num">{money(t.subtotal + t.discount)}</span></div>
          {(t.freeValue ?? 0) > 0 && <div className="row between"><span>รายการฟรี</span><span className="num">-{money(t.freeValue ?? 0)}</span></div>}
          {(t.ruleDiscount ?? t.discount - (t.freeValue ?? 0)) > 0 && <div className="row between"><span>ส่วนลด</span><span className="num">-{money(t.ruleDiscount ?? t.discount - (t.freeValue ?? 0))}</span></div>}
          <div className="row between" style={{ fontWeight: 700, fontSize: '1.1rem' }}><span>ยอดก่อน VAT</span><span className="num">{money(t.subtotal)}</span></div>
          <div className="small muted">คิด / ไม่คิด VAT 7% เลือกได้ในขั้นสุดท้าย</div>
        </div>
      </aside>

      {editing && (
        <EditLineSheet key={editing.key} line={editing} catalog={catalog} onClose={() => setEditKey(null)}
          onSave={(nl) => { updateLines((ls) => ls.map((l) => (l.key === nl.key ? nl : l))); setEditKey(null); toast('บันทึกการแก้ไขแล้ว') }}
          onDelete={() => { remove(editing.key, editing.name); setEditKey(null) }} />
      )}
    </>
  )
}
