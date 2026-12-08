import { useCategories } from '../lib/hooks'
import { currentMonth, ensureMonth, monthOf } from '../lib/model'
import { CategoryLists } from './CategoryEditor'

/**
 * Year rollover: review every category, fixed expense, income source and savings pot
 * (the equivalent of copying "קובץ נתונים" into a new sheet), then open the year.
 */
export default function NewYearWizard({ year, onDone }: { year: number; onDone: (month?: string) => void }) {
  const cats = useCategories()
  async function open() {
    const jan = monthOf(year, 1)
    const target = currentMonth() >= jan ? currentMonth() : jan
    await ensureMonth(target)
    onDone(target)
  }
  return (
    <div className="sheet-backdrop" onClick={() => onDone()}>
      <div className="sheet tall" onClick={(e) => e.stopPropagation()}>
        <h2>פתיחת שנת {year}</h2>
        <p className="muted">
          כל ההגדרות עוברות מהשנה הקודמת. עדכן סכומים, הוסף או העבר לארכיון מה שלא רלוונטי. אפשר להגדיר הכנסה עם תאריך סיום, למשל משכורת צבא עד אוגוסט.
        </p>
        <CategoryLists cats={cats} compact />
        <div className="actions sticky">
          <button className="primary" onClick={open}>
            פתיחת {year}
          </button>
          <button onClick={() => onDone()}>אחר כך</button>
        </div>
      </div>
    </div>
  )
}
