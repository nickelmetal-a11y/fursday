import { useEffect, useState } from 'react';
import { supabase } from './supabase';

const KEY = 'fursday_match_pet';

// The signed-in parent's pets, and the one the "why this host fits" reasons are worked out for.
// Visitors and hosts get no pets, so no reasons show.
export function useMatchPet() {
  const [pets, setPets] = useState([]);
  const [petId, setPetId] = useState(() => { try { return localStorage.getItem(KEY); } catch (e) { return null; } });

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        const { data } = await supabase.from('pet_profiles').select('*').eq('user_id', user.id);
        if (!off && Array.isArray(data)) setPets(data);
      } catch (e) { /* no pets: no match reasons */ }
    })();
    return () => { off = true; };
  }, []);

  const pet = pets.find(p => p.id === petId) || pets[0] || null;
  const choose = (id) => { setPetId(id); try { localStorage.setItem(KEY, id); } catch (e) { /* the choice just is not remembered */ } };
  return { pets, pet, choose };
}
