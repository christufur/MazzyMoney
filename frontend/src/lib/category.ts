import {
  ArrowLeftRight,
  Baby,
  Banknote,
  Car,
  CircleDollarSign,
  Clapperboard,
  Cookie,
  CreditCard,
  Gift,
  GraduationCap,
  HandCoins,
  HeartPulse,
  House,
  Landmark,
  PawPrint,
  Percent,
  PiggyBank,
  Plane,
  Plug,
  Receipt,
  Shapes,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Utensils,
  type LucideIcon,
} from 'lucide-react';

type Hue = 'blue' | 'teal' | 'green' | 'amber' | 'rose' | 'violet' | 'slate';
export interface IconStyle { icon: LucideIcon; hue: Hue }

const OTHER: IconStyle = { icon: Shapes, hue: 'slate' };

/** One icon and hue for each category in `backend/src/services/categories.ts`. */
const CATEGORY_ICONS: Record<string, IconStyle> = {
  Income: { icon: CircleDollarSign, hue: 'green' },
  Housing: { icon: House, hue: 'blue' },
  'Bills & Utilities': { icon: Plug, hue: 'blue' },
  'Food & Dining': { icon: Utensils, hue: 'amber' },
  Groceries: { icon: ShoppingCart, hue: 'green' },
  Snacks: { icon: Cookie, hue: 'amber' },
  Transportation: { icon: Car, hue: 'teal' },
  Shopping: { icon: ShoppingBag, hue: 'violet' },
  Entertainment: { icon: Clapperboard, hue: 'violet' },
  Healthcare: { icon: HeartPulse, hue: 'rose' },
  'Personal Care': { icon: Sparkles, hue: 'rose' },
  Travel: { icon: Plane, hue: 'teal' },
  Education: { icon: GraduationCap, hue: 'blue' },
  Insurance: { icon: ShieldCheck, hue: 'teal' },
  'Loan Payments': { icon: HandCoins, hue: 'slate' },
  'Fees & Charges': { icon: Receipt, hue: 'slate' },
  Taxes: { icon: Percent, hue: 'slate' },
  'Gifts & Donations': { icon: Gift, hue: 'rose' },
  Pets: { icon: PawPrint, hue: 'amber' },
  Childcare: { icon: Baby, hue: 'rose' },
  'Cash & ATM': { icon: Banknote, hue: 'green' },
  Transfer: { icon: ArrowLeftRight, hue: 'slate' },
  Other: OTHER,
};

export const categoryIcon = (category: string | null | undefined): IconStyle =>
  CATEGORY_ICONS[category ?? ''] ?? OTHER;

/** Plaid account types and the manual kinds in `backend/src/routes/accounts.ts`. */
const ACCOUNT_ICONS: Record<string, IconStyle> = {
  depository: { icon: Landmark, hue: 'blue' },
  credit: { icon: CreditCard, hue: 'violet' },
  loan: { icon: HandCoins, hue: 'slate' },
  investment: { icon: TrendingUp, hue: 'green' },
  retirement: { icon: PiggyBank, hue: 'green' },
  property: { icon: House, hue: 'teal' },
  vehicle: { icon: Car, hue: 'teal' },
  cash: { icon: Banknote, hue: 'green' },
};

export const accountIcon = (type: string | null | undefined): IconStyle =>
  ACCOUNT_ICONS[type ?? ''] ?? { icon: Landmark, hue: 'slate' };
