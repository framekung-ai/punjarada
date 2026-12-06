import { describe, expect, it } from 'vitest'
import type { Beo } from './types'
import { fromStay, isStay, nightsBetween, STAY_CHECKIN_TIME, STAY_CHECKOUT_TIME, toStay } from './stay'

const base = { event: { name: '', date: '', start: '', end: '', room: '' }, eventType: '', seating: { guests: 0, layout: '', tables: 0, seatsPerTable: 10, spareTables: 0 } } as unknown as Beo
const settings = { rooms: [] }

describe('ห้องพัก (stay)', () => {
  it('recognises the stay type only', () => {
    expect(isStay({ eventType: 'ห้องพัก' })).toBe(true)
    expect(isStay({ eventType: ' ห้องพัก ' })).toBe(true)
    expect(isStay({ eventType: 'งานเลี้ยง' })).toBe(false)
  })

  it('counts nights between check-in and check-out', () => {
    expect(nightsBetween('2026-10-01', '2026-10-03')).toBe(2)
    expect(nightsBetween('2026-10-03', '2026-10-01')).toBe(0)
    expect(nightsBetween('', '2026-10-01')).toBe(0)
  })

  it('fills defaults: check-in 14:00, check-out 12:00 the next day', () => {
    const b = toStay({ ...base, event: { ...base.event, date: '2026-10-01' } }, 'ห้องพัก', settings)
    expect(b.event.start).toBe(STAY_CHECKIN_TIME)
    expect(b.event.end).toBe(STAY_CHECKOUT_TIME)
    expect(b.stay?.checkOut).toBe('2026-10-02')
    expect(b.seating.tables).toBe(0)
    expect(b.seating.layout).toBe('ห้องพัก')
  })

  it('leaving ห้องพัก removes the stay-only values', () => {
    const stay = toStay({ ...base, event: { ...base.event, date: '2026-10-01' } }, 'ห้องพัก', settings)
    const back = fromStay(stay, 'งานเลี้ยง')
    expect(back.stay).toBeUndefined()
    expect(back.eventType).toBe('งานเลี้ยง')
    expect(back.seating.layout).toBe('')
  })
})
