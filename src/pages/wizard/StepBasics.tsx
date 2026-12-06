import { useEffect, useRef, useState } from 'react'
import type { Beo, Catalog } from '../../lib/types'
import { Field, Stepper, useToast } from '../../components/ui'
import { ThaiDatePicker } from '../../components/ThaiDatePicker'
import { bookingsOnDate, findCustomer, type Booking } from '../../lib/db'
import { phoneFormat, thaiDate } from '../../lib/thai'
import type { StepErrors } from './model'
import { LayoutIcon, TypeIcon } from './icons'
import { fromRoomService, isRoomService, isRoomServiceType, toRoomService } from '../../lib/roomService'
import { fromStay, isStay, isStayType, toStay } from '../../lib/stay'

export interface StepProps {
  beo: Beo
  setBeo: (fn: (b: Beo) => Beo) => void
  catalog: Catalog
  errors: StepErrors
}

const isOffsite = (t: string) => /นอกสถานที่|ส่งอาหาร/.test(t)
const isMeeting = (t: string) => /ประชุม|สัมมนา|อบรม/.test(t)

/** default table layout for an event type (by keyword, so renamed types still work) */
function pickLayout(layouts: string[], type: string) {
  const find = (re: RegExp) => layouts.find((l) => re.test(l))
  if (isOffsite(type)) return find(/ใส่จาน|จาน/) ?? layouts[0] ?? ''
  if (isMeeting(type)) return find(/ชั้นเรียน|ตัวยู/) ?? layouts[0] ?? ''
  return find(/จีน|กลม/) ?? layouts[0] ?? ''
}

export function StepType({ beo, setBeo, catalog, errors }: StepProps) {
  const [other, setOther] = useState(
    beo.eventType && !catalog.settings.eventTypes.includes(beo.eventType) ? beo.eventType : '',
  )
  const types = catalog.settings.eventTypes
  const isOther = beo.eventType === 'อื่นๆ' || (!!beo.eventType && !types.includes(beo.eventType))
  return (
    <div className="stack">
      <h2>งานประเภทไหน?</h2>
      <div className="choice-grid">
        {types.map((t) => {
          const on = t === 'อื่นๆ' ? isOther : beo.eventType === t
          return (
            <button key={t} type="button" className={`choice${on ? ' on' : ''}`} onClick={() => setBeo((b) => {
              // Room service: room no. + order time only — customer, event name and room are filled automatically
              if (isRoomServiceType(t)) return toRoomService(b, t, catalog.settings)
              // ห้องพัก: check-in / check-out dates and times are filled with defaults (14:00 / 12:00)
              if (isStayType(t)) return toStay(b, t, catalog.settings)
              const fromStayBeo = isStay(b) ? fromStay(b, t) : b
              const base = isRoomService(fromStayBeo) ? fromRoomService(fromStayBeo, t, catalog.settings) : fromStayBeo
              return {
                ...base,
                eventType: t === 'อื่นๆ' ? (other || 'อื่นๆ') : t,
                seating: {
                  ...base.seating,
                  layout: base.seating.layout || pickLayout(catalog.settings.tableLayouts, t),
                },
                event: { ...base.event, room: base.event.room || (isOffsite(t) ? 'นอกสถานที่' : '') },
              }
            })}>
              <span className="ico"><TypeIcon name={t} /></span>
              <strong>{t}</strong>
            </button>
          )
        })}
      </div>
      {isOther && (
        <Field label="ระบุประเภทงาน">
          <input className="input" value={other} placeholder="เช่น งานแต่งงาน, งานบวช" onChange={(e) => {
            setOther(e.target.value)
            setBeo((b) => ({ ...b, eventType: e.target.value || 'อื่นๆ' }))
          }} />
        </Field>
      )}
      {errors.eventType && <div className="err">{errors.eventType}</div>}
    </div>
  )
}

export function StepCustomer({ beo, setBeo, errors, onRegular }: StepProps & { onRegular: (v: boolean) => void }) {
  const toast = useToast()
  const c = beo.customer
  const set = (k: keyof Beo['customer'], v: string) => setBeo((b) => ({ ...b, customer: { ...b.customer, [k]: v } }))
  const lookup = async () => {
    try {
      const found = await findCustomer(c.phone)
      if (!found) { onRegular(false); return }
      onRegular(found.beoCount > 0)
      setBeo((b) => ({
        ...b,
        customer: {
          ...b.customer,
          name: b.customer.name || found.name,
          organization: b.customer.organization || found.organization,
          address: b.customer.address || found.address,
          contactName: b.customer.contactName || found.contactName,
          contactPhone: b.customer.contactPhone || found.contactPhone,
        },
      }))
      toast(`พบข้อมูลลูกค้าเดิม (${found.beoCount} งาน)`)
    } catch { /* offline — ignore */ }
  }
  return (
    <div className="stack">
      <h2>ข้อมูลลูกค้า</h2>
      <Field label="เบอร์โทรศัพท์" required error={errors.phone} hint="ใส่เฉพาะตัวเลข (เช่น 0630388996)">
        {/* stored as digits only; shown with dashes (098-693-2917 / 044-922-116) */}
        <input className={`input${errors.phone ? ' invalid' : ''}`} inputMode="tel" autoComplete="off" value={phoneFormat(c.phone)}
          onChange={(e) => set('phone', e.target.value.replace(/\D/g, ''))} onBlur={() => void lookup()} />
      </Field>
      <Field label="ชื่อลูกค้า" required error={errors.name} hint="กรอกชื่อ-สกุล ของลูกค้า (เช่น คุณไพบูลย์เกียรติ เขียวแก้ว)">
        <input className={`input${errors.name ? ' invalid' : ''}`} value={c.name} onChange={(e) => set('name', e.target.value)} />
      </Field>
      <Field label="หน่วยงาน / บริษัท">
        <input className="input" value={c.organization} onChange={(e) => set('organization', e.target.value)} />
      </Field>
      <details>
        <summary className="muted small" style={{ cursor: 'pointer', padding: '8px 0' }}>ที่อยู่และผู้ประสานงาน (ไม่บังคับ)</summary>
        <div className="stack" style={{ marginTop: 8 }}>
          <Field label="ที่อยู่"><input className="input" value={c.address} onChange={(e) => set('address', e.target.value)} /></Field>
          <div className="grid2">
            <Field label="ผู้ประสานงานหน้างาน"><input className="input" value={c.contactName} onChange={(e) => set('contactName', e.target.value)} /></Field>
            <Field label="เบอร์ผู้ประสานงาน"><input className="input" inputMode="tel" value={phoneFormat(c.contactPhone)} onChange={(e) => set('contactPhone', e.target.value.replace(/\D/g, ''))} /></Field>
          </div>
        </div>
      </details>
    </div>
  )
}

export const DEFAULT_NAME_PRESETS = ['งานเลี้ยงรุ่น', 'งานเกษียณอายุราชการ', 'งานสังสรรค์ภายใน', 'งานอบรมภายใน']

const QUICK_TIMES: [string, string, string][] = [['เช้า', '09:00', '12:00'], ['กลางวัน', '11:00', '14:00'], ['เย็น', '18:00', '22:00']]

export function StepEvent({ beo, setBeo, catalog, errors }: StepProps) {
  const ev = beo.event
  const nameRef = useRef<HTMLInputElement>(null)
  const set = (k: keyof Beo['event'], v: string) => setBeo((b) => ({ ...b, event: { ...b.event, [k]: v } }))
  const [bookings, setBookings] = useState<Booking[]>([])
  useEffect(() => {
    if (!ev.date) return
    let alive = true
    bookingsOnDate(ev.date).then((r) => { if (alive) setBookings(r.filter((x) => x.beoId !== beo.id)) }).catch(() => {})
    return () => { alive = false }
  }, [ev.date, beo.id])
  const clash = bookings.filter((b) => b.room === ev.room && ev.room !== 'นอกสถานที่')
  const floors = new Map<string, string[]>()
  // inactive rooms are hidden — but keep the one already chosen on an older BEO so it stays visible
  for (const r of catalog.settings.rooms.filter((x) => x.active !== false || x.name === ev.room)) {
    const f = r.floor || (r.name.startsWith('ปัญจดารา') ? 'ห้องปัญจดารา' : 'อื่นๆ')
    floors.set(f, [...(floors.get(f) ?? []), r.name])
  }
  return (
    <div className="stack">
      <h2>รายละเอียดงาน</h2>
      <div className="card name-card stack" style={{ gap: 10 }}>
        <label htmlFor="event-name" className="name-label">ชื่องาน <span className="req">*</span></label>
        <input id="event-name" ref={nameRef} className={`input input-lg${errors.eventName ? ' invalid' : ''}`} value={ev.name}
          placeholder="พิมพ์ชื่องาน หรือเลือกจากปุ่มด้านล่าง" onChange={(e) => set('name', e.target.value)} />
        <div className="chips">
          {(catalog.settings.eventNamePresets?.length ? catalog.settings.eventNamePresets : DEFAULT_NAME_PRESETS).map((p) => (
            <button key={p} type="button" className={`chip small${ev.name.startsWith(p) ? ' on' : ''}`} onClick={() => {
              set('name', ev.name.startsWith(p) ? ev.name : `${p} `)
              nameRef.current?.focus()
            }}>{p}</button>
          ))}
        </div>
        {errors.eventName && <div className="err">{errors.eventName}</div>}
      </div>
      <Field label={`วันที่จัดงาน${ev.date ? ` — ${thaiDate(ev.date, { weekday: true })}` : ''}`} required error={errors.date}>
        <ThaiDatePicker value={ev.date} onChange={(v) => set('date', v)} />
      </Field>
      <Field label="เวลา" required error={errors.start || errors.end}>
        <div className="chips">
          {QUICK_TIMES.map(([label, s, e]) => (
            <button key={label} type="button" className={`chip${ev.start === s && ev.end === e ? ' on' : ''}`}
              onClick={() => setBeo((b) => ({ ...b, event: { ...b.event, start: s, end: e } }))}>{label} {s}–{e}</button>
          ))}
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <input className="input" type="time" step={1800} value={ev.start} onChange={(e) => set('start', e.target.value)} aria-label="เวลาเริ่ม" />
          <span>ถึง</span>
          <input className="input" type="time" step={1800} value={ev.end} onChange={(e) => set('end', e.target.value)} aria-label="เวลาเลิก" />
        </div>
      </Field>
      <Field label="ห้องจัดงาน" required error={errors.room}>
        <div className="stack" style={{ gap: 8 }}>
          {[...floors.entries()].map(([floor, rooms]) => (
            <div key={floor}>
              <div className="small muted" style={{ marginBottom: 4 }}>{floor}</div>
              <div className="chips">
                {rooms.map((r) => {
                  const busy = bookings.some((b) => b.room === r) && r !== 'นอกสถานที่'
                  return (
                    <button key={r} type="button" className={`chip${ev.room === r ? ' on' : ''}`} onClick={() => set('room', r)}>
                      {r}{busy && <span className="badge gold" style={{ marginLeft: 4 }}>มีงาน</span>}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </Field>
      {clash.length > 0 && (
        <div className="notice gold">
          ห้อง {ev.room} มีงานในวันนี้แล้ว: {clash.map((c) => `${c.eventName} (${c.start}–${c.end}, ${c.salesName})`).join(', ')}
        </div>
      )}
    </div>
  )
}

export function StepSeating({ beo, setBeo, catalog, errors }: StepProps) {
  const s = beo.seating
  const [manualTables, setManualTables] = useState(s.tables > 0 && s.guests > 0 && s.tables !== Math.ceil(s.guests / (s.seatsPerTable || 10)))
  const noTables = s.layout.includes('ใส่จาน') || s.layout === 'ชั้นเรียน' || s.layout === 'ตัวยู'
  const update = (patch: Partial<Beo['seating']>) => setBeo((b) => {
    const next = { ...b.seating, ...patch }
    if (!manualTables && !('tables' in patch)) {
      const isNo = next.layout.includes('ใส่จาน') || next.layout === 'ชั้นเรียน' || next.layout === 'ตัวยู'
      next.tables = isNo || !next.guests ? 0 : Math.ceil(next.guests / (next.seatsPerTable || 10))
    }
    // keep set quantities in step with the number of tables
    const lines = b.lines.map((l) => (l.kind === 'set' && l.qty === b.seating.tables && next.tables > 0 ? { ...l, qty: next.tables } : l))
    return { ...b, seating: next, lines }
  })
  return (
    <div className="stack">
      <h2>แขกและการจัดโต๊ะ</h2>
      <Field label="จำนวนแขก (ท่าน)" required error={errors.guests}>
        <Stepper value={s.guests} min={0} max={5000} step={1} onChange={(v) => update({ guests: v })} />
      </Field>
      <Field label="รูปแบบการจัดโต๊ะ" required error={errors.layout}>
        <div className="choice-grid">
          {catalog.settings.tableLayouts.map((l) => (
            <button key={l} type="button" className={`choice${s.layout === l ? ' on' : ''}`} onClick={() => update({ layout: l })}>
              <span className="ico"><LayoutIcon name={l} /></span><strong>{l}</strong>
            </button>
          ))}
        </div>
      </Field>
      {!noTables && (
        <div className="card flat stack">
          <div className="row between wrap">
            <span>ที่นั่งต่อโต๊ะ</span>
            <Stepper value={s.seatsPerTable} min={1} max={30} onChange={(v) => update({ seatsPerTable: v })} />
          </div>
          <div className="row between wrap">
            <span>จำนวนโต๊ะ {!manualTables && s.guests > 0 && <span className="small muted">(คำนวณอัตโนมัติ)</span>}</span>
            <Stepper value={s.tables} min={0} max={500} onChange={(v) => { setManualTables(true); update({ tables: v }) }} />
          </div>
          <div className="row between wrap">
            <span>โต๊ะสำรอง</span>
            <Stepper value={s.spareTables} min={0} max={50} onChange={(v) => update({ spareTables: v })} />
          </div>
        </div>
      )}
    </div>
  )
}
