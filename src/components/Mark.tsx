export function SmkMark({ className = "h-11 w-11" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#0F2942" />
      <rect x="1" y="1" width="46" height="46" rx="13" fill="none" stroke="#E4C88A" strokeOpacity="0.85" />
      <path d="M9 31.5 17.2 20.2 23.2 26.4 30.2 15.5 39 31.5" fill="none" stroke="#E4C88A" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx="30.2" cy="15.5" r="1.5" fill="#F7F4EE" />
      <path d="M16 35.2h16" stroke="#F7F4EE" strokeOpacity="0.35" strokeWidth="0.8" />
      <text x="24" y="40.2" textAnchor="middle" fill="#F7F4EE" fontFamily="Georgia, serif" fontSize="7.2" letterSpacing="1.4">
        SMK
      </text>
    </svg>
  );
}
