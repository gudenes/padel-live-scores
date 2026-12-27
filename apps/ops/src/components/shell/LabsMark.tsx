// Same seven points and connections as the Padel Labs site intro.
export default function LabsMark({ className = 'side-mark' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      viewBox="0 0 48 48"
      width="38"
      height="38"
      fill="currentColor"
    >
      <path
        pathLength="1"
        d="M8.4 33V15L24 6 39.6 15 M8.4 33 24 42 39.6 33 M24 6V42 M24 24 8.4 33 M24 24 39.6 33 M24 24 39.6 15 M24 6 8.4 33 M24 6 30.24 16.8 M33.36 22.2 39.6 33 M8.4 15 14.64 25.8 M17.76 31.2 24 42"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <circle cx="24" cy="6" r="3.7" />
      <circle cx="39.6" cy="15" r="3.7" />
      <circle cx="39.6" cy="33" r="3.7" />
      <circle cx="24" cy="42" r="3.7" />
      <circle cx="8.4" cy="33" r="3.7" />
      <circle cx="8.4" cy="15" r="3.7" />
      <circle cx="24" cy="24" r="4.5" />
    </svg>
  )
}
