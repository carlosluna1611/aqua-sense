export function Logo({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <defs>
        <linearGradient id="lg-w" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#38BDF8" />
          <stop offset="1" stopColor="#0369A1" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill="#071A2B" />
      <path d="M13 15h22v20a4 4 0 0 1-4 4H17a4 4 0 0 1-4-4z" fill="none" stroke="#7DD3FC" strokeWidth="2.2" />
      <path d="M14.2 27c3.3-2 6.6-2 9.8 0s6.6 2 9.8 0v8a3 3 0 0 1-3 3H17.2a3 3 0 0 1-3-3z" fill="url(#lg-w)" />
      <path d="M19.5 11a4.5 4.5 0 0 1 9 0" fill="none" stroke="#7DD3FC" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M21.6 20a2.4 2.4 0 0 1 4.8 0" fill="none" stroke="#38BDF8" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
