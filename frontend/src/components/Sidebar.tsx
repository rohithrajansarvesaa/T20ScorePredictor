import { Activity, BarChart2, LayoutDashboard, MapPin, Zap } from 'lucide-react'
import { NavLink } from 'react-router-dom'

const NAV = [
  { path: '/',         label: 'Overview',        icon: LayoutDashboard },
  { path: '/match',    label: 'Match Explorer',   icon: BarChart2 },
  { path: '/venue',    label: 'Venue Analysis',   icon: MapPin },
  { path: '/accuracy', label: 'Over Accuracy',    icon: Activity },
  { path: '/live',     label: 'Live Prediction',  icon: Zap },
]

export default function Sidebar() {
  return (
    <aside
      className="flex flex-col w-56 flex-shrink-0 border-r"
      style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
    >
      {/* Logo */}
      <div className="px-5 py-6 border-b" style={{ borderColor: 'var(--line)' }}>
        <div className="flex items-center gap-3">
          <img
            src="/logo.png"
            alt="Ballr"
            className="w-8 h-8 rounded-lg object-contain"
          />
          <div>
            <p className="text-sm font-semibold leading-tight" style={{ color: 'var(--text)' }}>
              Ballr
            </p>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 py-4 px-3 flex flex-col gap-0.5">
        {NAV.map(({ path, label, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            end={path === '/'}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-all duration-150 ${
                isActive ? 'nav-active' : 'nav-inactive'
              }`
            }
          >
            <Icon size={16} strokeWidth={1.75} />
            {label}
          </NavLink>
        ))}
      </nav>

      {/* Footer */}
      <div className="px-4 py-4 border-t" style={{ borderColor: 'var(--line)' }}>
        <p className="text-xs" style={{ color: 'var(--faint)' }}>
          XGBoost + Ollama
        </p>
        <p className="text-xs mt-0.5" style={{ color: 'var(--faint)' }}>
          SHAP explanations
        </p>
      </div>
    </aside>
  )
}
