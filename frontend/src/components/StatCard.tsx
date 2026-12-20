interface StatCardProps {
  label: string
  value: string | number
  sub?: string
  color?: string
  icon?: React.ReactNode
}

export default function StatCard({ label, value, sub, color = 'var(--orange)', icon }: StatCardProps) {
  return (
    <div
      className="rounded-xl p-5 border flex flex-col gap-2"
      style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--faint)' }}>
          {label}
        </span>
        {icon && (
          <span className="opacity-60" style={{ color }}>
            {icon}
          </span>
        )}
      </div>
      <div className="flex items-end gap-2">
        <span className="text-3xl font-bold tracking-tight font-mono" style={{ color }}>
          {value}
        </span>
        {sub && (
          <span className="text-sm pb-0.5" style={{ color: 'var(--dim)' }}>
            {sub}
          </span>
        )}
      </div>
    </div>
  )
}
