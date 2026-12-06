// "ห้องพัก" (hotel room booking). Uses the same BEO document, but asks for far less:
// no event name, banquet room or tables — only check-in / check-out dates & times, guests and
// how the meal is served (ห้องพัก / ใส่กล่องกลับบ้าน).
import type { Beo, Settings } from './types'
import { addDaysIso } from './thai'
import { GUEST_ROOM } from './roomService'

export const STAY_TYPE = 'ห้องพัก'
export const STAY_CHECKIN_TIME = '14:00'
export const STAY_CHECKOUT_TIME = '12:00'
/** how the meal is served for a stay */
export const STAY_LAYOUTS = ['ห้องพัก', 'ใส่กล่องกลับบ้าน'] as const

export const isStayType = (eventType: string | undefined) => (eventType ?? '').trim() === STAY_TYPE
export const isStay = (b: Pick<Beo, 'eventType'>) => isStayType(b.eventType)

/** nights between check-in and check-out (YYYY-MM-DD) */
export function nightsBetween(checkIn: string, checkOut: string): number {
  if (!checkIn || !checkOut) return 0
  const ms = new Date(`${checkOut}T00:00:00`).getTime() - new Date(`${checkIn}T00:00:00`).getTime()
  return Math.max(0, Math.round(ms / 86_400_000))
}

/** switch a BEO to ห้องพัก: fill the defaults (check-in 14:00, check-out 12:00 next day) */
export function toStay(b: Beo, eventType: string, settings: Pick<Settings, 'rooms'>): Beo {
  void settings
  const checkIn = b.event.date || todayIsoLocal()
  return {
    ...b,
    eventType,
    stay: { checkOut: b.stay?.checkOut && b.stay.checkOut > checkIn ? b.stay.checkOut : addDaysIso(checkIn, 1) },
    customer: { ...b.customer },
    event: { ...b.event, name: eventType, room: GUEST_ROOM, date: checkIn, start: b.event.start || STAY_CHECKIN_TIME, end: b.event.end || STAY_CHECKOUT_TIME },
    seating: { ...b.seating, layout: STAY_LAYOUTS.includes(b.seating.layout as never) ? b.seating.layout : STAY_LAYOUTS[0], tables: 0, spareTables: 0 },
  }
}

/** leaving ห้องพัก: drop the stay-only values (the ones typed by the user are kept) */
export function fromStay(b: Beo, eventType: string): Beo {
  const { stay: _s, ...rest } = b
  void _s
  const autoName = b.event.name === STAY_TYPE
  return {
    ...rest,
    eventType,
    event: { ...b.event, name: autoName ? '' : b.event.name, room: b.event.room === GUEST_ROOM ? '' : b.event.room, start: '', end: '' },
    seating: { ...b.seating, layout: STAY_LAYOUTS.includes(b.seating.layout as never) ? '' : b.seating.layout },
  }
}

function todayIsoLocal(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
