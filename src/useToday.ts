import { useEffect, useState } from 'react';
import { dateKey } from '@/lib/days';

/** Today's date, kept current across midnight and time spent in the background. */
export function useToday() {
  const [today, setToday] = useState(dateKey);
  useEffect(() => {
    const check = () => setToday(dateKey());
    const timer = setInterval(check, 15_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return today;
}
