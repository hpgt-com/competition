-- Oppdelt tilgang i admin (beslutning 0008, endret desember 2026): hver administrator har tilgang til de delene av
-- admin eierne har krysset av for, kommaseparert (bidrag, jury, karing, oppsett, publiser, data). De som allerede er
-- administratorer, beholder tilgangen til alt. Eierne (ADMIN_OWNERS) har alltid alt.
ALTER TABLE admins ADD COLUMN areas TEXT NOT NULL DEFAULT 'bidrag,jury,karing,oppsett,publiser,data';
