import { useEffect, useState } from 'react';
import { getTickets, TICKETS_UPDATED_EVENT } from '../utils/ticketState';

// Live ticket list from the API-backed store; re-renders on every sync or mutation.
export default function useTickets() {
  const [tickets, setTickets] = useState(() => getTickets());
  useEffect(() => {
    const sync = () => setTickets(getTickets());
    sync();
    window.addEventListener(TICKETS_UPDATED_EVENT, sync);
    return () => window.removeEventListener(TICKETS_UPDATED_EVENT, sync);
  }, []);
  return tickets;
}
