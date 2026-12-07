import { ShoppingBasket, Utensils, Car, House, Zap, Repeat, ShoppingBag, HeartPulse, Plane, Ticket, Gift, Receipt, TrendingUp, Banknote, Briefcase, ArrowLeftRight, Circle } from 'lucide-react'

const ICONS: Record<string, typeof Circle> = {
  Groceries: ShoppingBasket,
  Dining: Utensils,
  Transport: Car,
  Rent: House,
  Utilities: Zap,
  Subscriptions: Repeat,
  Shopping: ShoppingBag,
  Health: HeartPulse,
  Travel: Plane,
  Entertainment: Ticket,
  'Gifts & family': Gift,
  Fees: Receipt,
  Investing: TrendingUp,
  Salary: Banknote,
  'Side income': Briefcase,
  Transfer: ArrowLeftRight,
}

const SLOT: Record<string, number> = { Groceries: 3, Dining: 2, Transport: 1, Rent: 5, Utilities: 4, Subscriptions: 6, Shopping: 2, Health: 3, Travel: 1, Entertainment: 5, 'Gifts & family': 6, Fees: 4, Investing: 3, Salary: 3, 'Side income': 1 }

/** Series colour for a spending category, so the same category keeps its colour everywhere. */
export const categoryColor = (category: string) => (SLOT[category] ? `var(--series-${SLOT[category]})` : 'var(--ink-3)')

export function CategoryIcon({ category }: { category: string }) {
  const Icon = ICONS[category] ?? Circle
  return (
    <span className="cat-icon" style={{ ['--c' as string]: categoryColor(category) }} aria-hidden>
      <Icon size={13} strokeWidth={1.7} />
    </span>
  )
}

/** The bare 14px category icon, coloured by its category (used inside chart pills). */
export function CategoryGlyph({ category }: { category: string }) {
  const Icon = ICONS[category] ?? Circle
  return <Icon size={14} strokeWidth={1.7} aria-hidden style={{ color: categoryColor(category) }} />
}
