import { useEffect, useState } from "react";
import { Link, useRouter, useRouterState } from "@tanstack/react-router";
import { supabase } from "@/lib/supabase";
import { useLanguage } from "@/lib/language";
import {
  getMarketingConsent, guardMarketingNavigation, isPublicVisitUrl, MARKETING_CONSENT_EVENT,
  checkTrafficLink, INTERNAL_TRAFFIC_KEY, startVisitCounter, setAdminCheckPending, excludeTraffic,
  MARKETING_CONSENT_KEY, MARKETING_CONSENT_MAX_AGE, PRIVACY_PREFERENCES_EVENT,
  reloadMarketingConsentFromStorage, setMarketingConsent, syncMarketingTracking,
} from "@/lib/marketing-consent";

async function recordVisit() {
  const { error } = await supabase.rpc("omsg_record_visit");
  return !error;
}

export function MarketingConsent() {
  const { language } = useLanguage();
  const router = useRouter();
  const href = useRouterState({ select: state => state.location.href });
  const [visible, setVisible] = useState(false);
  const [reopened, setReopened] = useState(false);
  const [ads, setAds] = useState(false);
  const [visits, setVisits] = useState(false);
  const [notice, setNotice] = useState<ReturnType<typeof checkTrafficLink>>(null);
  const fr = language === "fr";

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 10000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Delay both trackers until an existing session has been checked. No user
  // data is included in the visit counter. Keep an opt-out after admin logout.
  useEffect(() => {
    let generation = 0;
    setAdminCheckPending(true);
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const revision = ++generation;
      setAdminCheckPending(true);
      // Run outside the auth callback so the auth client can release its lock.
      setTimeout(async () => {
        if (revision !== generation) return;
        try {
          if (session?.user) {
            const { data, error } = await supabase.from("admin_users").select("id")
              .eq("id", session.user.id).eq("is_active", true).maybeSingle();
            if (revision !== generation || error) return;
            if (data) excludeTraffic("internal");
          }
          setAdminCheckPending(false);
          syncMarketingTracking();
        } catch { /* An unresolved role keeps tracking disabled. */ }
      }, 0);
    });
    const stop = startVisitCounter(recordVisit);
    return () => { ++generation; subscription.unsubscribe(); stop(); };
  }, []);

  useEffect(() => {
    const marker = checkTrafficLink();
    if (marker) setNotice(marker);
    let expiryTimer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      const choice = getMarketingConsent();
      setAds(choice?.status === "accepted");
      setVisits(choice?.visits === true);
      setVisible(!choice && isPublicVisitUrl(window.location.href, window.location.origin));
      syncMarketingTracking();
      clearTimeout(expiryTimer);
      if (choice) {
        const remaining = choice.timestamp + MARKETING_CONSENT_MAX_AGE - Date.now();
        expiryTimer = setTimeout(refresh, Math.min(Math.max(remaining, 1), 2_147_000_000));
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === MARKETING_CONSENT_KEY || event.key === INTERNAL_TRAFFIC_KEY || event.key === null) {
        reloadMarketingConsentFromStorage();
        refresh();
      }
    };
    const open = () => { refresh(); setReopened(true); setVisible(true); };
    guardMarketingNavigation(window.location.href);
    refresh();
    window.addEventListener(MARKETING_CONSENT_EVENT, refresh);
    window.addEventListener(PRIVACY_PREFERENCES_EVENT, open);
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refresh);
    // Suspend during navigation to a private page. The current browser URL is
    // also checked before every event and again when the SDK finishes loading.
    const unsubscribe = router.subscribe("onBeforeNavigate", event => {
      guardMarketingNavigation(event.toLocation.href);
    });
    return () => {
      clearTimeout(expiryTimer);
      window.removeEventListener(MARKETING_CONSENT_EVENT, refresh);
      window.removeEventListener(PRIVACY_PREFERENCES_EVENT, open);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refresh);
      unsubscribe();
    };
  }, [href, router]);

  const choose = (enableAds: boolean, enableVisits: boolean) => {
    setMarketingConsent(enableAds ? "accepted" : "rejected", enableVisits);
    setVisible(false);
    setReopened(false);
  };

  return <>
    {notice && <div role="status" data-i18n-ignore="true" className="pointer-events-none fixed inset-x-4 top-4 z-[125] mx-auto w-fit max-w-lg rounded-xl bg-teal-950 px-5 py-3 text-sm text-white shadow-lg">
      {notice === "internal" ? (fr ? "Vos visites sont exclues sur ce navigateur." : "Visits from this browser are excluded.")
        : notice === "test" ? (fr ? "Test en cours. Cet onglet est exclu des statistiques." : "Test mode. This tab is excluded from statistics.")
        : (fr ? "Stockage bloqué. Seule cette page est exclue." : "Storage blocked. Only this page is excluded.")}
    </div>}
    {visible && <aside data-privacy-controls="" data-i18n-ignore="true" role="region" aria-label={fr ? "Préférences de confidentialité" : "Privacy preferences"}
      className="fixed inset-x-3 bottom-16 z-[110] mx-auto max-h-[70dvh] max-w-4xl overflow-y-auto rounded-2xl border border-teal-200 bg-white p-4 text-slate-800 shadow-xl sm:inset-x-6 sm:bottom-6 sm:p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-semibold text-teal-950">{fr ? "Mesure des visites et publicité" : "Visit measurement and advertising"}</p>
          <p className="mt-1 text-sm leading-relaxed">
            {fr ? "Avec votre accord, nous comptons les visites actives sans identifiant de visiteur. Le Pixel Meta mesure et personnalise les publicités Facebook et Instagram. Vous pouvez choisir séparément ou tout refuser."
              : "With your permission, we count active visits without a visitor ID. The Meta Pixel measures and personalizes Facebook and Instagram ads. You may choose separately or decline both."}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {fr ? "Les fonctions nécessaires au site restent actives. Votre choix est conservé 180 jours et peut être modifié en bas de page."
              : "Essential site functions stay active. We remember your choice for 180 days. Change it anytime in the footer."}
          </p>
          {reopened && <div className="mt-3 flex flex-wrap gap-3 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={visits} onChange={e => setVisits(e.currentTarget.checked)} />{fr ? "Mesure des visites" : "Visit measurement"}</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={ads} onChange={e => setAds(e.currentTarget.checked)} />{fr ? "Publicité Meta" : "Meta advertising"}</label>
          </div>}
        </div>
        {reopened && <button type="button" onClick={() => { setVisible(false); setReopened(false); }} className="shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-xs hover:bg-slate-50">{fr ? "Fermer" : "Close"}</button>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => choose(false, false)} className="min-h-11 rounded-lg border border-teal-700 bg-white px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-50">{fr ? "Tout refuser" : "Decline all"}</button>
        <button type="button" onClick={() => choose(true, true)} className="min-h-11 rounded-lg border border-teal-700 bg-white px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-50">{fr ? "Tout accepter" : "Accept all"}</button>
        <button type="button" onClick={() => reopened ? choose(ads, visits) : setReopened(true)} className="min-h-11 rounded-lg border border-teal-700 px-4 py-2 text-sm font-semibold text-teal-900 hover:bg-teal-50">
          {reopened ? (fr ? "Enregistrer mes choix" : "Save choices") : (fr ? "Personnaliser" : "Customize")}
        </button>
        <Link to="/privacy" className="px-1 py-2 text-sm text-teal-800 underline underline-offset-4">{fr ? "Politique de confidentialité" : "Privacy policy"}</Link>
      </div>
    </aside>}
  </>;
}
