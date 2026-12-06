import type { Beo } from '../../lib/types'
import { Field, Stepper } from '../../components/ui'
import { ThaiDatePicker } from '../../components/ThaiDatePicker'
import { addDaysIso, thaiDate } from '../../lib/thai'
import { nightsBetween, STAY_CHECKIN_TIME, STAY_CHECKOUT_TIME, STAY_LAYOUTS } from '../../lib/stay'
import { BedDouble, Package } from 'lucide-react'
import type { StepProps } from './StepBasics'

/** ห้องพัก step: check-in and check-out dates (two calendars), times, number of guests and how the meal is served. */
export function StepStay({ beo, setBeo, errors }: StepProps) {
  const ci = beo.event.date
  const co = beo.stay?.checkOut ?? ''
  const nights = nightsBetween(ci, co)
  const setEvent = (patch: Partial<Beo['event']>) => setBeo((b) => ({ ...b, event: { ...b.event, ...patch } }))

  // check-in moved to the same day or later → keep check-out after it (the usual 1-night stay)
  const setCheckIn = (v: string) => setBeo((b) => ({
    ...b,
    event: { ...b.event, date: v },
    stay: { checkOut: !b.stay?.checkOut || b.stay.checkOut <= v ? addDaysIso(v, 1) : b.stay.checkOut },
  }))
  const setCheckOut = (v: string) => setBeo((b) => ({ ...b, stay: { checkOut: v } }))

  return (
    <div className="stack">
      <div className="stay-dates">
        <Field label={`วันที่เช็กอิน${ci ? ` — ${thaiDate(ci, { weekday: true })}` : ''}`} required error={errors.date}>
          <ThaiDatePicker value={ci} onChange={setCheckIn} />
          <TimeRow label="เวลาเช็กอิน" def={STAY_CHECKIN_TIME} value={beo.event.start} onChange={(v) => setEvent({ start: v })} error={errors.start} />
        </Field>
        <Field label={`วันที่เช็กเอาท์${co ? ` — ${thaiDate(co, { weekday: true })}` : ''}`} required error={errors.checkOut}>
          <ThaiDatePicker value={co} onChange={setCheckOut} />
          <TimeRow label="เวลาเช็กเอาท์" def={STAY_CHECKOUT_TIME} value={beo.event.end} onChange={(v) => setEvent({ end: v })} error={errors.end} />
        </Field>
      </div>
      {nights > 0 && <div className="small"><span className="badge ok">{nights} คืน</span></div>}

      <div className="card flat stack">
        <div className="row between wrap">
          <span><strong>จำนวนผู้เข้าพัก</strong> <span className="req">*</span></span>
          <Stepper value={beo.seating.guests} min={0} max={500} step={1} onChange={(v) => setBeo((b) => ({ ...b, seating: { ...b.seating, guests: v } }))} />
        </div>
        {errors.guests && <div className="err">{errors.guests}</div>}
      </div>

      <Field label="รูปแบบการจัดอาหาร" required error={errors.layout}>
        <div className="choice-grid">
          {STAY_LAYOUTS.map((l) => {
            const Icon = l === 'ห้องพัก' ? BedDouble : Package
            return (
              <button key={l} type="button" className={`choice${beo.seating.layout === l ? ' on' : ''}`} onClick={() => setBeo((b) => ({ ...b, seating: { ...b.seating, layout: l } }))}>
                <span className="ico"><Icon size={24} aria-hidden /></span>
                <strong>{l}</strong>
              </button>
            )
          })}
        </div>
      </Field>
    </div>
  )
}

/** one default time (chip) plus free entry for any other time */
function TimeRow({ label, def, value, onChange, error, hint }: { label: string; def: string; value: string; onChange: (v: string) => void; error?: string; hint?: string }) {
  return (
    <div className="stack" style={{ gap: 6, marginTop: 8 }}>
      <div className="row wrap" style={{ gap: 8 }}>
        <button type="button" className={`chip${value === def ? ' on' : ''}`} onClick={() => onChange(def)}>
          {label} {def}{hint ? ` (${hint})` : ''}
        </button>
        <input className={`input${error ? ' invalid' : ''}`} type="time" step={1800} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} style={{ maxWidth: 160 }} />
      </div>
      {error && <div className="err">{error}</div>}
    </div>
  )
}
