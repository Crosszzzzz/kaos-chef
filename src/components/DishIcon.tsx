import { DishId } from '../shared/types';

export function DishIcon({ dishId, className = 'w-10 h-10' }: { dishId: DishId; className?: string }) {
  switch (dishId) {
    case 'soup':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <ellipse cx="24" cy="30" rx="17" ry="11" fill="#fff6ea" stroke="#3b1d0d" strokeWidth="3" />
          <ellipse cx="24" cy="27" rx="13" ry="7" fill="#e63b22" stroke="#7a1608" strokeWidth="2" />
          <path d="M18 16c0-4 3-4 3-8M24 14c0-4 3-4 3-8M30 16c0-4 3-4 3-8" stroke="#ffd8a8" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        </svg>
      );
    case 'salad':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <ellipse cx="24" cy="31" rx="17" ry="10" fill="#fff6ea" stroke="#3b1d0d" strokeWidth="3" />
          <circle cx="19" cy="25" r="7" fill="#55b832" stroke="#235412" strokeWidth="2" />
          <circle cx="29" cy="24" r="7" fill="#70d445" stroke="#235412" strokeWidth="2" />
          <circle cx="24" cy="20" r="6" fill="#e53935" stroke="#6e1310" strokeWidth="2" />
          <circle cx="16" cy="28" r="4" fill="#ff5a4f" stroke="#6e1310" strokeWidth="1.5" />
        </svg>
      );
    case 'pasta_dish':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <ellipse cx="24" cy="31" rx="17" ry="10" fill="#fff6ea" stroke="#3b1d0d" strokeWidth="3" />
          <path d="M13 28c4-11 18-11 22 0" fill="#f5b833" stroke="#855606" strokeWidth="2.5" />
          <path d="M16 26c4-6 12-6 16 0" stroke="#ffe082" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          <circle cx="24" cy="21" r="5" fill="#e53935" stroke="#6e1310" strokeWidth="2" />
        </svg>
      );
    case 'burger':
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <path d="M11 22c0-10 26-10 26 0z" fill="#e59d45" stroke="#3b1d0d" strokeWidth="2.5" />
          <rect x="10" y="22" width="28" height="4" rx="2" fill="#55b832" stroke="#235412" strokeWidth="1.8" />
          <rect x="9" y="26" width="30" height="6" rx="3" fill="#6b3416" stroke="#2b1206" strokeWidth="2" />
          <rect x="11" y="32" width="26" height="6" rx="3" fill="#e59d45" stroke="#3b1d0d" strokeWidth="2.5" />
          <circle cx="19" cy="17" r="1.3" fill="#fff3cd" />
          <circle cx="25" cy="15" r="1.3" fill="#fff3cd" />
          <circle cx="30" cy="17.5" r="1.3" fill="#fff3cd" />
        </svg>
      );
  }
}
