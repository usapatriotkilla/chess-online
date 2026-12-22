import './Snowfall.css'

const snowflakes = Array.from({ length: 36 }, (_, index) => ({
  id: index,
  left: `${(index * 37) % 100}%`,
  duration: `${12 + ((index * 7) % 16)}s`,
  delay: `${-((index * 11) % 28)}s`,
  drift: `${((index * 19) % 100) - 50}px`,
  size: `${3 + ((index * 13) % 5)}px`,
  opacity: 0.35 + ((index * 17) % 55) / 100,
}))

export default function Snowfall() {
  return (
    <div className="snowfall" aria-hidden="true">
      {snowflakes.map((flake) => (
        <span
          key={flake.id}
          className="snowfall-flake"
          style={{
            left: flake.left,
            animationDuration: flake.duration,
            animationDelay: flake.delay,
            '--snow-drift': flake.drift,
            '--snow-size': flake.size,
            '--snow-opacity': flake.opacity,
          }}
        />
      ))}
    </div>
  )
}
