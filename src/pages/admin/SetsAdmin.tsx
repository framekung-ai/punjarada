import { useMemo, useState } from 'react'
import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Plus, Search, Users, X } from 'lucide-react'
import type { CourseId, Cuisine, DrinkKey, MenuSet, SetItem } from '../../lib/types'
import { COURSE_LABEL, CUISINE_LABEL, CUISINES } from '../../lib/types'
import { guessCourse, itemCuisine, setCuisine } from '../../lib/cuisine'
import { useReadyCatalog } from '../../lib/catalog'
import { deleteCatalogDoc, newId, saveCatalogDoc } from '../../lib/db'
import { displayName } from '../../lib/pricing'
import { num } from '../../lib/thai'
import { Field, Sheet, useConfirm } from '../../components/ui'
import { HintTip } from '../wizard/CartDrawer'
import { useSaver } from './CatalogAdmin'

const COURSES = Object.keys(COURSE_LABEL) as CourseId[]
const STEP_NAMES = ['ข้อมูลเซ็ต', 'รายการอาหาร', 'เครื่องดื่มและเงื่อนไข'] as const

/** drinks that can be included in a set (checkboxes) — the label is what the document prints */
const DRINK_KEYS: DrinkKey[] = ['water', 'chrysanthemum']
const DRINK_LABEL: Record<DrinkKey, string> = { water: 'น้ำแข็ง-น้ำเปล่า', chrysanthemum: 'เก๊กฮวย' }

/** the saved drinks text = checked drinks + the "อื่น" text (same field as before, so documents are unchanged) */
function composeDrinks(includes: DrinkKey[], other: string): string {
  return [...DRINK_KEYS.filter((k) => includes.includes(k)).map((k) => DRINK_LABEL[k]), other.trim()].filter(Boolean).join(', ')
}
/** reads a saved drinks text back: everything that is not a known drink label is "อื่น" */
function otherOf(text: string): string {
  const known = new Set(Object.values(DRINK_LABEL))
  return text.split(',').map((x) => x.trim()).filter((x) => x && !known.has(x)).join(', ')
}

const blankSet = (cuisine: Cuisine): MenuSet => ({
  id: '', name: '', cuisine, pricePerTable: cuisine === 'th' ? 2500 : 3000, servingSize: 'large', seats: '10–12 ที่', items: [], drinksText: '',
  includes: [], addOnOffers: [], visibility: 'all', note: '', active: true, sort: 99,
})

export function SetsAdmin() {
  const catalog = useReadyCatalog()
  const save = useSaver()
  const confirm = useConfirm()
  const [edit, setEdit] = useState<MenuSet | null>(null)
  const [style, setStyle] = useState<Cuisine>('cn')
  const list = catalog.menuSets.filter((s) => setCuisine(s) === style)
  return (
    <div className="stack">
      <div className="page-head">
        <h1>เซ็ตเมนู</h1>
        <button className="btn primary" onClick={() => setEdit(blankSet(style))}>+ สร้างเซ็ต{CUISINE_LABEL[style]}</button>
      </div>
      <div className="seg" role="tablist" aria-label="สไตล์อาหาร">
        {CUISINES.map((k) => (
          <button key={k} role="tab" aria-selected={style === k} className={style === k ? 'on' : ''} onClick={() => setStyle(k)}>
            เซ็ตเมนู{CUISINE_LABEL[k]}<span className="n">{catalog.menuSets.filter((x) => setCuisine(x) === k).length}</span>
          </button>
        ))}
      </div>
      {list.length === 0 && <div className="notice info">ยังไม่มีเซ็ตเมนู{CUISINE_LABEL[style]} — กด “สร้างเซ็ต” หรือนำเข้าไฟล์ CSV ที่หน้า “นำเข้าข้อมูล”</div>}
      <div className="menu-list">
        {list.map((s) => (
          <div key={s.id} className="set-card" style={s.active ? undefined : { opacity: .55 }}>
            <div className="row between"><strong>{s.name}</strong>
              <span className={`badge ${s.visibility === 'all' ? 'ok' : s.visibility === 'regularOnly' ? 'gold' : 'gray'}`}>
                {s.visibility === 'all' ? 'ทุกคน' : s.visibility === 'regularOnly' ? 'ลูกค้าประจำ' : 'ซ่อน'}
              </span>
            </div>
            <div className="price num">{num(s.pricePerTable)} <span className="small muted">บาท / โต๊ะ{s.seats ? ` · ${s.seats}` : ''}</span></div>
            <div className="small muted">{s.items.map((i) => i.name).join(' · ')}</div>
            <div className="row">
              <button className="btn small" onClick={() => setEdit(s)}>แก้ไข</button>
              <button className="btn small" onClick={() => setEdit({ ...s, id: '', name: `${s.name} (สำเนา)` })}>คัดลอก</button>
              {!s.active && <span className="badge gray" style={{ marginLeft: 'auto' }}>ปิดใช้งาน</span>}
            </div>
          </div>
        ))}
      </div>
      {edit && <SetEditor value={edit} onClose={() => setEdit(null)}
        onSave={async (s) => { const id = s.id || newId('menuSets'); if (await save(() => saveCatalogDoc('menuSets', id, s))) setEdit(null) }}
        onDelete={async (s) => { if (await confirm({ title: `ลบเซ็ต “${s.name}”?`, message: 'เอกสารเก่าที่ใช้เซ็ตนี้ยังแสดงรายการเดิม · ถ้าแค่ไม่อยากให้ Sales เห็น ให้เอาติ๊ก “เปิดใช้งาน” ออก', confirmText: 'ลบเซ็ต', danger: true }) && await save(() => deleteCatalogDoc('menuSets', s.id), 'ลบแล้ว')) setEdit(null) }} />}
    </div>
  )
}

/** 3 steps: 1 ข้อมูลเซ็ต → 2 รายการอาหาร → 3 เครื่องดื่มและเงื่อนไข. Saves the same MenuSet shape as before. */
function SetEditor({ value, onClose, onSave, onDelete }: {
  value: MenuSet; onClose: () => void; onSave: (s: MenuSet) => Promise<void>; onDelete: (s: MenuSet) => Promise<void>
}) {
  const catalog = useReadyCatalog()
  const [s, setS] = useState<MenuSet>(value)
  const [step, setStep] = useState(0)
  const [picker, setPicker] = useState(false)
  const [q, setQ] = useState('')
  const [quick, setQuick] = useState('')
  const [quickCourse, setQuickCourse] = useState<CourseId>('main')
  const [lastAdded, setLastAdded] = useState('')
  const [otherText, setOtherText] = useState(() => otherOf(value.drinksText))
  const [otherOn, setOtherOn] = useState(() => otherOf(value.drinksText) !== '')
  const cuisine = setCuisine(s)
  const nameOk = s.name.trim().length > 0
  const canSave = nameOk && s.items.length > 0

  const set = <K extends keyof MenuSet>(k: K, v: MenuSet[K]) => setS((x) => ({ ...x, [k]: v }))
  const matches = useMemo(() => {
    const t = q.trim()
    if (!t) return []
    return catalog.menuItems.filter((m) => m.active && m.course !== 'drink' && m.name.includes(t) && itemCuisine(m, catalog.categories) === cuisine).slice(0, 12)
  }, [q, catalog, cuisine])

  const alaCarte = s.items.reduce((sum, it) => sum + (catalog.menuItems.find((m) => m.id === it.menuItemId)?.price ?? 0), 0)
  const unpriced = s.items.filter((it) => !(catalog.menuItems.find((m) => m.id === it.menuItemId)?.price)).length

  const move = (i: number, d: number) => setS((x) => {
    const items = [...x.items]
    const j = i + d
    if (j < 0 || j >= items.length) return x
    ;[items[i], items[j]] = [items[j], items[i]]
    return { ...x, items }
  })
  const removeAt = (i: number) => set('items', s.items.filter((_, k) => k !== i))
  const setCourseAt = (i: number, c: CourseId) => set('items', s.items.map((x, k) => (k === i ? { ...x, course: c } : x)))
  const addItem = (mId: string, variant?: string) => {
    const m = catalog.menuItems.find((x) => x.id === mId)
    if (!m) return
    const it: SetItem = { course: m.course, menuItemId: m.id, name: variant ? `${m.name}${variant}` : m.name, ...(variant ? { variant } : {}) }
    set('items', [...s.items, it])
    setLastAdded(it.name)
    setQ('')
  }
  /** the quick-add box starts with what was searched for */
  const quickName = quick || q.trim()
  const addQuick = () => {
    const name = quickName.trim()
    if (!name) return
    set('items', [...s.items, { course: quickCourse, name }])
    setLastAdded(name)
    setQuick('')
    setQ('')
  }
  const toggleInclude = (k: DrinkKey) => set('includes', s.includes.includes(k) ? s.includes.filter((x) => x !== k) : [...s.includes, k])
  const finalSet: MenuSet = { ...s, drinksText: composeDrinks(s.includes, otherOn ? otherText : '') }

  return (
    <Sheet open locked onClose={onClose} title={s.id ? `แก้ไข ${value.name}` : 'สร้างเซ็ตเมนู'} footer={
      <div className="row">
        {s.id && <button className="btn danger" onClick={() => void onDelete(s)}>ลบ</button>}
        {step > 0 && <button className="btn" onClick={() => setStep(step - 1)}><ChevronLeft size={18} aria-hidden /> ย้อนกลับ</button>}
        {step < 2
          ? <button className="btn primary grow" disabled={(step === 0 && !nameOk) || (step === 1 && s.items.length === 0)} onClick={() => setStep(step + 1)}>ถัดไป <ChevronRight size={18} aria-hidden /></button>
          : <button className="btn primary grow" disabled={!canSave} onClick={() => void onSave(finalSet)}>บันทึกเซ็ต</button>}
      </div>}>

      <nav className="set-steps" aria-label="ขั้นตอนสร้างเซ็ต">
        {STEP_NAMES.map((n, i) => (
          <button key={n} type="button" className={`set-step${i === step ? ' cur' : ''}${i < step ? ' done' : ''}`} aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}>
            <span className="num-dot">{i < step ? <Check size={14} aria-hidden /> : i + 1}</span>
            <span>{n}</span>
          </button>
        ))}
      </nav>

      {step === 0 && (
        <div className="stack">
          <Field label="ชื่อเซ็ต" required hint={nameOk || !s.name ? undefined : 'กรอกชื่อเซ็ต'}>
            <input className="input input-lg" autoFocus value={s.name} placeholder="เช่น ชุดจักรพรรดิ" onChange={(e) => set('name', e.target.value)} />
          </Field>
          <Field label="สไตล์เซ็ต" hint="เซ็ตจะแสดงในแท็บ “เซ็ตเมนูจีน” หรือ “เซ็ตเมนูไทย” ของ Sales">
            <div className="choice-grid">
              {CUISINES.map((k) => (
                <button key={k} type="button" className={`choice${cuisine === k ? ' on' : ''}`} aria-pressed={cuisine === k} onClick={() => set('cuisine', k)}>
                  <strong>อาหาร{CUISINE_LABEL[k]}</strong>
                </button>
              ))}
            </div>
          </Field>
          <Field label="ขนาดเสิร์ฟ">
            <div className="choice-grid">
              <button type="button" className={`choice${s.servingSize === 'large' ? ' on' : ''}`} aria-pressed={s.servingSize === 'large'} onClick={() => setS({ ...s, servingSize: 'large', seats: '10–12 ที่' })}>
                <span className="ico"><Users size={22} aria-hidden /></span><strong>จานใหญ่</strong><span className="small muted">10–12 ที่</span>
              </button>
              <button type="button" className={`choice${s.servingSize === 'medium' ? ' on' : ''}`} aria-pressed={s.servingSize === 'medium'} onClick={() => setS({ ...s, servingSize: 'medium', seats: '5–6 ที่' })}>
                <span className="ico"><Users size={22} aria-hidden /></span><strong>จานกลาง</strong><span className="small muted">5–6 ที่</span>
              </button>
            </div>
          </Field>
          <div className="grid2">
            <Field label="ราคาต่อโต๊ะ">
              <div className="input-affix">
                <input className="input num" inputMode="decimal" value={s.pricePerTable} onChange={(e) => set('pricePerTable', Number(e.target.value.replace(/[^\d.]/g, '')) || 0)} aria-label="ราคาต่อโต๊ะ" />
                <span>บาท/โต๊ะ</span>
              </div>
            </Field>
            <Field label="จำนวนที่นั่ง">
              <input className="input" value={s.seats} placeholder="เช่น 10 ที่" onChange={(e) => set('seats', e.target.value)} aria-label="จำนวนที่นั่ง" />
            </Field>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="stack">
          <div className="row between wrap">
            <strong>รายการอาหารในเซ็ต ({s.items.length})</strong>
            <span className="hint-anchor">
              {s.items.length === 0 && <HintTip text="ไม่มีรายการอาหาร? เพิ่มเลย" />}
              <button type="button" className="btn primary small" onClick={() => setPicker(true)}><Plus size={16} aria-hidden /> เพิ่มรายการ</button>
            </span>
          </div>

          {s.items.length === 0 ? (
            <div className="empty-set">ยังไม่มีรายการอาหาร — กด “เพิ่มรายการ” เพื่อหยิบจากเมนู หรือพิมพ์ชื่ออาหารเองได้</div>
          ) : (
            <ul className="set-cart" aria-label="รายการในเซ็ต">
              {s.items.map((it, i) => (
                <li key={i} className="set-cart-row">
                  <span className="set-cart-no num">{i + 1}</span>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="set-cart-name">{it.name}</div>
                    <select className="input set-course" value={it.course} aria-label={`ประเภทของ ${it.name}`} onChange={(e) => setCourseAt(i, e.target.value as CourseId)}>
                      {COURSES.map((c) => <option key={c} value={c}>{COURSE_LABEL[c]}</option>)}
                    </select>
                  </div>
                  <div className="set-cart-actions">
                    <button type="button" className="icon-btn" aria-label={`เลื่อน ${it.name}ขึ้น`} onClick={() => move(i, -1)} disabled={i === 0}><ChevronUp size={18} aria-hidden /></button>
                    <button type="button" className="icon-btn" aria-label={`เลื่อน ${it.name} ลง`} onClick={() => move(i, 1)} disabled={i === s.items.length - 1}><ChevronDown size={18} aria-hidden /></button>
                    <button type="button" className="icon-btn danger" aria-label={`ลบ ${it.name}`} onClick={() => removeAt(i)}><X size={18} aria-hidden /></button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="notice info small">
            มูลค่าเมนูเดี่ยวรวม {num(alaCarte)} บาท{unpriced ? ` (ไม่นับ ${unpriced} เมนูที่ไม่มีราคาเดี่ยว)` : ''} · ราคาเซ็ต {num(s.pricePerTable)} บาท
            {alaCarte > s.pricePerTable ? ` · ลูกค้าประหยัด ${num(alaCarte - s.pricePerTable)} บาท` : ''}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="stack">
          <div className="card flat stack">
            <strong>เครื่องดื่มบริการ</strong>
            <div className="small muted">ติ๊กเครื่องดื่มที่บริการในเซ็ต ระบบจะไม่เพิ่ม FOC ซ้ำกับที่มีในเซ็ต</div>
            <label className="check-row"><input type="checkbox" checked={s.includes.includes('water')} onChange={() => toggleInclude('water')} /> {DRINK_LABEL.water}</label>
            <label className="check-row"><input type="checkbox" checked={s.includes.includes('chrysanthemum')} onChange={() => toggleInclude('chrysanthemum')} /> {DRINK_LABEL.chrysanthemum}</label>
            <label className="check-row"><input type="checkbox" checked={otherOn} onChange={(e) => { setOtherOn(e.target.checked); if (!e.target.checked) setOtherText('') }} /> อื่น (โปรดระบุ)</label>
            {otherOn && (
              <input className="input" autoFocus value={otherText} placeholder="เช่น น้ำดื่ม-น้ำแข็ง, น้ำอัดลม" onChange={(e) => setOtherText(e.target.value)} aria-label="เครื่องดื่มอื่นๆ" />
            )}
            <div className="small">บนเอกสาร: <span className="muted">{composeDrinks(s.includes, otherOn ? otherText : '') || '-'}</span></div>
          </div>

          <Field label="สิทธิแลกซื้อราคาพิเศษ (ถ้ามี)">
            {s.addOnOffers.map((o, i) => (
              <div key={i} className="row">
                <select className="input grow" value={o.menuItemId} onChange={(e) => {
                  const m = catalog.menuItems.find((x) => x.id === e.target.value)
                  set('addOnOffers', s.addOnOffers.map((x, k) => (k === i ? { ...x, menuItemId: e.target.value, name: m?.name ?? '' } : x)))
                }}>
                  {catalog.menuItems.filter((m) => m.active && !m.setOnly).map((m) => <option key={m.id} value={m.id}>{displayName(m)} ({num(m.price)})</option>)}
                </select>
                <input className="input num" style={{ width: 100 }} value={o.specialPrice} onChange={(e) => set('addOnOffers', s.addOnOffers.map((x, k) => (k === i ? { ...x, specialPrice: Number(e.target.value) || 0 } : x)))} aria-label="ราคาพิเศษ" />
                <button type="button" className="icon-btn danger" aria-label="ลบสิทธิแลกซื้อ" onClick={() => set('addOnOffers', s.addOnOffers.filter((_, k) => k !== i))}><X size={18} aria-hidden /></button>
              </div>
            ))}
            <button type="button" className="btn small" onClick={() => {
              const m = catalog.menuItems.find((x) => x.active && !x.setOnly)
              if (m) set('addOnOffers', [...s.addOnOffers, { menuItemId: m.id, name: m.name, specialPrice: m.price, maxQty: 1 }])
            }}><Plus size={16} aria-hidden /> เพิ่มสิทธิแลกซื้อ</button>
          </Field>

          <Field label="ใครเห็นเซ็ตนี้">
            <div className="chips">
              {([['all', 'ทุกคน'], ['regularOnly', 'เฉพาะลูกค้าประจำ'], ['hidden', 'ซ่อน']] as [MenuSet['visibility'], string][]).map(([v, l]) => (
                <button key={v} type="button" className={`chip small${s.visibility === v ? ' on' : ''}`} aria-pressed={s.visibility === v} onClick={() => set('visibility', v)}>{l}</button>
              ))}
            </div>
          </Field>
          <Field label="หมายเหตุ (สำหรับ Sales)"><input className="input" value={s.note} onChange={(e) => set('note', e.target.value)} /></Field>
          <label className="check-row"><input type="checkbox" checked={s.active} onChange={(e) => set('active', e.target.checked)} /> เปิดใช้งาน</label>
        </div>
      )}

      <Sheet open={picker} locked className="picker-sheet" onClose={() => setPicker(false)} title="เพิ่มรายการอาหารในเซ็ต"
        footer={<button className="btn primary block big" onClick={() => setPicker(false)}>เสร็จ ({s.items.length} รายการ)</button>}>
        <div className="search-wrap">
          <Search className="search-ico" size={18} aria-hidden />
          <input className="input search-input" type="search" placeholder="ค้นหาเมนู…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหาเมนู" />
        </div>
        {lastAdded && <div className="small added-note"><Check size={14} aria-hidden /> เพิ่ม “{lastAdded}” แล้ว</div>}
        {!q.trim() && <div className="small muted picker-hint">พิมพ์ชื่ออาหารเพื่อค้นหาในเมนู{CUISINE_LABEL[cuisine]}</div>}
        {q.trim() && matches.length > 0 && (
          <div className="menu-list picker-list">
            {matches.map((m) => (
              <div key={m.id} className="menu-card picker-item">
                <div className="grow">
                  <div className="name">{displayName(m)}</div>
                  <div className="small muted num">{m.price ? `${num(m.price)} บาท` : 'เฉพาะเซ็ต'}</div>
                </div>
                <div className="picker-actions">
                  {m.variants.length
                    ? m.variants.map((v) => <button key={v} type="button" className="btn small" onClick={() => addItem(m.id, v)}>+ {v}</button>)
                    : <button type="button" className="btn small primary" onClick={() => addItem(m.id)}><Plus size={16} aria-hidden /> เพิ่ม</button>}
                </div>
              </div>
            ))}
          </div>
        )}
        {q.trim() && matches.length === 0 && (
          <div className="quick-empty">
            <div className="small muted">ไม่พบ “{q.trim()}” ในเมนู{CUISINE_LABEL[cuisine]}</div>
            <div className="card flat stack quick-add">
              <strong>ไม่มีในเมนู? เพิ่มชื่อรายการลงไปได้เลย</strong>
              <div className="row wrap">
                <input className="input grow" style={{ minWidth: 160 }} value={quickName} placeholder="ชื่ออาหาร" aria-label="ชื่ออาหารที่เพิ่มด่วน"
                  onChange={(e) => { setQuick(e.target.value); setQuickCourse(guessCourse(e.target.value.trim())) }}
                  onKeyDown={(e) => { if (e.key === 'Enter') addQuick() }} />
                <select className="input" style={{ width: 'auto' }} value={quickCourse} aria-label="ประเภทอาหาร" onChange={(e) => setQuickCourse(e.target.value as CourseId)}>
                  {COURSES.map((c) => <option key={c} value={c}>{COURSE_LABEL[c]}</option>)}
                </select>
              </div>
              <button type="button" className="btn primary" disabled={!quickName.trim()} onClick={addQuick}><Plus size={16} aria-hidden /> เพิ่มทันที</button>
            </div>
          </div>
        )}
      </Sheet>
    </Sheet>
  )
}
