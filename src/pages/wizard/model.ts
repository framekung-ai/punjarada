import type { AppUser, Beo, BeoLine, Catalog, Cuisine, MealTemplate, MenuItem, MenuSet, Service } from '../../lib/types'
import { newKey } from '../../lib/pricing'
import { mainCuisine, setCuisine, THAI_TEMPLATE } from '../../lib/cuisine'
import { isRoomService } from '../../lib/roomService'
import { isStay, nightsBetween } from '../../lib/stay'

/** step ids: 0 ประเภทงาน · 1 ลูกค้า · 2 รายละเอียดงาน · 3 แขกและโต๊ะ (ห้องพัก: วันเข้าพัก + ผู้เข้าพัก) · 4 อาหาร · 5 สรุป · 6 Room service (ห้อง + วัน/เวลาที่สั่ง) */
export const STEPS = ['ประเภทงาน', 'ลูกค้า', 'รายละเอียดงาน', 'แขกและโต๊ะ', 'อาหารและบริการ', 'สรุปและยืนยัน', 'ห้องพักและเวลาที่สั่ง'] as const
export const STEP_ROOM_SERVICE = 6
/** ห้องพัก: the check-in / check-out step replaces "รายละเอียดงาน" (2) and the tables step */
export const STEP_STAY = 3
const FULL_FLOW = [0, 1, 2, 3, 4, 5]
/** Room service: no customer / event name / banquet room / tables — one page for room no. + order date/time */
const ROOM_SERVICE_FLOW = [0, STEP_ROOM_SERVICE, 4, 5]
/** ห้องพัก: customer → dates/guests → meal → summary */
const STAY_FLOW = [0, 1, STEP_STAY, 4, 5]
export function flowFor(b: Pick<Beo, 'eventType'>): number[] {
  if (isRoomService(b)) return ROOM_SERVICE_FLOW
  if (isStay(b)) return STAY_FLOW
  return FULL_FLOW
}
/** the first step after the customer (where the event / stay / room details are filled) */
export function detailStep(b: Pick<Beo, 'eventType'>): number {
  if (isRoomService(b)) return STEP_ROOM_SERVICE
  return isStay(b) ? STEP_STAY : 2
}
/** heading shown for a step (ห้องพัก uses its own wording for step 3) */
export function stepTitle(step: number, b: Pick<Beo, 'eventType'>): string {
  if (step === STEP_STAY && isStay(b)) return 'วันเข้าพักและผู้เข้าพัก'
  return STEPS[step]
}

export function emptyBeo(user: AppUser): Beo {
  return {
    docNo: null, status: 'draft', revision: 0, eventType: '',
    customer: { name: '', phone: '', organization: '', address: '', contactName: '', contactPhone: '' },
    event: { name: '', date: '', start: '', end: '', room: '' },
    seating: { guests: 0, layout: '', tables: 0, seatsPerTable: 10, spareTables: 0 },
    lines: [], discount: 0, terms: [], note: '',
    totals: { subtotal: 0, discount: 0, vat: 0, grandTotal: 0, focValue: 0 },
    salesUid: user.uid, salesName: user.displayName,
  }
}

/** Copy of an old BEO as a fresh draft (for repeat customers). */
export function copyAsNew(src: Beo, user: AppUser): Beo {
  const b = emptyBeo(user)
  return {
    ...b,
    eventType: src.eventType,
    ...(src.roomNo !== undefined ? { roomNo: src.roomNo } : {}),
    customer: { ...src.customer },
    event: { ...src.event, date: '' },
    seating: { ...src.seating },
    // a copy starts at normal prices: no free items / discount from the original approval
    lines: src.lines.filter((l) => l.kind !== 'foc').map(({ free: _free, ...l }) => { void _free; return { ...l, key: newKey() } }),
    terms: [...src.terms],
    note: src.note,
  }
}

export type StepErrors = Record<string, string>

export function validateStep(step: number, b: Beo): StepErrors {
  const e: StepErrors = {}
  if (step === 0 && !b.eventType) e.eventType = 'เลือกประเภทงาน'
  if (step === 1) {
    if (!b.customer.name.trim()) e.name = 'กรอกชื่อลูกค้า'
    const d = b.customer.phone.replace(/\D/g, '')
    if (d.length < 9) e.phone = 'กรอกเบอร์โทรอย่างน้อย 9 หลัก'
  }
  if (step === 2 && !isStay(b)) {
    if (!b.event.name.trim()) e.eventName = 'กรอกชื่องาน'
    if (!b.event.date) e.date = 'เลือกวันที่จัดงาน'
    if (!b.event.start) e.start = 'เลือกเวลาเริ่ม'
    if (b.event.start && b.event.end && b.event.end <= b.event.start) e.end = 'เวลาเลิกต้องหลังเวลาเริ่ม'
    if (!b.event.room) e.room = 'เลือกห้องจัดงาน'
  }
  if (step === STEP_STAY && isStay(b)) {
    if (!b.event.date) e.date = 'เลือกวันที่เช็กอิน'
    if (!b.stay?.checkOut || b.stay.checkOut <= b.event.date) e.checkOut = 'เลือกวันที่เช็กเอาท์หลังวันเช็กอิน'
    if (!b.event.start) e.start = 'ระบุเวลาเช็กอิน'
    if (!b.event.end) e.end = 'ระบุเวลาเช็กเอาท์'
    if (!(b.seating.guests > 0)) e.guests = 'ระบุจำนวนผู้เข้าพัก'
    if (!b.seating.layout) e.layout = 'เลือกรูปแบบการจัดอาหาร'
  } else if (step === STEP_STAY) {
    if (!(b.seating.guests > 0)) e.guests = 'ระบุจำนวนแขก'
    if (!b.seating.layout) e.layout = 'เลือกรูปแบบการจัดโต๊ะ'
  }
  if (step === 4 && b.lines.filter((l) => l.kind !== 'foc').length === 0) e.lines = 'เพิ่มอาหารหรือบริการอย่างน้อย 1 รายการ'
  if (step === STEP_ROOM_SERVICE) {
    if (!(b.roomNo ?? '').trim()) e.roomNo = 'กรอกเลขห้องพัก'
    if (!b.event.date) e.date = 'เลือกวันที่สั่ง'
    if (!b.event.start) e.start = 'ระบุเวลาที่สั่ง'
  }
  return e
}

/** nights of the stay, for the summary */
export const stayNights = (b: Pick<Beo, 'event' | 'stay'>) => nightsBetween(b.event.date, b.stay?.checkOut ?? '')

/** meal checklist: plated layout → 'plated'; mostly Thai food → 'thai'; otherwise Chinese banquet */
export function templateFor(catalog: Catalog, layout: string, lines: BeoLine[] = []): MealTemplate {
  const t = catalog.settings.mealTemplates
  if (layout.includes('ใส่จาน')) return t.find((x) => x.id === 'plated') ?? t[0]
  if (mainCuisine(lines) === 'th') return t.find((x) => x.id === 'thai') ?? THAI_TEMPLATE
  return t.find((x) => x.id === 'chinese') ?? t[0]
}

export function defaultQty(b: Beo): number {
  return b.seating.tables > 0 ? b.seating.tables : 1
}

export function setLine(s: MenuSet, qty: number): BeoLine {
  return {
    key: newKey(), kind: 'set', refId: s.id, name: s.name, qty, unit: 'โต๊ะ', unitPrice: s.pricePerTable, cuisine: setCuisine(s),
    detail: [s.seats && `เสิร์ฟ ${s.seats}`, s.drinksText && `เครื่องดื่ม: ${s.drinksText}`].filter(Boolean).join(' · '),
    setItems: s.items.map((i) => i.name),
  }
}

export function itemLine(m: MenuItem, qty: number, opt?: { variant?: string; option?: { label: string; price: number } }, cuisine: Cuisine = 'cn'): BeoLine {
  const name = opt?.variant ? `${m.name}${opt.variant}` : m.name
  return {
    key: newKey(), kind: 'item', refId: m.id, name, qty, cuisine,
    unit: m.unit, unitPrice: opt?.option?.price ?? m.price, course: m.course,
    detail: [opt?.option?.label, m.priceType === 'perWeight' ? `ราคาขีดละ ${m.price} บาท` : ''].filter(Boolean).join(' · ') || undefined,
  }
}

export function serviceLine(s: Service, qty = 1, price?: number): BeoLine {
  return {
    key: newKey(), kind: 'service', refId: s.id, name: s.name, qty, unit: s.unit,
    unitPrice: price ?? s.price, manualPrice: price !== undefined && price !== s.price ? true : undefined,
  }
}

export function addonLine(offer: { menuItemId: string; name: string; specialPrice: number }, course?: BeoLine['course'], cuisine: Cuisine = 'cn'): BeoLine {
  return {
    key: newKey(), kind: 'addon', refId: offer.menuItemId, name: offer.name, qty: 1, unit: 'จาน',
    unitPrice: offer.specialPrice, course, cuisine,
  }
}
