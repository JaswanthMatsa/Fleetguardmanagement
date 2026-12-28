/** Flat Guard Buddy, for devices without 3D and while the 3D one loads. */
export const BuddyFace = ({ color = '#8fae7f', className = '' }: { color?: string; className?: string }) => (
  <svg viewBox="0 0 120 130" aria-hidden="true" className={className}>
    <ellipse cx="60" cy="121" rx="38" ry="6" fill={color} opacity=".55" />
    <ellipse cx="60" cy="96" rx="29" ry="25" fill="#9db58d" /><ellipse cx="60" cy="99" rx="19" ry="18" fill="#fbefdb" />
    <path d="M60 88c4 0 7 1 7 1v8c0 5-3 8-7 10-4-2-7-5-7-10v-8s3-1 7-1z" fill={color} />
    <ellipse cx="60" cy="54" rx="38" ry="31" fill="#9db58d" /><rect x="32" y="42" width="56" height="35" rx="15" fill="#fbefdb" />
    <path d="M27 42a33 30 0 0 1 66 0z" fill="#cf7550" /><rect x="21" y="38" width="78" height="7" rx="3.5" fill="#cf7550" /><circle cx="60" cy="28" r="5" fill={color} />
    <ellipse cx="48" cy="57" rx="4.5" ry="6" fill="#39434a" /><ellipse cx="72" cy="57" rx="4.5" ry="6" fill="#39434a" />
    <path d="M54 66q6 5 12 0" fill="none" stroke="#39434a" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);
