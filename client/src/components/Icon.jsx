import {
  ArrowLeft, ArrowUp, Bell, BellRing, Building2, ChartColumn, Check, ChevronDown, ChevronUp, CircleAlert,
  CircleCheck, Clock, GraduationCap, History, House, IdCard, Info, Laptop, Landmark, LayoutDashboard,
  LayoutGrid, ListOrdered, Lock, LockOpen, LogOut, MapPin, Moon, Pencil, Plus, Sun, Ticket,
  Search, Trash2, User, UserMinus, UserPlus, Users, X,
} from 'lucide-react';

// Services store an icon name; this maps names to icons.
const ICONS = {
  'arrow-left': ArrowLeft, 'arrow-up': ArrowUp, bell: Bell, 'bell-ring': BellRing, 'building-2': Building2,
  'chart-column': ChartColumn, check: Check, 'chevron-down': ChevronDown, 'chevron-up': ChevronUp, 'circle-alert': CircleAlert,
  'circle-check': CircleCheck, clock: Clock, 'graduation-cap': GraduationCap, history: History, house: House,
  'id-card': IdCard, info: Info, laptop: Laptop, 'layout-dashboard': LayoutDashboard, 'layout-grid': LayoutGrid,
  'list-ordered': ListOrdered, lock: Lock, 'lock-open': LockOpen, 'log-out': LogOut, 'map-pin': MapPin,
  moon: Moon, pencil: Pencil, plus: Plus, sun: Sun, ticket: Ticket, landmark: Landmark, user: User, 'user-minus': UserMinus,
  'user-plus': UserPlus, users: Users, x: X, 'trash-2': Trash2, search: Search,
};

export default function Icon({ name, className }) {
  const Component = ICONS[name] ?? Building2;
  return <Component className={`lucide ${className ?? ''}`} strokeWidth={1.9} aria-hidden="true" />;
}
