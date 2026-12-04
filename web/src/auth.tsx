import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { get, getJeton, onSessionExpiree, post, setEntrepriseActive, setJeton } from './api';
import { changerLangue, type Langue } from './i18n';

export type Droit = { niveau: 'aucun' | 'lecture' | 'ecriture' | 'validation'; perimetre: 'soi' | 'equipe' | 'direction' | 'entreprise' };
export type Moi = { utilisateur: { id: string; email: string; entreprise_id: string | null; employe_id: string | null; langue: Langue | null; deux_facteurs_actif: boolean }; roles: string[]; droits: Record<string, Droit>; entreprise?: any };

const RANG = ['aucun', 'lecture', 'ecriture', 'validation'];
type Ctx = {
  moi: Moi | null; chargement: boolean;
  peut: (module: string, niveau?: string) => boolean;
  estSuperAdmin: boolean;
  ouvrir: (jeton: string) => Promise<void>;
  sortir: () => Promise<void>;
};
const AuthCtx = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [moi, setMoi] = useState<Moi | null>(null);
  const [chargement, setChargement] = useState(!!getJeton());
  const qc = useQueryClient();

  const charger = async () => {
    try {
      const m = await get<Moi>('/auth/moi');
      setMoi(m);
      if (m.utilisateur.langue) changerLangue(m.utilisateur.langue);
    } catch { setJeton(null); setMoi(null); }
    setChargement(false);
  };
  useEffect(() => { onSessionExpiree(() => { setJeton(null); setMoi(null); qc.clear(); }); if (getJeton()) void charger(); }, []);

  const ouvrir = async (j: string) => { setJeton(j); setChargement(true); await charger(); };
  const sortir = async () => {
    try { await post('/auth/deconnexion'); } catch { /* jeton déjà invalide */ }
    setJeton(null); setEntrepriseActive(null); setMoi(null); qc.clear();
  };
  const peut = (module: string, niveau = 'lecture') => !!moi && RANG.indexOf(moi.droits[module]?.niveau ?? 'aucun') >= RANG.indexOf(niveau);
  return <AuthCtx.Provider value={{ moi, chargement, peut, estSuperAdmin: !!moi && moi.utilisateur.entreprise_id === null, ouvrir, sortir }}>{children}</AuthCtx.Provider>;
}
