// Drawn pictures, used until real project photos are added.
export function ServiceArt({ slug, className = '' }) {
  return (
    <svg
      viewBox="0 0 320 180"
      className={`block w-full ${className}`}
      role="img"
      aria-label={slug === 'wood' ? 'Wooden door' : 'Fence'}
      preserveAspectRatio="xMidYMid slice"
    >
      <rect width="320" height="180" fill="var(--color-brand-50)" />
      {slug === 'wood' ? (
        <g fill="var(--color-accent-500)">
          <rect x="105" y="20" width="110" height="160" rx="4" />
          {[40, 108].map((y) => (
            <rect
              key={y}
              x="122"
              y={y}
              width="76"
              height="54"
              rx="3"
              fill="var(--color-accent-400)"
            />
          ))}
          <circle cx="200" cy="101" r="5" fill="var(--color-accent-700)" />
          <rect y="170" width="320" height="10" />
        </g>
      ) : (
        <g>
          <rect y="150" width="320" height="30" fill="var(--color-brand-200)" />
          {[20, 90, 160, 230, 300].map((x) => (
            <rect
              key={x}
              x={x - 5}
              y="50"
              width="10"
              height="110"
              rx="2"
              fill="var(--color-brand-700)"
            />
          ))}
          {[68, 96, 124].map((y) => (
            <rect
              key={y}
              x="20"
              y={y}
              width="280"
              height="5"
              fill="var(--color-brand-500)"
            />
          ))}
        </g>
      )}
    </svg>
  )
}
